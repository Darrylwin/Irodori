import 'dart:async';
import 'dart:typed_data';

import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/rooms/domain/room.dart';

final class FakeRealtimeClient implements RealtimeClient {
  final StreamController<RealtimeSignal> _signals =
      StreamController<RealtimeSignal>.broadcast(sync: true);
  final List<({int? lastSeq, int? epoch})> joins =
      <({int? lastSeq, int? epoch})>[];
  final List<String> sent = <String>[];
  AppFailure? joinFailure;
  AppFailure? commandFailure;
  int epoch = 0;

  void push(RealtimeSignal signal) => _signals.add(signal);

  @override
  Stream<RealtimeSignal> get signals => _signals.stream;

  @override
  void connect() {}

  @override
  Future<JoinAnswer> join(String roomId, {int? lastSeq, int? epoch}) async {
    joins.add((lastSeq: lastSeq, epoch: epoch));
    final failure = joinFailure;
    if (failure != null) {
      throw failure;
    }
    return JoinAnswer(
      participantId: 'me',
      epoch: this.epoch,
      seq: 0,
      members: const <Participant>[],
      present: const <String>{'me'},
      grid: Uint8List(4),
    );
  }

  @override
  Future<int?> paint(String opId, String actionId, Map<int, int> cells) async =>
      _answer(opId);

  @override
  Future<int?> undo(String opId) async => _answer(opId);

  @override
  void moveCursor(int? index) {}

  @override
  Future<void> dispose() => _signals.close();

  int _answer(String opId) {
    sent.add(opId);
    final failure = commandFailure;
    if (failure != null) {
      throw failure;
    }
    return 1;
  }
}
