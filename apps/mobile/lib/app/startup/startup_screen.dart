import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

/// Temporary landing screen. It is replaced by the session based redirection
/// once the session feature exists.
class StartupScreen extends StatelessWidget {
  const StartupScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final textTheme = Theme.of(context).textTheme;
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(l10n.appName, style: textTheme.displaySmall),
              const SizedBox(height: 8),
              Text(
                l10n.startupTagline,
                textAlign: TextAlign.center,
                style: textTheme.bodyLarge,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
