import 'dart:async';

import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/game/domain/game_effect.dart';
import 'package:irodori/features/game/domain/game_input.dart';
import 'package:irodori/features/game/domain/game_reducer.dart';
import 'package:irodori/features/game/domain/game_room.dart';
import 'package:irodori/features/game/domain/game_state.dart';
import 'package:irodori/features/game/domain/pending_op.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:uuid/uuid.dart';

const Duration _batchInterval = Duration(milliseconds: 50);
const Duration _gapWait = Duration(milliseconds: 500);
const Duration _joinRetry = Duration(seconds: 3);

/// The server allows five joins per minute and per connection.
const Duration _limitedJoinRetry = Duration(seconds: 15);

/// Answers that cannot be used, in a row, before giving up.
const int _maxBrokenJoins = 3;

/// The server disconnects after too many refusals within this window.
const int _throttleWindowMs = 10000;

/// Owns the connection and the timers of one game, and runs the effects of
/// [GameReducer].
class GameSession {
  GameSession({
    required this._client,
    required this.roomId,
    required List<int> target,
    String Function()? newId,
    int Function()? nowMs,
  }) : _state = GameState.initial(target),
       _newId = newId ?? const Uuid().v4,
       _nowMs = nowMs ?? (() => DateTime.now().millisecondsSinceEpoch);

  final String roomId;
  final RealtimeClient _client;
  final String Function() _newId;
  final int Function() _nowMs;

  final StreamController<GameSnapshot> _snapshots =
      StreamController<GameSnapshot>.broadcast();
  final StreamController<CursorPosition> _cursors =
      StreamController<CursorPosition>.broadcast();
  final StreamController<AppFailure> _failures =
      StreamController<AppFailure>.broadcast();

  StreamSubscription<RealtimeSignal>? _signals;
  GameState _state;
  LinkStatus _link = LinkStatus.connecting;
  List<Participant> _members = const <Participant>[];
  Set<String> _present = const <String>{};
  String? _participantId;
  RoomStatus? _closedAs;
  String? _actionId;
  Timer? _batchTimer;
  Timer? _gapTimer;
  Timer? _retryTimer;
  int _connection = 0;
  int _joinAttempt = 0;
  int _brokenJoins = 0;
  int? _limitedAtMs;
  bool _over = false;

  Stream<GameSnapshot> get snapshots => _snapshots.stream;

  Stream<CursorPosition> get cursors => _cursors.stream;

  /// Refused commands, for the UI to report.
  Stream<AppFailure> get failures => _failures.stream;

  GameSnapshot get snapshot => GameSnapshot(
    game: _state,
    link: _link,
    members: _members,
    present: _present,
    participantId: _participantId,
    closedAs: _closedAs,
  );

  void start() {
    _signals = _client.signals.listen(_onSignal);
    _client.connect();
  }

  void beginGesture() => _actionId = _newId();

  void paint(int index, int color) {
    final actionId = _actionId;
    if (_over || actionId == null) {
      return;
    }
    _apply(
      CellTouched(
        opId: _newId(),
        actionId: actionId,
        index: index,
        color: color,
      ),
    );
    _batchTimer ??= Timer(_batchInterval, _flush);
  }

  void endGesture() {
    _flush();
    _actionId = null;
  }

  void undo() {
    if (!_over && _state.synced) {
      _apply(UndoRequested(opId: _newId(), nowMs: _nowMs()));
    }
  }

  void moveCursor(int? index) {
    if (!_over && _state.synced) {
      _client.moveCursor(index);
    }
  }

  Future<void> close() async {
    _over = true;
    _cancelTimers();
    await _signals?.cancel();
    await _client.dispose();
    await _snapshots.close();
    await _cursors.close();
    await _failures.close();
  }

  void _flush() {
    _batchTimer?.cancel();
    _batchTimer = null;
    if (!_over) {
      _apply(BatchDue(_nowMs()));
    }
  }

  void _onSignal(RealtimeSignal signal) {
    if (_over) {
      return;
    }
    switch (signal) {
      case SocketConnected():
        _connection++;
        _link = LinkStatus.connecting;
        _apply(const ConnectionOpened());
      case SocketDisconnected(:final byServer):
        _connection++;
        _joinAttempt++;
        _retryTimer?.cancel();
        if (byServer) {
          _end(_serverClosure());
        } else {
          _link = LinkStatus.reconnecting;
          _apply(const ConnectionLost());
        }
      case SocketRefused():
        _end(LinkStatus.signedOut);
      case EventMessage(:final event, :final change):
        _apply(EventReceived(event));
        if (change != null) {
          _applyChange(change);
        }
      case PresenceMessage(:final present):
        _present = present;
        _publish();
      case CursorMessage(:final position):
        _cursors.add(position);
    }
  }

