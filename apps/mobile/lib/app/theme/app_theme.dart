import 'package:material_ui/material_ui.dart';

/// Application themes. Game colors never come from here: they belong to the
/// puzzle (its palette).
abstract final class AppTheme {
  static const Color _seed = Color(0xFFC8401F);

  static ThemeData light() => _build(Brightness.light);

  static ThemeData dark() => _build(Brightness.dark);

  static ThemeData _build(Brightness brightness) {
    return ThemeData(
      colorScheme: ColorScheme.fromSeed(
        seedColor: _seed,
        brightness: brightness,
      ),
    );
  }
}
