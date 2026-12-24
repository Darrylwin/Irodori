import 'dart:async';

import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/application/game_session.dart';
import 'package:irodori/features/game/application/game_session_factory.dart';
import 'package:irodori/features/game/domain/game_room.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';

const Duration _cursorInterval = Duration(milliseconds: 100);

sealed class GameEvent {
  const GameEvent();
}

final class GameStarted extends GameEvent {
  const GameStarted();
}

final class ColorSelected extends GameEvent {
  const ColorSelected(this.color);

  final int color;
}

final class UndoPressed extends GameEvent {
  const UndoPressed();
}

final class _SnapshotReceived extends GameEvent {
  const _SnapshotReceived(this.snapshot);

  final GameSnapshot snapshot;
}

final class _CommandRefused extends GameEvent {
  const _CommandRefused(this.failure);

  final AppFailure failure;
}

final class GameViewState {
  const GameViewState({
    this.puzzle,
    this.roomCode,
    this.link = LinkStatus.connecting,
    this.members = const <Participant>[],
    this.present = const <String>{},
    this.selectedColor = 1,
    this.correct = 0,
    this.loadFailure,
    this.refusal,
    this.refusals = 0,
  });

  final Puzzle? puzzle;
  final String? roomCode;
  final LinkStatus link;
  final List<Participant> members;
  final Set<String> present;

  /// Zero is the eraser.
  final int selectedColor;
  final int correct;
  final AppFailure? loadFailure;
  final AppFailure? refusal;

  /// Tells two identical refusals apart.
  final int refusals;

  GameViewState copyWith({
    Puzzle? puzzle,
    String? roomCode,
    LinkStatus? link,
    List<Participant>? members,
    Set<String>? present,
    int? selectedColor,
    int? correct,
    AppFailure? refusal,
    int? refusals,
  }) {
    return GameViewState(
      puzzle: puzzle ?? this.puzzle,
      roomCode: roomCode ?? this.roomCode,
      link: link ?? this.link,
      members: members ?? this.members,
      present: present ?? this.present,
      selectedColor: selectedColor ?? this.selectedColor,
      correct: correct ?? this.correct,
      refusal: refusal ?? this.refusal,
      refusals: refusals ?? this.refusals,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is GameViewState &&
      other.puzzle == puzzle &&
      other.roomCode == roomCode &&
      other.link == link &&
      other.members == members &&
      other.present == present &&
      other.selectedColor == selectedColor &&
      other.correct == correct &&
      other.loadFailure == loadFailure &&
      other.refusals == refusals;

  @override
  int get hashCode => Object.hash(
    puzzle,
    roomCode,
    link,
    members,
    present,
    selectedColor,
    correct,
    loadFailure,
    refusals,
  );
}

class GameBloc extends Bloc<GameEvent, GameViewState> {
  GameBloc({
    required this.roomId,
    required this._rooms,
    required this._catalog,
    required this._sessions,
  }) : super(const GameViewState()) {
    on<GameStarted>(_onStarted, transformer: droppable());
    on<ColorSelected>(
      (event, emit) => emit(state.copyWith(selectedColor: event.color)),
    );
    on<UndoPressed>((event, emit) => _session?.undo());
    on<_SnapshotReceived>(_onSnapshot);
    on<_CommandRefused>(
      (event, emit) => emit(
        state.copyWith(refusal: event.failure, refusals: state.refusals + 1),
      ),
    );
  }

  final String roomId;
  final RoomsRepository _rooms;
  final CatalogRepository _catalog;
  final GameSessionFactory _sessions;
  final GridController grid = GridController();

  GameSession? _session;
  StreamSubscription<GameSnapshot>? _snapshots;
  StreamSubscription<CursorPosition>? _cursors;
  StreamSubscription<AppFailure>? _failures;
  DateTime _cursorSentAt = DateTime.fromMillisecondsSinceEpoch(0);

  void beginStroke() => _session?.beginGesture();

  void paintCell(int x, int y) {
    final puzzle = state.puzzle;
    // Painting offline would pile up commands beyond the server limits.
    if (puzzle == null || state.link != LinkStatus.synced) {
      return;
    }
    final index = y * puzzle.width + x;
    _session?.paint(index, state.selectedColor);
    final now = DateTime.now();
    if (now.difference(_cursorSentAt) >= _cursorInterval) {
      _cursorSentAt = now;
      _session?.moveCursor(index);
    }
  }

  void endStroke() {
    _session?.endGesture();
    _session?.moveCursor(null);
  }

  @override
  Future<void> close() async {
    await _snapshots?.cancel();
    await _cursors?.cancel();
    await _failures?.cancel();
    await _session?.close();
    grid.dispose();
    return super.close();
  }

  Future<void> _onStarted(
    GameStarted event,
    Emitter<GameViewState> emit,
  ) async {
    if (_session != null) {
      return;
    }
    emit(const GameViewState());
    try {
      // Rejoining also covers a player coming back after leaving.
      final joined = await _rooms.rejoin(roomId);
      final puzzle = await _catalog.puzzle(joined.room.puzzleId);
      if (isClosed) {
        return;
      }
      final session = _sessions(roomId, puzzle.target);
      _session = session;
      _snapshots = session.snapshots.listen(
        (snapshot) => add(_SnapshotReceived(snapshot)),
      );
      _cursors = session.cursors.listen(
        (cursor) => grid.moveCursor(cursor.participantId, cursor.index),
      );
      _failures = session.failures.listen(
        (failure) => add(_CommandRefused(failure)),
      );
      grid.show(session.snapshot.game.display);
      emit(state.copyWith(puzzle: puzzle, roomCode: joined.room.code));
      session.start();
    } on AppFailure catch (failure) {
      emit(
        failure.code == ErrorCode.roomClosed
            ? const GameViewState(link: LinkStatus.closed)
            : GameViewState(loadFailure: failure),
      );
    }
  }

  void _onSnapshot(_SnapshotReceived event, Emitter<GameViewState> emit) {
    final snapshot = event.snapshot;
    final game = snapshot.game;
    grid.show(game.display);
    if (snapshot.members != state.members) {
      grid.keepCursorsOf(snapshot.members.map((m) => m.id).toSet());
    }
    var correct = 0;
    for (var i = 0; i < game.target.length; i++) {
      if (game.target[i] != 0 && game.confirmed[i] == game.target[i]) {
        correct++;
      }
    }
    emit(
      state.copyWith(
        link: snapshot.link,
        members: snapshot.members,
        present: snapshot.present,
        correct: correct,
      ),
    );
  }
}
