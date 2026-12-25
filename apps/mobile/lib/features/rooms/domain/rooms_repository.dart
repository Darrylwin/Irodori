import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';

/// Failures are `AppFailure`.
abstract interface class RoomsRepository {
  Future<JoinedRoom> create(String puzzleId);

  /// Accounts only.
  Future<JoinedRoom> joinByCode(String code);

  Future<RoomPage> mine({required bool closed, String? cursor});

  Future<Room> room(String roomId);

  /// Closed rooms only.
  Future<RoomResult> result(String roomId);

  /// Every drawing step of a closed room: color by cell index, in order.
  Future<List<Map<int, int>>> timelapse(String roomId);

  Future<JoinedRoom> rejoin(String roomId);

  Future<void> leave(String roomId);

  Future<void> end(String roomId);

  Future<void> removeMember(String roomId, String participantId);

  Future<Invite> createInvite(String roomId);

  Future<List<Invite>> invites(String roomId);

  Future<void> revokeInvite(String roomId, String inviteId);

  Future<InvitePreview> previewInvite(String token);

  /// Opens a guest session when there is none, in which case [displayName] is
  /// required.
  Future<JoinedRoom> acceptInvite(String token, {String? displayName});
}
