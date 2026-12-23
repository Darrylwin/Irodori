import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/invite_link.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/room_cubit.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/confirm_dialog.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

/// Members and host actions. The grid joins this screen with the game engine.
class RoomScreen extends StatefulWidget {
  const RoomScreen({required this.roomId, super.key});

  final String roomId;

  @override
  State<RoomScreen> createState() => _RoomScreenState();
}

class _RoomScreenState extends State<RoomScreen> {
  late final RoomCubit _room = RoomCubit(
    context.read<RoomsRepository>(),
    widget.roomId,
  );

  @override
  void initState() {
    super.initState();
    unawaited(_room.load());
  }

  @override
  void dispose() {
    unawaited(_room.close());
    super.dispose();
  }

  Future<void> _share() async {
    final url = await _room.createInvite();
    final token = url == null ? null : inviteTokenFrom(Uri.parse(url));
    if (token != null) {
      await SharePlus.instance.share(
        ShareParams(text: appInviteLink(token).toString()),
      );
    }
  }

  Future<void> _confirmThen(
    String message,
    String label,
    Future<bool> Function() action, {
    int screensToClose = 0,
  }) async {
    final router = GoRouter.of(context);
    final confirmed = await confirmAction(
      context,
      message: message,
      actionLabel: label,
    );
    if (!confirmed || !await action()) {
      return;
    }
    for (var i = 0; i < screensToClose; i++) {
      if (!router.canPop()) {
        router.go(RoutePaths.home);
        return;
      }
      router.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.room),
        leading: context.canPop()
            ? null
            : IconButton(
                tooltip: l10n.tabPlay,
                icon: const Icon(Icons.home),
                onPressed: () => context.go(RoutePaths.home),
              ),
        actions: <Widget>[
          IconButton(
            tooltip: l10n.refresh,
            icon: const Icon(Icons.refresh),
            onPressed: () => unawaited(_room.load()),
          ),
        ],
      ),
      body: LoadConsumer<RoomCubit, RoomView>(
        bloc: _room,
        onRetry: () => unawaited(_room.load()),
        builder: (context, view, {required busy}) => _content(view, busy),
      ),
    );
  }

  Widget _content(RoomView view, bool busy) {
    final l10n = AppLocalizations.of(context);
    final room = view.joined.room;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: <Widget>[
        ListTile(
          title: Text(room.code),
          subtitle: Text(l10n.codeForAccounts),
          trailing: IconButton(
            tooltip: l10n.copy,
            icon: const Icon(Icons.copy),
            onPressed: () =>
                unawaited(Clipboard.setData(ClipboardData(text: room.code))),
          ),
        ),
        const Divider(),
        for (final member in room.members)
          ListTile(
            leading: CircleAvatar(
              child: Text(String.fromCharCode(member.displayName.runes.first)),
            ),
            title: Text(member.displayName),
            subtitle: member.isHost
                ? Text(l10n.host)
                : member.isBot
                ? Text(l10n.bot)
                : null,
            trailing:
                view.isHost &&
                    !member.isBot &&
                    member.id != view.joined.participantId
                ? TextButton(
                    onPressed: busy
                        ? null
                        : () => unawaited(
                            _confirmThen(
                              l10n.removeConfirm(member.displayName),
                              l10n.remove,
                              () => _room.remove(member.id),
                            ),
                          ),
                    child: Text(l10n.remove),
                  )
                : null,
          ),
        if (view.isHost) ...<Widget>[
          const Divider(),
          FilledButton(
            onPressed: busy ? null : () => unawaited(_share()),
            child: Text(l10n.shareInvite),
          ),
          for (final invite in view.invites)
            ListTile(
              title: Text(l10n.inviteLink),
              subtitle: Text(l10n.inviteUses(invite.useCount)),
              trailing: TextButton(
                onPressed: busy
                    ? null
                    : () => unawaited(_room.revoke(invite.id)),
                child: Text(l10n.revoke),
              ),
            ),
          TextButton(
            onPressed: busy
                ? null
                : () => unawaited(
                    _confirmThen(
                      l10n.endRoomConfirm,
                      l10n.endRoom,
                      _room.end,
                      screensToClose: 1,
                    ),
                  ),
            child: Text(l10n.endRoom),
          ),
        ],
        TextButton(
          onPressed: busy
              ? null
              : () => unawaited(
                  _confirmThen(
                    l10n.leaveRoomConfirm,
                    l10n.leaveRoom,
                    _room.leave,
                    screensToClose: 2,
                  ),
                ),
          child: Text(l10n.leaveRoom),
        ),
      ],
    );
  }
}
