import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/invite_link.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/features/rooms/presentation/room_cubit.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/confirm_dialog.dart';
import 'package:irodori/shared/design/page_layout.dart';
import 'package:irodori/shared/design/player_marker.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

/// Content of the sheet opened over a game: players, invites and host actions.
class RoomPanel extends StatefulWidget {
  const RoomPanel({required this.roomId, super.key});

  final String roomId;

  @override
  State<RoomPanel> createState() => _RoomPanelState();
}

class _RoomPanelState extends State<RoomPanel> {
  late final RoomCubit _room = RoomCubit(
    context.read<RoomsRepository>(),
    widget.roomId,
  );
  bool _copied = false;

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

  Future<void> _copy(String code) async {
    await Clipboard.setData(ClipboardData(text: code));
    if (mounted) {
      setState(() => _copied = true);
    }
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

  Future<void> _remove(Participant member) async {
    final l10n = AppLocalizations.of(context);
    final confirmed = await confirmAction(
      context,
      message: l10n.removeConfirm(member.displayName),
      actionLabel: l10n.remove,
    );
    if (confirmed) {
      await _room.remove(member.id);
    }
  }

  Future<void> _end() async {
    final l10n = AppLocalizations.of(context);
    final router = GoRouter.of(context);
    final confirmed = await confirmAction(
      context,
      message: l10n.endRoomConfirm,
      actionLabel: l10n.endRoom,
    );
    if (confirmed && await _room.end()) {
      router.go(RoutePaths.result(widget.roomId));
    }
  }

  Future<void> _leave() async {
    final l10n = AppLocalizations.of(context);
    final router = GoRouter.of(context);
    final confirmed = await confirmAction(
      context,
      message: l10n.leaveRoomConfirm,
      actionLabel: l10n.leaveRoom,
    );
    if (!confirmed || !await _room.leave()) {
      return;
    }
    // Closes the sheet, then the game under it.
    for (var i = 0; i < 2; i++) {
      if (!router.canPop()) {
        router.go(RoutePaths.home);
        return;
      }
      router.pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return FractionallySizedBox(
      heightFactor: 0.85,
      // Its own messenger: the one of the game is hidden under the sheet.
      child: ScaffoldMessenger(
        child: Scaffold(
          backgroundColor: Colors.transparent,
          body: LoadConsumer<RoomCubit, RoomView>(
            bloc: _room,
            onRetry: () => unawaited(_room.load()),
            builder: (context, view, {required busy}) =>
                _content(view, busy: busy),
          ),
        ),
      ),
    );
  }

  Widget _content(RoomView view, {required bool busy}) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final room = view.joined.room;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        SheetHeader(
          title: view.isHost ? l10n.manageRoom : l10n.players,
          actions: <Widget>[
            IconButton(
              tooltip: l10n.refresh,
              icon: const Icon(Icons.refresh),
              onPressed: busy ? null : () => unawaited(_room.load()),
            ),
            IconButton(
              tooltip: l10n.close,
              icon: const Icon(Icons.close),
              onPressed: () => context.pop(),
            ),
          ],
        ),
        Expanded(
          child: EndActionsView(
            padding: sheetPadding(context),
            action: OutlinedButton(
              onPressed: busy ? null : () => unawaited(_leave()),
              child: Text(l10n.leaveRoom, textAlign: TextAlign.center),
            ),
            destructive: view.isHost
                ? TextButton(
                    style: destructiveStyle(context),
                    onPressed: busy ? null : () => unawaited(_end()),
                    child: Text(l10n.endRoom, textAlign: TextAlign.center),
                  )
                : null,
            children: <Widget>[
              GroupCard(
                children: <Widget>[
                  ListTile(
                    // The code stays on one line, even with large text.
                    title: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(room.code, style: text.headlineMedium),
                    ),
                    subtitle: Text(l10n.codeForAccounts),
                    trailing: IconButton(
                      tooltip: l10n.copy,
                      icon: Icon(_copied ? Icons.check : Icons.copy),
                      onPressed: () => unawaited(_copy(room.code)),
                    ),
                  ),
                  if (view.isHost)
                    for (final invite in view.invites)
                      _invite(invite, busy: busy),
                ],
              ),
              if (view.isHost) ...<Widget>[
                const SizedBox(height: Spacing.s),
                FilledButton(
                  onPressed: busy ? null : () => unawaited(_share()),
                  child: Text(l10n.shareInvite, textAlign: TextAlign.center),
                ),
              ],
              const SizedBox(height: Spacing.l),
              if (view.isHost) SectionTitle(l10n.players),
              GroupCard(
                children: <Widget>[
                  for (final member in room.members)
                    _member(view, member, busy: busy),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _invite(Invite invite, {required bool busy}) {
    final l10n = AppLocalizations.of(context);
    final hours = invite.expiresAt.difference(DateTime.now()).inHours;
    return ListTile(
      title: Text(l10n.inviteLink),
      subtitle: Text(
        '${l10n.inviteExpires(hours)} · ${l10n.inviteUses(invite.useCount)}',
      ),
      trailing: TextButton(
        onPressed: busy ? null : () => unawaited(_room.revoke(invite.id)),
        child: Text(l10n.revoke),
      ),
    );
  }

  Widget _member(RoomView view, Participant member, {required bool busy}) {
    final l10n = AppLocalizations.of(context);
    final removable =
        view.isHost && !member.isBot && member.id != view.joined.participantId;
    return ListTile(
      leading: PlayerMarker(colorSlot: member.colorSlot, isBot: member.isBot),
      title: Text(member.displayName),
      subtitle: member.isHost
          ? Text(l10n.host)
          : member.isBot
          ? Text(l10n.bot)
          : null,
      trailing: removable
          ? TextButton(
              onPressed: busy ? null : () => unawaited(_remove(member)),
              child: Text(l10n.remove),
            )
          : null,
    );
  }
}
