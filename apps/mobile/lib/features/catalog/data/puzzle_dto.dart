import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:irodori/core/grid_codec.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';

part 'puzzle_dto.freezed.dart';
part 'puzzle_dto.g.dart';

final RegExp _hexColor = RegExp(r'^#[0-9A-Fa-f]{6}$');

@freezed
abstract class PaletteColorDto with _$PaletteColorDto {
  const factory PaletteColorDto({required int number, required String hex}) =
      _PaletteColorDto;

  const PaletteColorDto._();

  factory PaletteColorDto.fromJson(Map<String, dynamic> json) =>
      _$PaletteColorDtoFromJson(json);

  PaletteColor toDomain() {
    if (!_hexColor.hasMatch(hex)) {
      throw FormatException('invalid color', hex);
    }
    return PaletteColor(
      number: number,
      rgb: int.parse(hex.substring(1), radix: 16),
    );
  }
}

@freezed
abstract class PuzzleDto with _$PuzzleDto {
  const factory PuzzleDto({
    required String id,
    required String title,
    required int difficulty,
    required int width,
    required int height,
    required int paintableCells,
    required List<PaletteColorDto> palette,
    required String targetGrid,
  }) = _PuzzleDto;

  const PuzzleDto._();

  factory PuzzleDto.fromJson(Map<String, dynamic> json) =>
      _$PuzzleDtoFromJson(json);

  Puzzle toDomain() {
    final target = GridCodec.decode(targetGrid);
    if (target.length != width * height) {
      throw const FormatException('grid size does not match the dimensions');
    }
    return Puzzle(
      id: id,
      title: title,
      difficulty: difficulty,
      width: width,
      height: height,
      paintableCells: paintableCells,
      palette: palette.map((color) => color.toDomain()).toList(),
      target: target,
    );
  }
}
