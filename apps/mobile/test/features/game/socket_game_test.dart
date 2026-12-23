import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/token_store.dart';
import 'package:irodori/features/game/application/game_session.dart';
import 'package:irodori/features/game/data/socket_realtime_client.dart';
import 'package:irodori/features/game/domain/game_room.dart';

import '../../support/fake_socket_server.dart';
import '../../support/fakes.dart';

final class _Room {
  _Room(this.server) {
    server.answer = _answer;
  }

  final FakeSocketServer server;
  int epoch = 0;
  int seq = 0;
  bool answersPaint = true;

  void painted(int index, int color, {required int at}) {
    server.emit('evt', <String, Object?>{
      'v': 1,
      'type': 'cells.painted',
      'seq': at,
      'epoch': epoch,
      'participantId': 'other',
      'actionId': 'a',
      'occurredAt': 0,
      'payload': <String, Object?>{
        'cells': <Object?>[
          <int>[index, color],
        ],
      },
    });
  }

  Map<String, Object?>? _answer(Command command) {
    if (command.event == 'room.join') {
      return <String, Object?>{
        'ok': true,
        'participantId': 'me',
        'epoch': epoch,
        'seq': seq,
        'mode': 'full',
        'grid': '0000',
        'room': <String, Object?>{'members': <Object?>[]},
        'present': <String>['me'],
      };
    }
    if (!answersPaint) {
      return null;
    }
    painted(0, 1, at: ++seq);
    return <String, Object?>{'ok': true, 'seq': seq};
  }
}

Future<void> _until(bool Function() condition) async {
  final deadline = DateTime.now().add(const Duration(seconds: 5));
  while (!condition()) {
    if (DateTime.now().isAfter(deadline)) {
      fail('condition not met in time');
    }
    await Future<void>.delayed(const Duration(milliseconds: 10));
  }
}

void main() {
  late FakeSocketServer server;
  late _Room room;
  late GameSession session;
  late MemoryTokenStore store;

  setUp(() async {
    server = await FakeSocketServer.start();
    room = _Room(server);
    store = MemoryTokenStore(
      const SessionTokens(accessToken: 'a1', refreshToken: 'r1'),
    );
    final http = FakeServer(
      (_) => (
        status: 200,
        body: <String, Object?>{'accessToken': 'a2', 'refreshToken': 'r2'},
      ),
    );
    session = GameSession(
      client: SocketRealtimeClient(
        playUri: server.playUri,
        tokens: TokenManager(store: store, refreshClient: http.client()),
      ),
      roomId: 'r1',
      target: <int>[1, 1, 1, 1],
    );
  });

  tearDown(() async {
    await session.close();
    await server.close();
  });

  Future<void> join() async {
    session.start();
    await _until(() => session.snapshot.link == LinkStatus.synced);
  }

  void stroke() {
    session
      ..beginGesture()
      ..paint(0, 1)
      ..endGesture();
  }

  test('joins, paints and receives the echo', () async {
    await join();

    stroke();
    // The echo comes before the acknowledgement, which settles the command.
    await _until(() => session.snapshot.game.pending.isEmpty);

    expect(session.snapshot.game.confirmed[0], 1);
    expect(server.tokens, <String>['a1']);
  });

  test('sends the same command again after a network loss', () async {
    await join();
    room.answersPaint = false;
    stroke();
    await _until(() => server.received('cells.paint').length == 1);

    room.answersPaint = true;
    server.drop();
    await _until(() => server.received('cells.paint').length == 2);

    final sent = server.received('cells.paint');
    expect(sent.last.payload['opId'], sent.first.payload['opId']);
    expect(server.received('room.join').last.payload['lastSeq'], 0);
  });

  test('joins again after a gap, then after a new epoch', () async {
    await join();

    room.painted(1, 1, at: 2);
    await _until(() => server.received('room.join').length == 2);
    await _until(() => session.snapshot.link == LinkStatus.synced);

    room.epoch = 1;
    room.painted(1, 1, at: 1);
    await _until(() => session.snapshot.game.epoch == 1);

    expect(server.received('room.join'), hasLength(3));
  });

  test('renews a refused token and connects again', () async {
    server.accepts = (token) => token == 'a2';

    await join();

    expect(server.tokens, <String>['a1', 'a2']);
    expect(store.tokens?.refreshToken, 'r2');
  });

  test('does not come back after the server disconnects it', () async {
    await join();

    server.kick();
    await _until(() => session.snapshot.link == LinkStatus.replaced);

    expect(server.tokens, hasLength(1));
  });
}
