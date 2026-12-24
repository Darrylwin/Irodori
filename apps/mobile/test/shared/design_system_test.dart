import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/shared/design/state_message.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

double _contrast(Color a, Color b) {
  final first = a.computeLuminance();
  final second = b.computeLuminance();
  return (max(first, second) + 0.05) / (min(first, second) + 0.05);
}

void main() {
  test('keeps texts and field borders readable in both themes', () {
    for (final colors in <IrodoriColors>[
      IrodoriColors.light,
      IrodoriColors.dark,
    ]) {
      for (final surface in <Color>[colors.background, colors.surface]) {
        for (final text in <Color>[colors.ink, colors.muted, colors.link]) {
          expect(_contrast(text, surface), greaterThanOrEqualTo(4.5));
        }
        expect(_contrast(colors.fieldBorder, surface), greaterThanOrEqualTo(3));
      }
      expect(
        _contrast(colors.onAccent, colors.accent),
        greaterThanOrEqualTo(4.5),
      );
    }
  });

  testWidgets('sizes the primary button', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: Center(
          child: FilledButton(onPressed: () {}, child: const Text('Go')),
        ),
      ),
    );

    expect(
      tester.getSize(find.byType(FilledButton)).height,
      Sizes.primaryButton,
    );
  });

  testWidgets('fits a small screen with large text', (tester) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: MediaQuery(
          data: const MediaQueryData(textScaler: TextScaler.linear(2)),
          child: Scaffold(
            body: StateMessage(
              icon: Icons.cloud_off,
              message: 'Connexion au serveur impossible. ' * 6,
              actionLabel: 'Réessayer',
              onAction: () {},
            ),
          ),
        ),
      ),
    );

    expect(tester.takeException(), isNull);
  });
}
