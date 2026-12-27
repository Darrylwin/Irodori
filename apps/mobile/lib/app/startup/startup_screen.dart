import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:material_ui/material_ui.dart';

/// Shown while the session is restored, with a retry when the server cannot be
/// reached.
class StartupScreen extends StatelessWidget {
  const StartupScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final state = context.watch<SessionBloc>().state;
    final failure = state.status == SessionStatus.restoreFailed
        ? state.failure
        : null;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(Spacing.page),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                const IrodoriLogo(),
                const SizedBox(height: Spacing.m),
                // The logo already announces the name.
                ExcludeSemantics(
                  child: Text(
                    l10n.appName,
                    style: Theme.of(context).textTheme.displaySmall,
                  ),
                ),
                const SizedBox(height: Spacing.l),
                if (failure == null)
                  const CircularProgressIndicator()
                else ...<Widget>[
                  Text(
                    failureMessage(l10n, failure),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: Spacing.l),
                  FilledButton(
                    onPressed: () =>
                        context.read<SessionBloc>().add(const SessionStarted()),
                    child: Text(l10n.retry),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
