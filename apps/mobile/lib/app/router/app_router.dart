import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/app/device/keep_screen_on.dart';
import 'package:irodori/app/home/home_screen.dart';
import 'package:irodori/app/invite/invite_route.dart';
import 'package:irodori/app/router/pending_invite.dart';
import 'package:irodori/app/router/sheet_page.dart';
import 'package:irodori/app/startup/startup_screen.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/catalog/presentation/puzzles_screen.dart';
import 'package:irodori/features/game/presentation/game_screen.dart';
import 'package:irodori/features/results/presentation/result_screen.dart';
import 'package:irodori/features/results/presentation/timelapse_screen.dart';
import 'package:irodori/features/rooms/presentation/join_screen.dart';
import 'package:irodori/features/rooms/presentation/room_panel.dart';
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

GoRouter createRouter(
  SessionBloc session,
  Listenable refresh,
  PendingInvite invite,
) {
  return GoRouter(
    initialLocation: RoutePaths.startup,
    refreshListenable: refresh,
    redirect: (context, state) {
      final location = state.matchedLocation;
      final status = session.state.status;
      if (status == SessionStatus.unknown ||
          status == SessionStatus.restoreFailed) {
        return location == RoutePaths.startup ? null : RoutePaths.startup;
      }
      final token = invite.take();
      if (token != null) {
        return RoutePaths.invite(token);
      }
      if (location.startsWith(RoutePaths.invitePrefix)) {
        return null;
      }
      if (status == SessionStatus.signedOut) {
        return _signedOutPaths.contains(location) ? null : RoutePaths.welcome;
      }
      return _entryPaths.contains(location) ? RoutePaths.home : null;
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
        builder: (context, state) => RegisterScreen(
          destination: state.uri.queryParameters['next'] == 'join'
              ? RoutePaths.join
              : RoutePaths.home,
        ),
      ),
      GoRoute(
        path: RoutePaths.puzzles,
        builder: (context, state) => const PuzzlesScreen(),
      ),
      GoRoute(
        path: RoutePaths.join,
        builder: (context, state) => const JoinScreen(),
      ),
      GoRoute(
        path: RoutePaths.roomPattern,
        builder: (context, state) {
          final id = state.pathParameters['id'] ?? '';
          return KeepScreenOn(
            key: ValueKey<String>(id),
            child: GameScreen(roomId: id),
          );
        },
      ),
      GoRoute(
        path: RoutePaths.roomPanelPattern,
        pageBuilder: (context, state) => SheetPage<void>(
          key: state.pageKey,
          child: RoomPanel(roomId: state.pathParameters['id'] ?? ''),
        ),
      ),
      GoRoute(
        path: RoutePaths.resultPattern,
        builder: (context, state) =>
            ResultScreen(roomId: state.pathParameters['id'] ?? ''),
      ),
      GoRoute(
        path: RoutePaths.timelapsePattern,
        builder: (context, state) =>
            TimelapseScreen(roomId: state.pathParameters['id'] ?? ''),
      ),
      GoRoute(
        path: RoutePaths.invitePattern,
        builder: (context, state) =>
            InviteRoute(token: state.pathParameters['token'] ?? ''),
      ),
    ],
  );
}
