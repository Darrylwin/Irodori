import 'dart:typed_data';

import 'package:irodori/features/game/domain/game_effect.dart';
import 'package:irodori/features/game/domain/game_input.dart';
import 'package:irodori/features/game/domain/game_state.dart';
import 'package:irodori/features/game/domain/pending_op.dart';

typedef Step = ({GameState state, List<GameEffect> effects});

/// Optimistic painting reconciled with the ordered events of the server.
abstract final class GameReducer {
  static const int maxBatchCells = 64;

  /// How long the server remembers an operation. A command older than this
  /// could run twice, so it is dropped instead of sent again.
  static const int dedupeWindowMs = 120000;

  static Step reduce(GameState state, GameInput input) {
    return switch (input) {
      CellTouched() => _touch(state, input),
      BatchDue(:final nowMs) => _flush(state, nowMs),
      UndoRequested(:final opId, :final nowMs) => _flush(
        state.copyWith(
          pending: <PendingOp>[
            ...state.pending,
            PendingUndo(opId: opId),
          ],
        ),
        nowMs,
      ),
      ConnectionOpened() => (state: state, effects: <GameEffect>[_join(state)]),
      ConnectionLost() => (
        state: state.copyWith(synced: false, buffer: <int, GameEvent>{}),
        effects: const <GameEffect>[CancelGapTimer()],
      ),
      JoinSucceeded() => _joined(state, input),
      EventReceived(:final event) => _received(state, event),
      GapTimedOut() =>
        state.synced && state.buffer.isNotEmpty ? _resync(state) : _same(state),
      CommandAccepted(:final opId, :final seq) => _accepted(state, opId, seq),
      CommandRejected(:final opId) => _state(
        _withDisplay(
          state.copyWith(
            pending: state.pending.where((op) => op.opId != opId).toList(),
          ),
        ),
      ),
      CommandUnanswered() => state.synced ? _resync(state) : _same(state),
    };
  }

  static Step _same(GameState state) => _state(state);

  static Step _state(GameState state) =>
      (state: state, effects: const <GameEffect>[]);

  static JoinRoom _join(GameState state) {
    final epoch = state.epoch;
    return JoinRoom(
      lastSeq: epoch == null ? null : state.lastSeq,
      epoch: epoch,
    );
  }

  static Step _resync(GameState state) {
    return (
      state: state.copyWith(synced: false),
      effects: <GameEffect>[const CancelGapTimer(), _join(state)],
    );
  }

  static Step _touch(GameState state, CellTouched touch) {
    final index = touch.index;
    if (index < 0 ||
        index >= state.target.length ||
        state.target[index] == 0 ||
        state.display[index] == touch.color) {
      return _same(state);
    }
    final pending = <PendingOp>[...state.pending];
    final last = pending.isEmpty ? null : pending.last;
    if (last is PendingPaint &&
        last.sentAtMs == null &&
        last.actionId == touch.actionId &&
        (last.cells.length < maxBatchCells || last.cells.containsKey(index))) {
      pending.last = last.withCell(index, touch.color);
    } else {
      pending.add(
        PendingPaint(
          opId: touch.opId,
          actionId: touch.actionId,
          cells: <int, int>{index: touch.color},
        ),
      );
    }
    final display = Uint8List.fromList(state.display)..[index] = touch.color;
    return _state(state.copyWith(pending: pending, display: display));
  }

  static Step _flush(GameState state, int nowMs) {
    if (!state.synced) {
      return _same(state);
    }
    final effects = <GameEffect>[];
    final pending = <PendingOp>[];
    for (final op in state.pending) {
      if (op.sentAtMs != null) {
        pending.add(op);
        continue;
      }
      final sent = op.sentAt(nowMs);
      pending.add(sent);
      effects.add(SendCommand(sent));
    }
    return (state: state.copyWith(pending: pending), effects: effects);
  }

