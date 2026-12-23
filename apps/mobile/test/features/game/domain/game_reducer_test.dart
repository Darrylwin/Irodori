import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/game/domain/game_effect.dart';
import 'package:irodori/features/game/domain/game_input.dart';
import 'package:irodori/features/game/domain/game_reducer.dart';
import 'package:irodori/features/game/domain/game_state.dart';

GameState _run(GameState state, List<GameInput> inputs) => inputs.fold(
  state,
  (current, input) => GameReducer.reduce(current, input).state,
);

GameState _joined() => _run(GameState.initial(<int>[1, 1, 1, 0]), <GameInput>[
  JoinSucceeded(epoch: 0, seq: 0, nowMs: 0, grid: Uint8List(4)),
]);

const CellTouched _touch = CellTouched(
  opId: 'o1',
  actionId: 'a1',
  index: 0,
  color: 1,
);

EventReceived _event(int seq, {int epoch = 0, Map<int, int>? cells}) {
  return EventReceived(
    GameEvent(seq: seq, epoch: epoch, cells: cells ?? <int, int>{}),
  );
}

void main() {
  test('shows a paint at once and confirms it with the echo', () {
    final painted = _run(_joined(), <GameInput>[_touch, const BatchDue(1)]);
    expect(painted.display[0], 1);
    expect(painted.confirmed[0], 0);

    final settled = _run(painted, <GameInput>[
      _event(1, cells: <int, int>{0: 1}),
      const CommandAccepted('o1', seq: 1),
    ]);
    expect(settled.confirmed[0], 1);
    expect(settled.pending, isEmpty);
  });

  test('ignores a non paintable cell', () {
    final state = _run(_joined(), <GameInput>[
      const CellTouched(opId: 'o', actionId: 'a', index: 3, color: 1),
    ]);
    expect(state.pending, isEmpty);
  });

  test('gives the cell back when the command is rejected', () {
    final state = _run(_joined(), <GameInput>[
      _touch,
      const BatchDue(1),
      const CommandRejected('o1'),
    ]);
    expect(state.display[0], 0);
  });

  test('waits for a missing event, then joins again', () {
    final ahead = GameReducer.reduce(_joined(), _event(2));
    expect(ahead.effects.single, isA<StartGapTimer>());

    final late = GameReducer.reduce(ahead.state, const GapTimedOut());
    expect(late.effects.whereType<JoinRoom>().single.lastSeq, 0);
  });

  test('applies buffered events in order', () {
    final state = _run(_joined(), <GameInput>[
      _event(2, cells: <int, int>{0: 0}),
      _event(1, cells: <int, int>{0: 1}),
    ]);
    expect(state.lastSeq, 2);
    expect(state.confirmed[0], 0);
  });

  test('joins again when the epoch grows, even with a lower seq', () {
    final state = _run(_joined(), <GameInput>[_event(1), _event(2)]);
    final step = GameReducer.reduce(state, _event(1, epoch: 1));
    expect(step.effects.whereType<JoinRoom>(), hasLength(1));
    expect(step.state.synced, isFalse);
  });

  test('sends an unanswered command again with the same opId', () {
    final step = GameReducer.reduce(
      _run(_joined(), <GameInput>[
        _touch,
        const BatchDue(1),
        const ConnectionLost(),
      ]),
      JoinSucceeded(epoch: 0, seq: 0, nowMs: 2, grid: Uint8List(4)),
    );
    expect(step.effects.whereType<SendCommand>().single.op.opId, 'o1');
    expect(step.state.display[0], 1);
  });

  test('drops a command older than the server memory', () {
    final state = _run(_joined(), <GameInput>[
      _touch,
      const BatchDue(1),
      const ConnectionLost(),
      JoinSucceeded(epoch: 0, seq: 0, nowMs: 200000, grid: Uint8List(4)),
    ]);
    expect(state.pending, isEmpty);
    expect(state.display[0], 0);
  });
}
