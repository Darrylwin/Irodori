import 'dart:async';
import 'dart:developer' as developer;

import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/game/data/realtime_protocol.dart';
import 'package:socket_io_client/socket_io_client.dart' as sio;

const Duration _ackTimeout = Duration(seconds: 8);
const Duration _renewDelay = Duration(seconds: 5);

final class SocketRealtimeClient implements RealtimeClient {
  SocketRealtimeClient({required Uri playUri, required this._tokens}) {
    _socket = sio.io(
      playUri.toString(),
      sio.OptionBuilder()
          .setTransports(<String>['websocket'])
          .setAuthFn((callback) async {
            final current = await _tokens.read();
            _sentToken = current?.accessToken;
            callback(<String, dynamic>{'token': _sentToken ?? ''});
          })
          .enableForceNew()
          .disableAutoConnect()
          .build(),
    );
    _socket
      ..onConnect((_) {
        _renewed = false;
        _add(const SocketConnected());
      })
      ..onDisconnect((reason) {
        _add(SocketDisconnected(byServer: reason == 'io server disconnect'));
      })
      ..onConnectError(_onConnectError)
      ..on('evt', (data) => _parse(() => RealtimeParser.event(data)))
      ..on(
        'presence',
        (data) => _parse(() => PresenceMessage(RealtimeParser.presence(data))),
      )
      ..on(
        'cursor',
        (data) => _parse(() => CursorMessage(RealtimeParser.cursor(data))),
      );
  }

  final TokenManager _tokens;
  late final sio.Socket _socket;
  final StreamController<RealtimeSignal> _signals =
      StreamController<RealtimeSignal>.broadcast();
  String? _sentToken;
  Timer? _renewTimer;
  bool _renewed = false;
  bool _disposed = false;

  @override
  Stream<RealtimeSignal> get signals => _signals.stream;

  @override
  void connect() => _socket.connect();

  @override
  Future<JoinAnswer> join(String roomId, {int? lastSeq, int? epoch}) {
    return _request(
      'room.join',
      RealtimeCommands.join(roomId, lastSeq: lastSeq, epoch: epoch),
      RealtimeParser.join,
    );
  }

  @override
  Future<int?> paint(String opId, String actionId, Map<int, int> cells) {
    return _request(
      'cells.paint',
      RealtimeCommands.paint(opId, actionId, cells),
      RealtimeParser.sequence,
    );
  }

  @override
  Future<int?> undo(String opId) {
    return _request(
      'action.undo',
      RealtimeCommands.undo(opId),
      RealtimeParser.sequence,
    );
  }

  @override
  void moveCursor(int? index) {
    if (_socket.connected) {
      _socket.emit('cursor.move', RealtimeCommands.cursor(index));
    }
  }

  @override
  Future<void> dispose() async {
    _disposed = true;
    _renewTimer?.cancel();
    _socket.dispose();
    await _signals.close();
  }

  Future<T> _request<T>(
    String name,
    Map<String, Object?> payload,
    T Function(Object? raw) parse,
  ) async {
    // The library would buffer it and send it before the next join.
    if (!_socket.connected) {
      throw const AppFailure(ErrorCode.network);
    }
    try {
      final Object? answer = await _socket
          .emitWithAckAsync(name, payload)
          .timeout(_ackTimeout);
      return parse(answer);
    } on TimeoutException {
      throw const AppFailure(ErrorCode.timeout);
    } on FormatException catch (error) {
      throw AppFailure(ErrorCode.unknown, message: error.message);
    }
  }

  void _onConnectError(Object? error) {
    // Transport errors are retried by the library, a refusal is not.
    if (error case {'message': 'UNAUTHENTICATED'}) {
      unawaited(_renew());
    }
  }

  Future<void> _renew() async {
    final stale = _sentToken;
    if (stale == null || _renewed) {
      _add(const SocketRefused());
      return;
    }
    try {
      final tokens = await _tokens.refresh(staleAccessToken: stale);
      if (_disposed) {
        return;
      }
      if (tokens == null) {
        _add(const SocketRefused());
      } else {
        _renewed = true;
        _socket.connect();
      }
    } on Exception catch (error) {
      developer.log(
        'Token not renewed: ${error.runtimeType}',
        name: 'irodori.realtime',
      );
      if (!_disposed) {
        _renewTimer = Timer(_renewDelay, _socket.connect);
      }
    }
  }

  void _parse(RealtimeSignal Function() parse) {
    try {
      _add(parse());
    } on FormatException catch (error) {
      // A dropped event leaves a gap, which triggers a new join.
      developer.log(error.message, name: 'irodori.realtime');
    }
  }

  void _add(RealtimeSignal signal) {
    if (!_signals.isClosed) {
      _signals.add(signal);
    }
  }
}
