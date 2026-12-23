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

/// [replaced], [removed], [closed] and [signedOut] are final.
enum LinkStatus {
  connecting,
  synced,
  reconnecting,
  replaced,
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