  static Step _joined(GameState state, JoinSucceeded join) {
    // Acknowledged paints are part of what the server now sends, or were lost
    // with its previous epoch: either way the server wins.
    final kept = state.pending.where((op) {
      if (op is PendingPaint && op.ackSeq != null) {
        return false;
      }
      final sentAt = op.sentAtMs;
      return sentAt == null || join.nowMs - sentAt <= dedupeWindowMs;
    }).toList();

    var next = state.copyWith(pending: kept, epoch: join.epoch, synced: true);
    final grid = join.grid;
    if (grid == null) {
      for (final event in join.events) {
        if (event.seq > next.lastSeq) {
          next = _apply(next, event);
        }
      }
    } else {
      next = next.copyWith(confirmed: Uint8List.fromList(grid));
    }
    next = next.copyWith(
      lastSeq: join.seq,
      buffer: <int, GameEvent>{
        for (final entry in state.buffer.entries)
          if (entry.key > join.seq && entry.value.epoch == join.epoch)
            entry.key: entry.value,
      },
    );
    next = _drain(next);

    final effects = <GameEffect>[const CancelGapTimer()];
    final pending = <PendingOp>[];
    for (final op in next.pending) {
      final sent = op.sentAtMs == null ? op.sentAt(join.nowMs) : op;
      pending.add(sent);
      effects.add(SendCommand(sent));
    }
    if (next.buffer.isNotEmpty) {
      effects.add(const StartGapTimer());
    }
    return (
      state: _withDisplay(next.copyWith(pending: pending)),
      effects: effects,
    );
  }

  static Step _received(GameState state, GameEvent event) {
    final buffered = <int, GameEvent>{...state.buffer, event.seq: event};
    final epoch = state.epoch;
    if (!state.synced || epoch == null) {
      return _state(state.copyWith(buffer: buffered));
    }
    if (event.epoch > epoch) {
      return _resync(state.copyWith(buffer: buffered));
    }
    if (event.epoch < epoch || event.seq <= state.lastSeq) {
      return _same(state);
    }
    final next = _withDisplay(_drain(state.copyWith(buffer: buffered)));
    return (
      state: next,
      effects: <GameEffect>[
        if (state.buffer.isEmpty && next.buffer.isNotEmpty)
          const StartGapTimer(),
        if (state.buffer.isNotEmpty && next.buffer.isEmpty)
          const CancelGapTimer(),
      ],
    );
  }

  static Step _accepted(GameState state, String opId, int? seq) {
    final pending = <PendingOp>[];
    for (final op in state.pending) {
      if (op.opId != opId) {
        pending.add(op);
      } else if (op is PendingPaint && seq != null && seq > state.lastSeq) {
        // Kept on screen until the event itself arrives.
        pending.add(op.acknowledged(seq));
      }
    }
    return _state(_withDisplay(state.copyWith(pending: pending)));
  }

  static GameState _drain(GameState state) {
    var next = state;
    var event = next.buffer[next.lastSeq + 1];
    while (event != null) {
      next = _apply(
        next.copyWith(
          buffer: <int, GameEvent>{...next.buffer}..remove(event.seq),
        ),
        event,
      );
      event = next.buffer[next.lastSeq + 1];
    }
    return next;
  }

  static GameState _apply(GameState state, GameEvent event) {
    final confirmed = Uint8List.fromList(state.confirmed);
    for (final cell in event.cells.entries) {
      confirmed[cell.key] = cell.value;
    }
    return state.copyWith(
      confirmed: confirmed,
      lastSeq: event.seq,
      pending: state.pending.where((op) {
        final ackSeq = op is PendingPaint ? op.ackSeq : null;
        return ackSeq == null || ackSeq > event.seq;
      }).toList(),
    );
  }

  static GameState _withDisplay(GameState state) {
    final display = Uint8List.fromList(state.confirmed);
    for (final op in state.pending) {
      if (op is PendingPaint) {
        for (final cell in op.cells.entries) {
          display[cell.key] = cell.value;
        }
      }
    }
    return state.copyWith(display: display);
  }
}
