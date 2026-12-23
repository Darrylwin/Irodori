import 'package:irodori/features/game/domain/game_state.dart';
import 'package:irodori/features/rooms/domain/room.dart';

/// What an event changes besides the grid.
sealed class RoomChange {
  const RoomChange();
}

final class MemberJoined extends RoomChange {
  const MemberJoined(this.member);

  final Participant member;
}

final class MemberGone extends RoomChange {
  const MemberGone(this.participantId);

  final String participantId;
}

final class HostChanged extends RoomChange {
  const HostChanged(this.participantId);

  final String participantId;
}

final class RoomClosed extends RoomChange {
  const RoomClosed(this.status);

  final RoomStatus status;
}

/// Every status after [reconnecting] is final.
enum LinkStatus {
  connecting,
  synced,
  reconnecting,

  /// Another connection of the same player took over.
  replaced,

  /// The server closed a connection that sent too many commands.
  throttled,

  /// The server does not speak the protocol version of this application.
  outdated,

  /// The room cannot be joined: retrying would not help.
  failed,
  removed,
  closed,
  signedOut,
}

final class CursorPosition {
  const CursorPosition(this.participantId, this.index);

  final String participantId;

  /// Null when the cursor disappears.
  final int? index;
}

final class GameSnapshot {
  const GameSnapshot({
    required this.game,
    required this.link,
    this.members = const <Participant>[],
    this.present = const <String>{},
    this.participantId,
    this.closedAs,
  });

  final GameState game;
  final LinkStatus link;
  final List<Participant> members;
  final Set<String> present;
  final String? participantId;
  final RoomStatus? closedAs;
}
