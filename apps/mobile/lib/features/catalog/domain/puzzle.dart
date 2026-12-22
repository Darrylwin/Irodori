import 'package:freezed_annotation/freezed_annotation.dart';

part 'puzzle.freezed.dart';

@freezed
abstract class PaletteColor with _$PaletteColor {
  /// [rgb] is `0xRRGGBB`.
  const factory PaletteColor({required int number, required int rgb}) =
      _PaletteColor;
}

@freezed
abstract class Puzzle with _$Puzzle {
  /// [target] holds `width * height` color numbers, row by row.
  const factory Puzzle({
    required String id,
    required String title,
    required int difficulty,
    required int width,
    required int height,
    required int paintableCells,
    required List<PaletteColor> palette,
    required List<int> target,
  }) = _Puzzle;
}
