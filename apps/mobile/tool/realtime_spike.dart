/// Manual proof that `socket_io_client` talks to a running server: join, paint,
/// echo, then automatic reconnection and delta resynchronization.
///
/// Usage, from `apps/mobile`: `dart run tool/realtime_spike.dart [serverUrl]`.
library;

import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:irodori/core/config/app_config.dart';
import 'package:socket_io_client/socket_io_client.dart' as sio;
import 'package:uuid/uuid.dart';

const Duration _timeout = Duration(seconds: 10);
const Uuid _uuid = Uuid();

Future<void> main(List<String> args) async {
  final config = AppConfig.parse(
    args.isEmpty ? 'http://localhost:3000' : args.first,
  );
  final rest = Dio(
    BaseOptions(
      baseUrl: config.restBaseUri.toString(),
      connectTimeout: _timeout,
      receiveTimeout: _timeout,
    ),
  );
  final players = <_Player>[];

  try {
    await _run(config, rest, players);
    stdout.writeln('RESULT: OK');
  } on Object catch (error, stackTrace) {
    stderr.writeln('RESULT: FAILED: $error');
    if (error is DioException) {
      stderr.writeln('server answer: ${error.response?.data}');
    }
    stderr.writeln(stackTrace);
    exitCode = 1;
  } finally {
    for (final player in players) {
      await player.dispose();
    }
    rest.close(force: true);
  }

  await stdout.flush();
  await stderr.flush();
  // Library timers must not keep the script alive.
  exit(exitCode);
}

Future<void> _run(AppConfig config, Dio rest, List<_Player> players) async {
  final aliceAuth = await _post(rest, '/auth/guest', <String, Object?>{
    'displayName': 'Spike Alice',
  });
  final aliceToken = _field<String>(aliceAuth, 'accessToken');

  final catalogue = await _get(rest, '/puzzles', aliceToken);
  final puzzle = _asJson(_field<List<dynamic>>(catalogue, 'items').first);
  final target = _field<String>(puzzle, 'targetGrid');
  final paintable = <int>[
    for (var i = 0; i < target.length; i++)
      if (target[i] != '0') i,
  ];

  final created = await _post(rest, '/rooms', <String, Object?>{
    'puzzleId': _field<String>(puzzle, 'id'),
  }, token: aliceToken);
  final roomId = _field<String>(
    _field<Map<String, dynamic>>(created, 'room'),
    'id',
  );

  final invite = await _post(
    rest,
    '/rooms/$roomId/invites',
    <String, Object?>{},
    token: aliceToken,
  );
  final inviteToken = Uri.parse(_field<String>(invite, 'url'))
      .pathSegments
      .last;
  final accepted = await _post(
    rest,
    '/invites/$inviteToken/accept',
    <String, Object?>{'displayName': 'Spike Bob'},
  );
  final bobToken = _field<String>(
    _field<Map<String, dynamic>>(accepted, 'auth'),
    'accessToken',
  );
  stdout.writeln('REST: room $roomId created, second guest admitted');

  final alice = _Player('alice', config.playUri, aliceToken);
  players.add(alice);
  final bob = _Player('bob', config.playUri, bobToken);
  players.add(bob);

  await alice.connect();
  await bob.connect();

  final join = await alice.command('room.join', <String, Object?>{
    'roomId': roomId,
  });
  await bob.command('room.join', <String, Object?>{'roomId': roomId});
  final epoch = _field<int>(join, 'epoch');

  Future<int> paint(_Player player, int index) async {
    final ack = await player.command('cells.paint', <String, Object?>{
      'opId': _uuid.v4(),
      'actionId': _uuid.v4(),
      'cells': <List<int>>[
        <int>[index, int.parse(target[index], radix: 36)],
      ],
    });
    return _field<int>(ack, 'seq');
  }

  final aliceSeq = await paint(alice, paintable[0]);
  await alice.until('echo of seq $aliceSeq', () => alice.hasEvent(aliceSeq));

  alice.dropTransport();
  await alice.until('disconnection', () => !alice.isConnected);
  final bobSeq = await paint(bob, paintable[1]);

  await alice.until('automatic reconnection', () => alice.connections == 2);
  final resume = await alice.command('room.join', <String, Object?>{
    'roomId': roomId,
    'lastSeq': aliceSeq,
    'epoch': epoch,
  });

  final mode = _field<String>(resume, 'mode');
  if (mode != 'delta') {
    throw StateError('expected a delta resynchronization, got $mode');
  }
  final missed = _field<List<dynamic>>(resume, 'events').map(_asJson);
  if (!missed.any((event) => event['seq'] == bobSeq)) {
    throw StateError('the delta does not contain seq $bobSeq');
  }
  stdout.writeln('delta contains the missed seq $bobSeq');
}

