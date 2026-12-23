import 'dart:async';
import 'dart:convert';
import 'dart:io';

typedef Command = ({String event, Map<String, dynamic> payload});

final RegExp _eventPacket = RegExp(r'^42/play,(\d+)(\[.*)$', dotAll: true);

/// The part of Engine.IO 4 and Socket.IO 5 that the client uses, over a real
/// WebSocket, on the `/play` namespace.
final class FakeSocketServer {
  FakeSocketServer._(this._server);

  static Future<FakeSocketServer> start() async {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final fake = FakeSocketServer._(server);
    server.listen(fake._accept);
    return fake;
  }

  final HttpServer _server;
  WebSocket? _socket;

  /// Tokens presented by the client, one per connection.
  final List<String> tokens = <String>[];
  final List<Command> commands = <Command>[];

  bool Function(String token) accepts = (_) => true;

  /// The acknowledgement of a command, or null to leave it unanswered.
  Map<String, Object?>? Function(Command command) answer = (_) => null;

  Uri get playUri => Uri.parse('http://127.0.0.1:${_server.port}/play');

  List<Command> received(String event) =>
      commands.where((command) => command.event == event).toList();

  void emit(String event, Map<String, Object?> payload) {
    _socket?.add('42/play,${jsonEncode(<Object?>[event, payload])}');
  }

  /// Closes the transport, like a network loss.
  void drop() => unawaited(_socket?.close());

  /// The server side disconnection of Socket.IO.
  void kick() => _socket?.add('41/play,');

  Future<void> close() async {
    await _socket?.close();
    await _server.close(force: true);
  }

  Future<void> _accept(HttpRequest request) async {
    _socket = await WebSocketTransformer.upgrade(request);
    _socket?.listen(_onMessage);
    _socket?.add(
      '0${jsonEncode(<String, Object?>{'sid': 'engine', 'upgrades': <String>[], 'pingInterval': 25000, 'pingTimeout': 20000, 'maxPayload': 1000000})}',
    );
  }

  void _onMessage(Object? data) {
    if (data is! String) {
      return;
    }
    if (data.startsWith('40/play')) {
      _connect(data);
      return;
    }
    final match = _eventPacket.firstMatch(data);
    if (match == null) {
      return;
    }
    final Object? decoded = jsonDecode(match.group(2) ?? '[]');
    if (decoded case [final String event, final Map<String, dynamic> body]) {
      final command = (event: event, payload: body);
      commands.add(command);
      final ack = answer(command);
      if (ack != null) {
        _socket?.add('43/play,${match.group(1)}${jsonEncode(<Object?>[ack])}');
      }
    }
  }

  void _connect(String packet) {
    final Object? auth = jsonDecode(packet.substring(packet.indexOf('{')));
    if (auth case {'token': final String token}) {
      tokens.add(token);
      _socket?.add(
        accepts(token)
            ? '40/play,{"sid":"socket"}'
            : '44/play,{"message":"UNAUTHENTICATED"}',
      );
    }
  }
}
