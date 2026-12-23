import 'dart:typed_data';

import 'package:irodori/features/game/domain/pending_op.dart';

/// A sequenced room event. [cells] is empty when the grid does not change.
final class GameEvent {
  const GameEvent({
    required this.seq,
    required this.epoch,
    this.cells = const <int, int>{},
  });

  final int seq;
  final int epoch;
  final Map<int, int> cells;
}

final class GameState {
  const GameState({
    required this.target,
    required this.confirmed,
    required this.display,
    this.pending = const <PendingOp>[],
    this.buffer = const <int, GameEvent>{},
    this.lastSeq = 0,
    this.epoch,
    this.synced = false,
  });

  factory GameState.initial(List<int> target) => GameState(
    target: Uint8List.fromList(target),
    confirmed: Uint8List(target.length),
    display: Uint8List(target.length),
  );

  final Uint8List target;

  /// Grid as the server has it at [lastSeq].
  final Uint8List confirmed;

  /// [confirmed] with the pending paints on top.
  final Uint8List display;
  final List<PendingOp> pending;

  /// Events received ahead of their turn, by sequence number.
  final Map<int, GameEvent> buffer;
  final int lastSeq;

  /// Null until the first join.
  final int? epoch;

  /// True between a successful join and the next loss of synchronization.
  final bool synced;

  GameState copyWith({
    Uint8List? confirmed,
    Uint8List? display,
    List<PendingOp>? pending,
    Map<int, GameEvent>? buffer,
    int? lastSeq,
    int? epoch,
    bool? synced,
  }) {
    return GameState(
      target: target,
      confirmed: confirmed ?? this.confirmed,
      display: display ?? this.display,
      pending: pending ?? this.pending,
      buffer: buffer ?? this.buffer,
      lastSeq: lastSeq ?? this.lastSeq,
      epoch: epoch ?? this.epoch,
      synced: synced ?? this.synced,
    );
  }
}
