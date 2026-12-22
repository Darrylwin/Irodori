import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

Future<bool> confirmAction(
  BuildContext context, {
  required String message,
  required String actionLabel,
}) async {
  final l10n = AppLocalizations.of(context);
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      content: Text(message),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(dialog).pop(false),
          child: Text(l10n.cancel),
        ),
        TextButton(
          onPressed: () => Navigator.of(dialog).pop(true),
          child: Text(actionLabel),
        ),
      ],
    ),
  );
  return confirmed ?? false;
}
