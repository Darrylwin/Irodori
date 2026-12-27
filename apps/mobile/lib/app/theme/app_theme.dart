import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/design/typography.dart';
import 'package:material_ui/material_ui.dart';

/// Application themes, built from the design tokens.
abstract final class AppTheme {
  static ThemeData light() => _build(IrodoriColors.light, Brightness.light);

  static ThemeData dark() => _build(IrodoriColors.dark, Brightness.dark);

  static ThemeData _build(IrodoriColors colors, Brightness brightness) {
    final text = irodoriTextTheme(colors);
    final scheme =
        ColorScheme.fromSeed(
          seedColor: colors.accent,
          brightness: brightness,
        ).copyWith(
          primary: colors.accent,
          onPrimary: colors.onAccent,
          secondary: colors.teal,
          secondaryContainer: colors.emptyCell,
          onSecondaryContainer: colors.ink,
          surface: colors.background,
          onSurface: colors.ink,
          onSurfaceVariant: colors.muted,
          surfaceContainerLow: colors.surface,
          surfaceContainer: colors.surface,
          surfaceContainerHigh: colors.surface,
          surfaceContainerHighest: colors.emptyCell,
          outline: colors.fieldBorder,
          outlineVariant: colors.border,
        );
    final control = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(Radii.control),
    );
    const primarySize = Size(64, Sizes.primaryButton);
    OutlineInputBorder field(Color color, [double width = 1]) =>
        OutlineInputBorder(
          borderRadius: BorderRadius.circular(Radii.control),
          borderSide: BorderSide(color: color, width: width),
        );
    return ThemeData(
      colorScheme: scheme,
      textTheme: text,
      scaffoldBackgroundColor: colors.background,
      extensions: <ThemeExtension<dynamic>>[colors],
      appBarTheme: AppBarThemeData(
        backgroundColor: colors.background,
        foregroundColor: colors.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleTextStyle: text.titleLarge,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: primarySize,
          shape: control,
          textStyle: text.labelLarge,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: colors.ink,
          minimumSize: primarySize,
          shape: control,
          side: BorderSide(color: colors.fieldBorder),
          textStyle: text.labelLarge,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: colors.link,
          minimumSize: const Size(Sizes.touchTarget, Sizes.touchTarget),
          shape: control,
          textStyle: text.labelLarge,
        ),
      ),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: colors.surface,
        border: field(colors.fieldBorder),
        enabledBorder: field(colors.fieldBorder),
        focusedBorder: field(colors.link, 2),
        errorBorder: field(scheme.error),
        focusedErrorBorder: field(scheme.error, 2),
      ),
      cardTheme: CardThemeData(
        color: colors.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Radii.card),
          side: BorderSide(color: colors.border),
        ),
      ),
      listTileTheme: const ListTileThemeData(
        contentPadding: EdgeInsets.symmetric(horizontal: Spacing.page),
      ),
      sliderTheme: const SliderThemeData(padding: EdgeInsets.zero),
      chipTheme: ChipThemeData(
        backgroundColor: colors.surface,
        selectedColor: colors.emptyCell,
        side: BorderSide(color: colors.border),
        shape: const StadiumBorder(),
        labelStyle: text.bodyMedium,
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: colors.surface,
        showDragHandle: true,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(
            top: Radius.circular(Radii.sheet),
          ),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Radii.sheet),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: colors.surface,
        indicatorColor: colors.emptyCell,
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: colors.ink,
        unselectedLabelColor: colors.muted,
        indicatorColor: colors.accent,
        labelStyle: text.labelLarge,
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: colors.accent,
        linearTrackColor: colors.emptyCell,
        linearMinHeight: Spacing.s,
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        insetPadding: const EdgeInsets.fromLTRB(
          Spacing.page,
          Spacing.xs,
          Spacing.page,
          Spacing.s,
        ),
        backgroundColor: colors.ink,
        contentTextStyle: text.bodyMedium?.copyWith(color: colors.background),
      ),
      dividerTheme: DividerThemeData(color: colors.border),
    );
  }
}
