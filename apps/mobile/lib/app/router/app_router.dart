import 'package:go_router/go_router.dart';
import 'package:irodori/app/startup/startup_screen.dart';
import 'package:irodori/core/routing/route_paths.dart';

/// Builds the router. Redirections and deep links are added by the features.
GoRouter createRouter() {
  return GoRouter(
    initialLocation: RoutePaths.startup,
    routes: <RouteBase>[
      GoRoute(
        path: RoutePaths.startup,
        builder: (context, state) => const StartupScreen(),
      ),
    ],
  );
}
