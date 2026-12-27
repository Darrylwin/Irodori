import 'package:material_ui/material_ui.dart';

abstract final class Spacing {
  static const double xs = 4;
  static const double s = 8;
  static const double m = 16;
  static const double l = 24;
  static const double xl = 32;
  static const double page = m;
}

abstract final class Radii {
  static const double control = 16;
  static const double card = 20;
  static const double sheet = 28;
}

abstract final class Sizes {
  static const double touchTarget = 44;
  static const double primaryButton = 52;
  static const double swatch = 48;
}

/// Colors of the interface. Game colors never come from here: they belong to
/// the puzzle.
@immutable
class IrodoriColors extends ThemeExtension<IrodoriColors> {
  const IrodoriColors({
    required this.background,
    required this.surface,
    required this.ink,
    required this.muted,
    required this.accent,
    required this.onAccent,
    required this.link,
    required this.emptyCell,
    required this.border,
    required this.fieldBorder,
    required this.ochre,
    required this.teal,
    required this.blue,
  });

  static const IrodoriColors light = IrodoriColors(
    background: Color(0xFFFBF7F0),
    surface: Color(0xFFFFFFFF),
    ink: Color(0xFF1F1B16),
    muted: Color(0xFF6B6358),
    accent: Color(0xFFC8401F),
    onAccent: Color(0xFFFFFFFF),
    link: Color(0xFFC8401F),
    emptyCell: Color(0xFFEFE7DA),
    border: Color(0xFFE3D9C7),
    fieldBorder: Color(0xFF8C8272),
    ochre: Color(0xFFE9A23B),
    teal: Color(0xFF1F8A7A),
    blue: Color(0xFF2F5DA8),
  );

  // ASSUMPTION: the dark theme is not designed, only the blue is given.
  static const IrodoriColors dark = IrodoriColors(
    background: Color(0xFF1F1B16),
    surface: Color(0xFF2A251F),
    ink: Color(0xFFFBF7F0),
    muted: Color(0xFFBFB6A8),
    accent: Color(0xFFC8401F),
    onAccent: Color(0xFFFFFFFF),
    // The accent is not readable as text on a dark background.
    link: Color(0xFFF2795A),
    emptyCell: Color(0xFF3A342C),
    border: Color(0xFF453E34),
    fieldBorder: Color(0xFF8C8272),
    ochre: Color(0xFFE9A23B),
    teal: Color(0xFF1F8A7A),
    blue: Color(0xFF3F74D0),
  );

  final Color background;
  final Color surface;
  final Color ink;
  final Color muted;
  final Color accent;
  final Color onAccent;
  final Color link;
  final Color emptyCell;
  final Color border;
  final Color fieldBorder;
  final Color ochre;
  final Color teal;
  final Color blue;

  @override
  IrodoriColors copyWith() => this;

  /// Switches at once: the two palettes are never blended.
  @override
  IrodoriColors lerp(IrodoriColors? other, double t) =>
      other == null || t < 0.5 ? this : other;
}

extension IrodoriContext on BuildContext {
  IrodoriColors get colors {
    final theme = Theme.of(this);
    return theme.extension<IrodoriColors>() ??
        (theme.brightness == Brightness.dark
            ? IrodoriColors.dark
            : IrodoriColors.light);
  }
}
