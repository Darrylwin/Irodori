import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

const String _titles = 'SpaceGrotesk';
const String _body = 'Inter';

TextStyle _style(
  String family,
  double size,
  FontWeight weight,
  Color color, {
  double height = 1.4,
}) => TextStyle(
  fontFamily: family,
  fontSize: size,
  fontWeight: weight,
  // Both files are variable fonts: the weight is an axis.
  fontVariations: <FontVariation>[
    FontVariation('wght', weight.value.toDouble()),
  ],
  color: color,
  height: height,
);

// ASSUMPTION: sizes, to be checked against the mockups.
TextTheme irodoriTextTheme(IrodoriColors colors) {
  TextStyle title(double size) =>
      _style(_titles, size, FontWeight.w700, colors.ink, height: 1.2);
  TextStyle body(double size, FontWeight weight, [Color? color]) =>
      _style(_body, size, weight, color ?? colors.ink);
  return TextTheme(
    displayMedium: title(40),
    displaySmall: title(32),
    headlineMedium: title(28),
    titleLarge: title(22),
    titleMedium: body(16, FontWeight.w600),
    bodyLarge: body(16, FontWeight.w400),
    bodyMedium: body(14, FontWeight.w400),
    bodySmall: body(12, FontWeight.w400, colors.muted),
    labelLarge: body(16, FontWeight.w600),
    labelMedium: body(12, FontWeight.w600),
  );
}
