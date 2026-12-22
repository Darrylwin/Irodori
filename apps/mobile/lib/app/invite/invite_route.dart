import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/rooms/presentation/invite_screen.dart';
import 'package:irodori/features/session/presentation/session_bloc.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:material_ui/material_ui.dart';

/// Connects the invite screen to the session.
class InviteRoute extends StatelessWidget {
  const InviteRoute({required this.token, super.key});

  final String token;

  Future<void> _enterRoom(BuildContext context, String roomId) async {
    final session = context.read<SessionBloc>();
    final router = GoRouter.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final l10n = AppLocalizations.of(context);
    if (session.state.status != SessionStatus.signedIn) {
      // The router only allows rooms once the new session is known.
      final settled = session.stream.firstWhere(
        (state) =>
            state.status == SessionStatus.signedIn || state.failure != null,
      );
      session.add(const SessionOpened());
      final failure = (await settled).failure;
      if (failure != null) {
        messenger.showSnackBar(
          SnackBar(content: Text(failureMessage(l10n, failure))),
        );
        return;
      }
    }
    router.go(RoutePaths.room(roomId));
  }

  @override
  Widget build(BuildContext context) {
    final needsName = context.select(
      (SessionBloc bloc) => bloc.state.user == null,
    );
    return InviteScreen(
      key: ValueKey<String>(token),
      token: token,
      needsName: needsName,
      onJoined: (roomId) => _enterRoom(context, roomId),
      onClose: () => context.go(RoutePaths.home),
    );
  }
}
