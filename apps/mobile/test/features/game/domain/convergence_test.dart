import 'dart:collection';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/features/game/domain/game_effect.dart';
import 'package:irodori/features/game/domain/game_input.dart';
import 'package:irodori/features/game/domain/game_reducer.dart';
import 'package:irodori/features/game/domain/game_state.dart';
import 'package:irodori/features/game/domain/pending_op.dart';

const int _size = 12;

/// Reference server and one client, linked by two ordered channels.
final class _World {
  _World(int seed) : random = Random(seed);

  final Random random;
  final Uint8List grid = Uint8List(_size);
  final List<GameEvent> log = <GameEvent>[];
  final Map<String, int?> done = <String, int?>{};
  final Queue<GameEffect> up = Queue<GameEffect>();
  final Queue<GameInput> down = Queue<GameInput>();
  GameState client = GameState.initial(List<int>.filled(_size, 1));
  int epoch = 0;
  int ids = 0;
  int now = 0;
  bool connected = false;
  bool joined = false;

  void feed(GameInput input) {
    final step = GameReducer.reduce(client, input);
    client = step.state;
    up.addAll(step.effects.where((e) => e is JoinRoom || e is SendCommand));
  }

  int emit(Map<int, int> cells) {
    for (final cell in cells.entries) {
      grid[cell.key] = cell.value;
    }
    final event = GameEvent(seq: log.length + 1, epoch: epoch, cells: cells);
    log.add(event);
    if (joined) {
      down.add(EventReceived(event));
    }
    return event.seq;
  }

  Map<int, int> randomCells() => <int, int>{
    random.nextInt(_size): random.nextInt(3),
  };

  void serve() {
    if (up.isEmpty) {
      return;
    }
    final request = up.removeFirst();
    if (request is JoinRoom) {
      joined = true;
      final last = request.lastSeq;
      final delta = last != null && request.epoch == epoch && random.nextBool();
      down.add(
        JoinSucceeded(
          epoch: epoch,
          seq: log.length,
          nowMs: now,
          grid: delta ? null : Uint8List.fromList(grid),
          events: delta ? log.sublist(last) : const <GameEvent>[],
        ),
      );
    } else if (request is SendCommand) {
      final op = request.op;
      if (!done.containsKey(op.opId)) {
        if (op is PendingPaint) {
          final changes = op.cells.entries.any((c) => grid[c.key] != c.value);
          done[op.opId] = changes ? emit(op.cells) : null;
        } else {
          done[op.opId] = emit(randomCells());
        }
      }
      down.add(CommandAccepted(op.opId, seq: done[op.opId]));
    }
  }

  void deliver() {
    if (down.isNotEmpty) {
      feed(down.removeFirst());
    }
  }

  void connect() {
    connected = true;
    feed(const ConnectionOpened());
  }

  void disconnect() {
    connected = false;
    joined = false;
    up.clear();
    down.clear();
    feed(const ConnectionLost());
  }

  void randomStep() {
    now += 10;
    switch (random.nextInt(9)) {
      case 0 || 1:
        feed(
          CellTouched(
            opId: 'op${ids++}',
            actionId: 'a${random.nextInt(3)}',
            index: random.nextInt(_size),
            color: random.nextInt(3),
          ),
        );
      case 2:
        feed(BatchDue(now));
      case 3:
        if (connected) {
          serve();
        } else {
          connect();
        }
      case 4 || 5:
        deliver();
      case 6:
        emit(randomCells());
      case 7:
        if (random.nextInt(4) == 0) {
          feed(UndoRequested(opId: 'undo${ids++}', nowMs: now));
        }
      case 8:
        if (connected && random.nextInt(4) == 0) {
          disconnect();
          // A server restart now and then.
          if (random.nextBool()) {
            epoch++;
          }
        }
    }
  }

  void settle() {
    if (!connected) {
      connect();
    }
    for (var i = 0; i < 2000; i++) {
      feed(BatchDue(now));
      serve();
      deliver();
    }
  }
}

void main() {
  test('converges to the server grid whatever the interleaving', () {
    for (var seed = 0; seed < 300; seed++) {
      final world = _World(seed)..connect();
      for (var i = 0; i < 300; i++) {
        world.randomStep();
      }
      world.settle();

      expect(world.client.pending, isEmpty, reason: 'seed $seed');
      expect(world.client.confirmed, world.grid, reason: 'seed $seed');
      expect(world.client.display, world.grid, reason: 'seed $seed');
    }
  });
}
