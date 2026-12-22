import 'package:irodori/l10n/app_localizations.dart';

final RegExp _displayName = RegExp(r'^[\p{L}\p{N} _-]{1,24}$', unicode: true);

String? validateDisplayName(AppLocalizations l10n, String? value) {
  return _displayName.hasMatch(value?.trim() ?? '')
      ? null
      : l10n.displayNameInvalid;
}
