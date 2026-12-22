import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/app/router/app_router.dart';
import 'package:irodori/app/router/session_listenable.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

/// Root widget: provides the application wide dependencies, the theme, the
/// localizations and the router.
class App extends StatefulWidget {
  const App({required this.dependencies, super.key});

  final AppDependencies dependencies;

  @override
  State<App> createState() => _AppState();
}

class _AppState extends State<App> {
  // Created once: rebuilding the app must not reset the navigation stack.
  late final SessionBloc _session = SessionBloc(
    widget.dependencies.sessionRepository,
  )..add(const SessionStarted());
  late final SessionListenable _refresh = SessionListenable(_session);
  late final GoRouter _router = createRouter(_session, _refresh);

  @override
  void dispose() {
    _router.dispose();
    _refresh.dispose();
    unawaited(_session.close());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider<SessionBloc>.value(
      value: _session,
      child: MaterialApp.router(
        onGenerateTitle: (BuildContext context) =>
            AppLocalizations.of(context).appName,
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        routerConfig: _router,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
      ),
    );
  }
}
