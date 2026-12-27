import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/app/router/app_router.dart';
import 'package:irodori/app/router/pending_invite.dart';
import 'package:irodori/app/router/session_listenable.dart';
import 'package:irodori/app/settings/locale_cubit.dart';
import 'package:irodori/app/theme/app_theme.dart';
import 'package:irodori/core/device/wake_lock.dart';
import 'package:irodori/core/routing/invite_link.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/game/application/game_session_factory.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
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
  late final LocaleCubit _locale = LocaleCubit(widget.dependencies.localeStore);
  late final SessionListenable _sessionChanges = SessionListenable(_session);
  final PendingInvite _invite = PendingInvite();
  late final GoRouter _router = createRouter(
    _session,
    Listenable.merge(<Listenable>[_sessionChanges, _invite]),
    _invite,
  );
  late final StreamSubscription<Uri> _links;

  @override
  void initState() {
    super.initState();
    unawaited(_locale.load());
    _links = widget.dependencies.links.listen((uri) {
      final token = inviteTokenFrom(uri);
      if (token != null) {
        _invite.open(token);
      }
    });
  }

  @override
  void dispose() {
    unawaited(_links.cancel());
    _router.dispose();
    _sessionChanges.dispose();
    _invite.dispose();
    unawaited(_session.close());
    unawaited(_locale.close());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiRepositoryProvider(
      providers: [
        RepositoryProvider<CatalogRepository>.value(
          value: widget.dependencies.catalogRepository,
        ),
        RepositoryProvider<RoomsRepository>.value(
          value: widget.dependencies.roomsRepository,
        ),
        RepositoryProvider<GameSessionFactory>.value(
          value: widget.dependencies.gameSessionFactory,
        ),
        RepositoryProvider<WakeLock>.value(value: widget.dependencies.wakeLock),
      ],
      child: MultiBlocProvider(
        providers: [
          BlocProvider<SessionBloc>.value(value: _session),
          BlocProvider<LocaleCubit>.value(value: _locale),
        ],
        child: BlocBuilder<LocaleCubit, Locale?>(
          bloc: _locale,
          builder: (context, locale) => MaterialApp.router(
            debugShowCheckedModeBanner: false,
            locale: locale,
            onGenerateTitle: (BuildContext context) =>
                AppLocalizations.of(context).appName,
            theme: AppTheme.light(),
            darkTheme: AppTheme.dark(),
            routerConfig: _router,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
          ),
        ),
      ),
    );
  }
}