Future<Map<String, dynamic>> _post(
  Dio rest,
  String path,
  Map<String, Object?> body, {
  String? token,
}) async {
  final response = await rest.post<Map<String, dynamic>>(
    path,
    data: body,
    options: _authorized(token),
  );
  return _asJson(response.data);
}

Future<Map<String, dynamic>> _get(Dio rest, String path, String token) async {
  final response = await rest.get<Map<String, dynamic>>(
    path,
    options: _authorized(token),
  );
  return _asJson(response.data);
}

Options _authorized(String? token) {
  return Options(
    headers: <String, Object?>{
      if (token != null) 'Authorization': 'Bearer $token',
    },
  );
}

Map<String, dynamic> _asJson(Object? value) {
  if (value is Map<String, dynamic>) {
    return value;
  }
  throw FormatException('expected a JSON object', value);
}

T _field<T>(Map<String, dynamic> json, String key) {
  final Object? value = json[key];
  if (value is T) {
    return value;
  }
  throw FormatException('unexpected value for "$key"', value);
}

final class _Player {
  _Player(this.name, Uri playUri, String token)
    : _socket = sio.io(
        playUri.toString(),
        sio.OptionBuilder()
            .setTransports(<String>['websocket'])
            // Evaluated on every connection, so a refreshed token can be sent.
            .setAuthFn(
              (callback) => callback(<String, dynamic>{'token': token}),
            )
            .enableForceNew()
            .disableAutoConnect()
            .build(),
      ) {
    _socket
      ..onConnect((_) {
        connections++;
        _log('connected (#$connections)');
        _changes.add(null);
      })
      ..onDisconnect((reason) {
        _log('disconnected: $reason');
        _changes.add(null);
      })
      ..onConnectError((error) => _log('connect_error: $error'))
      ..on('evt', _onEvent);
  }

  final String name;
  final sio.Socket _socket;
  final List<Map<String, dynamic>> _events = <Map<String, dynamic>>[];
  final StreamController<void> _changes = StreamController<void>.broadcast();

  int connections = 0;

  bool get isConnected => _socket.connected;

  bool hasEvent(int seq) => _events.any((event) => event['seq'] == seq);

  Future<void> connect() async {
    _socket.connect();
    await until('first connection', () => connections == 1);
  }

  /// Cuts the transport underneath Socket.IO, like a network loss, so that the
  /// library reconnects on its own. `disconnect()` would disable that.
  void dropTransport() {
    _log('dropping the transport');
    _socket.io.engine?.close();
  }

  Future<Map<String, dynamic>> command(
    String event,
    Map<String, Object?> body,
  ) async {
    // The library buffers what is emitted while disconnected and flushes it
    // before the `connect` handlers run, that is before `room.join`.
    if (!_socket.connected) {
      throw StateError('$name: $event emitted while disconnected');
    }
    // The library never completes a lost acknowledgement by itself.
    final Object? answer = await _socket
        .emitWithAckAsync(event, <String, Object?>{'v': 1, ...body})
        .timeout(_timeout);
    final ack = _asJson(answer);
    if (ack['ok'] != true) {
      throw StateError('$name: $event refused with ${ack['code']}');
    }
    _log(
      '$event ack: ok, seq=${ack['seq']}, epoch=${ack['epoch']}, '
      'mode=${ack['mode']}',
    );
    return ack;
  }

  Future<void> until(String label, bool Function() condition) async {
    if (condition()) {
      return;
    }
    await _changes.stream
        .firstWhere((_) => condition())
        .timeout(
          _timeout,
          onTimeout: () => throw TimeoutException('$name: waiting for $label'),
        );
  }

  Future<void> dispose() async {
    _socket.dispose();
    await _changes.close();
  }

  void _onEvent(Object? data) {
    final event = _asJson(data);
    _events.add(event);
    _log('evt ${event['type']} seq=${event['seq']}');
    _changes.add(null);
  }

  void _log(String message) => stdout.writeln('$name: $message');
}
