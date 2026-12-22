import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/shared/load_cubit.dart';

final class RoomView {
  const RoomView({required this.joined, required this.invites});

  final JoinedRoom joined;

  /// Usable invites, only loaded for the host.
  final List<Invite> invites;

  bool get isHost => joined.room.members.any(
    (member) => member.id == joined.participantId && member.isHost,
  );
}

class RoomCubit extends LoadCubit<RoomView> {
  RoomCubit(this._rooms, this.roomId) : super(() => _fetch(_rooms, roomId));

  final RoomsRepository _rooms;
  final String roomId;

  /// Rejoining is how the server tells which member the caller is.
  static Future<RoomView> _fetch(RoomsRepository rooms, String roomId) async {
    final joined = await rooms.rejoin(roomId);
    final view = RoomView(joined: joined, invites: const <Invite>[]);
    if (!view.isHost) {
      return view;
    }
    final invites = await rooms.invites(roomId);
    final now = DateTime.now();
    return RoomView(
      joined: joined,
      invites: invites
          .where((i) => i.revokedAt == null && i.expiresAt.isAfter(now))
          .toList(),
    );
  }

  /// The url of the new invite, or null when it could not be created.
  Future<String?> createInvite() async {
    String? url;
    await act(() async {
      url = (await _rooms.createInvite(roomId)).url;
    });
    return url;
  }

  Future<bool> revoke(String inviteId) async =>
      act(() => _rooms.revokeInvite(roomId, inviteId));

  Future<bool> remove(String participantId) async =>
      act(() => _rooms.removeMember(roomId, participantId));

  Future<bool> leave() async => perform(() => _rooms.leave(roomId));

  Future<bool> end() async => perform(() => _rooms.end(roomId));
}
