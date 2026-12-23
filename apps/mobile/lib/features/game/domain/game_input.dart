import 'dart:typed_data';

import 'package:irodori/features/game/domain/game_state.dart';

sealed class GameInput {
  const GameInput();
}

/// The finger reached a cell. [opId] is used if a new batch starts.
final class CellTouched extends GameInput {
  const CellTouched({
    required this.opId,
    required this.actionId,
    required this.index,
    required this.color,
  });

  final String opId;
  final String actionId;
  final int index;
  final int color;
}

final class BatchDue extends GameInput {
  const BatchDue(this.nowMs);

  final int nowMs;
}

final class UndoRequested extends GameInput {
  const UndoRequested({required this.opId, required this.nowMs});

  final String opId;
  final int nowMs;
}

final class ConnectionOpened extends GameInput {
  const ConnectionOpened();
}

final class ConnectionLost extends GameInput {
  const ConnectionLost();
}

/// [grid] is set for a full resynchronization, [events] for a delta.
final class JoinSucceeded extends GameInput {
  const JoinSucceeded({
    required this.epoch,
    required this.seq,
    required this.nowMs,
    this.grid,
    this.events = const <GameEvent>[],
  });

  final int epoch;
  final int seq;
  final int nowMs;
  final Uint8List? grid;
  final List<GameEvent> events;
}

final class EventReceived extends GameInput {
  const EventReceived(this.event);

  final GameEvent event;
}

final class GapTimedOut extends GameInput {
  const GapTimedOut();
}

/// [seq] is null when the command changed nothing.
final class CommandAccepted extends GameInput {
  const CommandAccepted(this.opId, {this.seq});

  final String opId;
  final int? seq;
}

final class CommandRejected extends GameInput {
  const CommandRejected(this.opId);

  final String opId;
}

/// No answer came in time: only a new join tells what the server did.
final class CommandUnanswered extends GameInput {
  const CommandUnanswered();
}
