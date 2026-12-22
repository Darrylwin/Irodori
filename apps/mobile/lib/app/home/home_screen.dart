import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/domain/user.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

/// Temporary home: the rooms replace its content.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  Future<void> _signOut(BuildContext context, {required bool guest}) async {
    final session = context.read<SessionBloc>();
    if (guest) {
      final l10n = AppLocalizations.of(context);
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialog) => AlertDialog(
          content: Text(l10n.guestSignOutWarning),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(false),
              child: Text(l10n.cancel),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialog).pop(true),
              child: Text(l10n.signOut),
            ),
          ],
        ),
      );
      if (confirmed != true) {
        return;
      }
    }
    session.add(const LogoutRequested());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final user = context.select((SessionBloc bloc) => bloc.state.user);
    final guest = user?.kind == UserKind.guest;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                l10n.greeting(user?.displayName ?? ''),
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              const SizedBox(height: 24),
              if (guest)
                FilledButton(
                  onPressed: () {
                    unawaited(context.push<void>(RoutePaths.register));
                  },
                  child: Text(l10n.createAccount),
                ),
              TextButton(
                onPressed: () {
                  unawaited(_signOut(context, guest: guest));
                },
                child: Text(l10n.signOut),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
