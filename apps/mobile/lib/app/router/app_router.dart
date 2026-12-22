import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/app/home/home_screen.dart';
import 'package:irodori/app/startup/startup_screen.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/session/presentation/login_screen.dart';
import 'package:irodori/features/session/presentation/register_screen.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/features/session/presentation/welcome_screen.dart';

const Set<String> _signedOutPaths = <String>{
  RoutePaths.welcome,
  RoutePaths.login,
  RoutePaths.register,
};

const Set<String> _entryPaths = <String>{
  RoutePaths.startup,
  RoutePaths.welcome,
  RoutePaths.login,
};

GoRouter createRouter(SessionBloc session, Listenable refresh) {
  return GoRouter(
    initialLocation: RoutePaths.startup,
    refreshListenable: refresh,
    redirect: (context, state) {
      final location = state.matchedLocation;
      return switch (session.state.status) {
        SessionStatus.unknown || SessionStatus.restoreFailed =>
          location == RoutePaths.startup ? null : RoutePaths.startup,
        SessionStatus.signedOut =>
          _signedOutPaths.contains(location) ? null : RoutePaths.welcome,
        SessionStatus.signedIn =>
          _entryPaths.contains(location) ? RoutePaths.home : null,
      };
    },
    routes: <RouteBase>[
      GoRoute(
        path: RoutePaths.startup,
        builder: (context, state) => const StartupScreen(),
      ),
      GoRoute(
        path: RoutePaths.welcome,
        builder: (context, state) => const WelcomeScreen(),
      ),
      GoRoute(
        path: RoutePaths.home,
        builder: (context, state) => const HomeScreen(),
      ),
      GoRoute(
        path: RoutePaths.login,
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: RoutePaths.register,
        builder: (context, state) => const RegisterScreen(),
      ),
    ],
  );
}
