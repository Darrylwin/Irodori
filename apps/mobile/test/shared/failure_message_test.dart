import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/failure_message.dart';

void main() {
  test('has a text for every code in both languages', () {
    for (final locale in AppLocalizations.supportedLocales) {
      final l10n = lookupAppLocalizations(Locale(locale.languageCode));
      for (final code in ErrorCode.values) {
        expect(
          failureMessage(l10n, AppFailure(code)),
          isNotEmpty,
          reason: '${locale.languageCode} ${code.wire}',
        );
      }
    }
  });
}
