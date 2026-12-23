import 'dart:typed_data';

import 'package:irodori/features/game/domain/game_room.dart';
import 'package:irodori/features/game/domain/game_state.dart';
import 'package:irodori/features/rooms/domain/room.dart';

final class JoinAnswer {
  const JoinAnswer({
    required this.participantId,
    required this.epoch,
    required this.seq,
    required this.members,
    required this.present,
    this.grid,
    this.events = const <GameEvent>[],
  });

  final String participantId;
  final int epoch;
  final int seq;
  final List<Participant> members;
  final Set<String> present;

  /// Set for a full resynchronization.
  final Uint8List? grid;
  final List<GameEvent> events;
}

sealed class RealtimeSignal {
  const RealtimeSignal();
}

final class SocketConnected extends RealtimeSignal {
  const SocketConnected();
}

final class SocketDisconnected extends RealtimeSignal {
  const SocketDisconnected({required this.byServer});

  /// The server closed the connection: there is no automatic reconnection.
  final bool byServer;
}

/// The token is refused and could not be renewed.
final class SocketRefused extends RealtimeSignal {
  const SocketRefused();
}

final class EventMessage extends RealtimeSignal {
  const EventMessage(this.event, [this.change]);

  final GameEvent event;
  final RoomChange? change;
}

final class PresenceMessage extends RealtimeSignal {
  const PresenceMessage(this.present);

  final Set<String> present;
}

final class CursorMessage extends RealtimeSignal {
  const CursorMessage(this.position);

  final CursorPosition position;
}

/// Commands throw `AppFailure`, with `timeout` or `network` when the server
/// did not answer.
abstract interface class RealtimeClient {
  Stream<RealtimeSignal> get signals;

  void connect();

  Future<JoinAnswer> join(String roomId, {int? lastSeq, int? epoch});

  /// The sequence number, or null when nothing changed.
  Future<int?> paint(String opId, String actionId, Map<int, int> cells);

  Future<int?> undo(String opId);

  void moveCursor(int? index);

  Future<void> dispose();
}