  /// The server gives no reason: recent rate limit refusals are the only clue.
  LinkStatus _serverClosure() {
    final limitedAt = _limitedAtMs;
    return limitedAt != null && _nowMs() - limitedAt <= _throttleWindowMs
        ? LinkStatus.throttled
        : LinkStatus.replaced;
  }

  void _applyChange(RoomChange change) {
    switch (change) {
      case MemberJoined(:final member):
        _members = <Participant>[
          ..._members.where((other) => other.id != member.id),
          member,
        ];
      case MemberGone(:final participantId):
        if (participantId == _participantId) {
          _end(LinkStatus.removed);
          return;
        }
        _members = _members
            .where((member) => member.id != participantId)
            .toList();
      case HostChanged(:final participantId):
        _members = <Participant>[
          for (final member in _members)
            member.copyWith(isHost: member.id == participantId),
        ];
      case RoomClosed(:final status):
        _closedAs = status;
        _end(LinkStatus.closed);
        return;
    }
    _publish();
  }

  void _apply(GameInput input) {
    final step = GameReducer.reduce(_state, input);
    _state = step.state;
    for (final effect in step.effects) {
      switch (effect) {
        case JoinRoom():
          unawaited(_join(effect));
        case SendCommand(:final op):
          unawaited(_send(op));
        case StartGapTimer():
          _gapTimer?.cancel();
          _gapTimer = Timer(_gapWait, () => _apply(const GapTimedOut()));
        case CancelGapTimer():
          _gapTimer?.cancel();
      }
    }
    _publish();
  }

  Future<void> _join(JoinRoom effect) async {
    _retryTimer?.cancel();
    final attempt = ++_joinAttempt;
    try {
      final answer = await _client.join(
        roomId,
        lastSeq: effect.lastSeq,
        epoch: effect.epoch,
      );
      if (attempt != _joinAttempt || _over) {
        return;
      }
      _brokenJoins = 0;
      _participantId = answer.participantId;
      _members = answer.members;
      _present = answer.present;
      _link = LinkStatus.synced;
      _apply(
        JoinSucceeded(
          epoch: answer.epoch,
          seq: answer.seq,
          nowMs: _nowMs(),
          grid: answer.grid,
          events: answer.events,
        ),
      );
    } on AppFailure catch (failure) {
      if (attempt != _joinAttempt || _over) {
        return;
      }
      switch (failure.code) {
        case ErrorCode.roomClosed:
          _end(LinkStatus.closed);
        case ErrorCode.notAMember || ErrorCode.removedFromRoom:
          _end(LinkStatus.removed);
        case ErrorCode.unsupportedVersion:
          _end(LinkStatus.outdated);
        case ErrorCode.unknown ||
            ErrorCode.internal ||
            ErrorCode.validationFailed:
          if (++_brokenJoins >= _maxBrokenJoins) {
            _end(LinkStatus.failed);
          } else {
            _retryJoin(effect, _joinRetry);
          }
        case ErrorCode.rateLimited:
          _retryJoin(effect, _limitedJoinRetry);
        default:
          _retryJoin(effect, _joinRetry);
      }
    }
  }

  void _retryJoin(JoinRoom effect, Duration delay) {
    _retryTimer = Timer(delay, () => unawaited(_join(effect)));
  }

  Future<void> _send(PendingOp op) async {
    final connection = _connection;
    try {
      final seq = switch (op) {
        PendingPaint(:final actionId, :final cells) => await _client.paint(
          op.opId,
          actionId,
          cells,
        ),
        PendingUndo() => await _client.undo(op.opId),
      };
      if (connection == _connection && !_over) {
        _apply(CommandAccepted(op.opId, seq: seq));
      }
    } on AppFailure catch (failure) {
      if (failure.code == ErrorCode.rateLimited) {
        _limitedAtMs = _nowMs();
      }
      if (connection != _connection || _over) {
        return;
      }
      switch (failure.code) {
        case ErrorCode.timeout || ErrorCode.network || ErrorCode.notJoined:
          _apply(const CommandUnanswered());
        default:
          _apply(CommandRejected(op.opId));
          _failures.add(failure);
      }
    }
  }

  void _end(LinkStatus status) {
    _over = true;
    _link = status;
    _cancelTimers();
    _publish();
  }

  void _cancelTimers() {
    _batchTimer?.cancel();
    _gapTimer?.cancel();
    _retryTimer?.cancel();
  }

  void _publish() {
    if (!_snapshots.isClosed) {
      _snapshots.add(snapshot);
    }
  }
}
