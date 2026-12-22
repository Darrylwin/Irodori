import 'package:freezed_annotation/freezed_annotation.dart';

part 'room.freezed.dart';

enum RoomStatus { active, completed, ended, expired }

@freezed
abstract class Participant with _$Participant {
  const factory Participant({
    required String id,
    required String displayName,
    required int colorSlot,
    required bool isBot,
    required bool isHost,
  }) = _Participant;
}

@freezed
abstract class Room with _$Room {
  const factory Room({
    required String id,
    required String code,
    required RoomStatus status,
    required String puzzleId,
    required int maxPlayers,
    required int correctCells,
    required int paintableCells,
    required List<Participant> members,
  }) = _Room;
}

/// A room together with the seat of the caller.
@freezed
abstract class JoinedRoom with _$JoinedRoom {
  const factory JoinedRoom({
    required Room room,
    required String participantId,
  }) = _JoinedRoom;
}

@freezed
abstract class RoomSummary with _$RoomSummary {
  const factory RoomSummary({
    required String id,
    required RoomStatus status,
    required String puzzleId,
    required String puzzleTitle,
    required int correctCells,
    required int paintableCells,
    required int memberCount,
    required DateTime createdAt,
  }) = _RoomSummary;

  const RoomSummary._();

  double get progress =>
      paintableCells == 0 ? 0 : correctCells / paintableCells;
}

@freezed
abstract class RoomPage with _$RoomPage {
  const factory RoomPage({
    required List<RoomSummary> items,
    String? nextCursor,
  }) = _RoomPage;
}

@freezed
abstract class Invite with _$Invite {
  /// [url] is only known when the invite has just been created.
  const factory Invite({
    required String id,
    required DateTime expiresAt,
    required int useCount,
    String? url,
    DateTime? revokedAt,
    int? maxUses,
  }) = _Invite;
}

@freezed
abstract class InvitePreview with _$InvitePreview {
  const factory InvitePreview({
    required String puzzleTitle,
    required int memberCount,
    required int maxPlayers,
    required RoomStatus status,
  }) = _InvitePreview;
}
