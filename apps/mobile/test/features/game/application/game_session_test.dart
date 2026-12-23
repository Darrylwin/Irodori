import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/game/application/game_session.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/game/domain/game_room.dart';
import 'package:irodori/features/game/domain/game_state.dart';

import '../../../support/fake_realtime_client.dart';

Future<(GameSession, FakeRealtimeClient)> _start(WidgetTester tester) async {
  final client = FakeRealtimeClient();
  var ids = 0;
  final session = GameSession(
    client: client,
    roomId: 'r1',
    target: <int>[1, 1, 1, 1],
    newId: () => 'id${ids++}',
    nowMs: () => 0,
  )..start();
  client.push(const SocketConnected());
  await tester.pump();
  return (session, client);
}

void _stroke(GameSession session) {
  session
    ..beginGesture()
    ..paint(0, 1)
    ..endGesture();
}

Future<void> _stop(WidgetTester tester, GameSession session) async {
  unawaited(session.close());
  await tester.pump();
}

EventMessage _event(int seq, {int epoch = 0}) =>
    EventMessage(GameEvent(seq: seq, epoch: epoch));

void main() {
  testWidgets('sends a batch after the interval', (tester) async {
    final (session, client) = await _start(tester);

    session
      ..beginGesture()
      ..paint(0, 1)
      ..paint(1, 1);
    expect(client.sent, isEmpty);
    await tester.pump(const Duration(milliseconds: 50));

    expect(client.sent, hasLength(1));
    await _stop(tester, session);
  });

  testWidgets('sends an unanswered command again after a reconnection', (
    tester,
  ) async {
    final (session, client) = await _start(tester);
    client.commandFailure = const AppFailure(ErrorCode.network);
    _stroke(session);
    client.push(const SocketDisconnected(byServer: false));
    await tester.pump();

    client
      ..commandFailure = null
      ..push(const SocketConnected());
    await tester.pump();

    expect(client.sent, hasLength(2));
    expect(client.sent.toSet(), hasLength(1));
    expect(client.joins.last, (lastSeq: 0, epoch: 0));
    await _stop(tester, session);
  });

  testWidgets('joins again after a gap', (tester) async {
    final (session, client) = await _start(tester);

    client.push(_event(2));
    expect(client.joins, hasLength(1));
    await tester.pump(const Duration(milliseconds: 500));

    expect(client.joins, hasLength(2));
    await _stop(tester, session);
  });

  testWidgets('joins again when the epoch changes', (tester) async {
    final (session, client) = await _start(tester);

    client
      ..epoch = 1
      ..push(_event(1, epoch: 1));
    await tester.pump();

    expect(client.joins, hasLength(2));
    expect(session.snapshot.game.epoch, 1);
    await _stop(tester, session);
  });

  testWidgets('stops when another device takes over', (tester) async {
    final (session, client) = await _start(tester);

    client
      ..push(const SocketDisconnected(byServer: true))
      ..push(const SocketConnected());
    await tester.pump();

    expect(session.snapshot.link, LinkStatus.replaced);
    expect(client.joins, hasLength(1));
    await _stop(tester, session);
  });
}
