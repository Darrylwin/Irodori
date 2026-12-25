import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:irodori/core/grid_codec.dart';
import 'package:irodori/features/rooms/data/room_dto.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';

part 'result_dto.freezed.dart';
part 'result_dto.g.dart';

@freezed
abstract class PlayerStatsDto with _$PlayerStatsDto {
  const factory PlayerStatsDto({
    required String participantId,
    required String displayName,
    required String kind,
    required int colorSlot,
    required int cellsPainted,
  }) = _PlayerStatsDto;

  const PlayerStatsDto._();

  factory PlayerStatsDto.fromJson(Map<String, dynamic> json) =>
      _$PlayerStatsDtoFromJson(json);

  PlayerStats toDomain() => PlayerStats(
    participantId: participantId,
    displayName: displayName,
    colorSlot: colorSlot,
    isBot: kind == 'BOT',
    cellsPainted: cellsPainted,
  );
}

@freezed
abstract class RoomResultDto with _$RoomResultDto {
  const factory RoomResultDto({
    required RoomDto room,
    required String grid,
    required int correctCells,
    required int paintableCells,
    required bool journalAvailable,
    List<PlayerStatsDto>? stats,
  }) = _RoomResultDto;

  const RoomResultDto._();

  factory RoomResultDto.fromJson(Map<String, dynamic> json) =>
      _$RoomResultDtoFromJson(json);

  RoomResult toDomain() {
    final closed = room.toDomain();
    return RoomResult(
      status: closed.status,
      puzzleId: closed.puzzleId,
      grid: GridCodec.decode(grid),
      correctCells: correctCells,
      paintableCells: paintableCells,
      journalAvailable: journalAvailable,
      stats: stats?.map((player) => player.toDomain()).toList(),
    );
  }
}
