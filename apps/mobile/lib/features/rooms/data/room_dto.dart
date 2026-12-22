import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:irodori/features/rooms/domain/room.dart';

part 'room_dto.freezed.dart';
part 'room_dto.g.dart';

RoomStatus _status(String wire) => switch (wire) {
  'ACTIVE' => RoomStatus.active,
  'COMPLETED' => RoomStatus.completed,
  'ENDED' => RoomStatus.ended,
  'EXPIRED' => RoomStatus.expired,
  _ => throw FormatException('unknown room status', wire),
};

@freezed
abstract class ParticipantDto with _$ParticipantDto {
  const factory ParticipantDto({
    required String id,
    required String kind,
    required String role,
    required String displayName,
    required int colorSlot,
  }) = _ParticipantDto;

  const ParticipantDto._();

  factory ParticipantDto.fromJson(Map<String, dynamic> json) =>
      _$ParticipantDtoFromJson(json);

  Participant toDomain() => Participant(
    id: id,
    displayName: displayName,
    colorSlot: colorSlot,
    isBot: kind == 'BOT',
    isHost: role == 'HOST',
  );
}

@freezed
abstract class RoomDto with _$RoomDto {
  const factory RoomDto({
    required String id,
    required String code,
    required String status,
    required String puzzleId,
    required int maxPlayers,
    required int correctCells,
    required int paintableCells,
    required List<ParticipantDto> members,
  }) = _RoomDto;

  const RoomDto._();

  factory RoomDto.fromJson(Map<String, dynamic> json) =>
      _$RoomDtoFromJson(json);

  Room toDomain() => Room(
    id: id,
    code: code,
    status: _status(status),
    puzzleId: puzzleId,
    maxPlayers: maxPlayers,
    correctCells: correctCells,
    paintableCells: paintableCells,
    members: members.map((member) => member.toDomain()).toList(),
  );
}

@freezed
abstract class JoinedRoomDto with _$JoinedRoomDto {
  const factory JoinedRoomDto({
    required RoomDto room,
    required ParticipantDto participant,
  }) = _JoinedRoomDto;

  const JoinedRoomDto._();

  factory JoinedRoomDto.fromJson(Map<String, dynamic> json) =>
      _$JoinedRoomDtoFromJson(json);

  JoinedRoom toDomain() =>
      JoinedRoom(room: room.toDomain(), participantId: participant.id);
}

@freezed
abstract class SummaryPuzzleDto with _$SummaryPuzzleDto {
  const factory SummaryPuzzleDto({required String id, required String title}) =
      _SummaryPuzzleDto;

  factory SummaryPuzzleDto.fromJson(Map<String, dynamic> json) =>
      _$SummaryPuzzleDtoFromJson(json);
}

@freezed
abstract class RoomSummaryDto with _$RoomSummaryDto {
  const factory RoomSummaryDto({
    required String id,
    required String status,
    required SummaryPuzzleDto puzzle,
    required int correctCells,
    required int paintableCells,
    required int memberCount,
    required DateTime createdAt,
  }) = _RoomSummaryDto;

  const RoomSummaryDto._();

  factory RoomSummaryDto.fromJson(Map<String, dynamic> json) =>
      _$RoomSummaryDtoFromJson(json);

  RoomSummary toDomain() => RoomSummary(
    id: id,
    status: _status(status),
    puzzleId: puzzle.id,
    puzzleTitle: puzzle.title,
    correctCells: correctCells,
    paintableCells: paintableCells,
    memberCount: memberCount,
    createdAt: createdAt,
  );
}

@freezed
abstract class InviteDto with _$InviteDto {
  const factory InviteDto({
    required String id,
    required DateTime expiresAt,
    required int useCount,
    String? url,
    DateTime? revokedAt,
    int? maxUses,
  }) = _InviteDto;

  const InviteDto._();

  factory InviteDto.fromJson(Map<String, dynamic> json) =>
      _$InviteDtoFromJson(json);

  Invite toDomain() => Invite(
    id: id,
    expiresAt: expiresAt,
    useCount: useCount,
    url: url,
    revokedAt: revokedAt,
    maxUses: maxUses,
  );
}

@freezed
abstract class InvitePreviewDto with _$InvitePreviewDto {
  const factory InvitePreviewDto({
    required String puzzleTitle,
    required int memberCount,
    required int maxPlayers,
    required String status,
  }) = _InvitePreviewDto;

  const InvitePreviewDto._();

  factory InvitePreviewDto.fromJson(Map<String, dynamic> json) =>
      _$InvitePreviewDtoFromJson(json);

  InvitePreview toDomain() => InvitePreview(
    puzzleTitle: puzzleTitle,
    memberCount: memberCount,
    maxPlayers: maxPlayers,
    status: _status(status),
  );
}
