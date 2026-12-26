import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/state_message.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/display_name.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

/// The session belongs to another feature: the app layer provides it through
/// [needsName] and [onJoined].
class InviteScreen extends StatefulWidget {
  const InviteScreen({
    required this.token,
    required this.needsName,
    required this.onJoined,
    required this.onClose,
    super.key,
  });

  final String token;
  final bool needsName;
  final Future<void> Function(String roomId) onJoined;
  final VoidCallback onClose;

  @override
  State<InviteScreen> createState() => _InviteScreenState();
}

class _InviteScreenState extends State<InviteScreen> {
  late final LoadCubit<InvitePreview> _preview = LoadCubit<InvitePreview>(
    () => context.read<RoomsRepository>().previewInvite(widget.token),
  );
  final ActionCubit _accept = ActionCubit();
  final GlobalKey<FormState> _form = GlobalKey<FormState>();
  final TextEditingController _name = TextEditingController();

  @override
  void initState() {
    super.initState();
    unawaited(_preview.load());
  }

  @override
  void dispose() {
    _name.dispose();
    unawaited(_preview.close());
    unawaited(_accept.close());
    super.dispose();
  }

  Future<void> _join() async {
    if (!(_form.currentState?.validate() ?? false)) {
      return;
    }
    final rooms = context.read<RoomsRepository>();
    final name = widget.needsName ? _name.text.trim() : null;
    await _accept.update(
      () async =>
          (await rooms.acceptInvite(widget.token, displayName: name)).room.id,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return BlocConsumer<ActionCubit, LoadState<String?>>(
      bloc: _accept,
      listener: (context, state) {
        final failure = state.failure;
        final roomId = state.data;
        if (failure != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(failureMessage(l10n, failure))),
          );
        } else if (!state.busy && roomId != null) {
          unawaited(widget.onJoined(roomId));
        }
      },
      builder: (context, accept) => Scaffold(
        appBar: AppBar(
          title: Text(l10n.inviteTitle),
          leading: IconButton(
            tooltip: l10n.close,
            icon: const Icon(Icons.close),
            onPressed: widget.onClose,
          ),
        ),
        body: SafeArea(child: _body(joining: accept.busy)),
      ),
    );
  }

  Widget _body({required bool joining}) {
    final l10n = AppLocalizations.of(context);
    return BlocBuilder<LoadCubit<InvitePreview>, LoadState<InvitePreview>>(
      bloc: _preview,
      builder: (context, state) {
        final failure = state.failure;
        // Retrying a dead link would not help.
        if (failure != null && failure.code == ErrorCode.inviteInvalid) {
          return StateMessage(
            icon: Icons.link_off,
            message: failureMessage(l10n, failure),
            actionLabel: l10n.backHome,
            onAction: widget.onClose,
          );
        }
        return LoadConsumer<LoadCubit<InvitePreview>, InvitePreview>(
          bloc: _preview,
          onRetry: () => unawaited(_preview.load()),
          builder: (context, preview, {required busy}) =>
              _content(preview, joining: joining),
        );
      },
    );
  }

  Widget _content(InvitePreview preview, {required bool joining}) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    if (preview.status != RoomStatus.active) {
      return StateMessage(
        icon: Icons.flag_outlined,
        message: l10n.errorRoomClosed,
        actionLabel: l10n.backHome,
        onAction: widget.onClose,
      );
    }
    return Form(
      key: _form,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(Spacing.l),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            const Center(child: IrodoriLogo(size: 72)),
            const SizedBox(height: Spacing.m),
            Text(
              preview.puzzleTitle,
              textAlign: TextAlign.center,
              style: text.headlineMedium,
            ),
            const SizedBox(height: Spacing.s),
            Text(
              '${l10n.seats(preview.memberCount, preview.maxPlayers)} · '
              '${l10n.ongoingGame}',
              textAlign: TextAlign.center,
            ),
            // The button stays: a member coming back is admitted anyway.
            if (preview.memberCount >= preview.maxPlayers) ...<Widget>[
              const SizedBox(height: Spacing.s),
              Text(l10n.errorRoomFull, textAlign: TextAlign.center),
            ],
            const SizedBox(height: Spacing.l),
            if (widget.needsName) ...<Widget>[
              TextFormField(
                controller: _name,
                maxLength: 24,
                decoration: InputDecoration(
                  labelText: l10n.nameInRoomLabel,
                  errorMaxLines: 3,
                ),
                validator: (value) => validateDisplayName(l10n, value),
                onFieldSubmitted: (_) => unawaited(_join()),
              ),
              const SizedBox(height: Spacing.s),
            ],
            FilledButton(
              onPressed: joining ? null : () => unawaited(_join()),
              child: joining
                  ? SizedBox.square(
                      dimension: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        semanticsLabel: l10n.joinRoom,
                      ),
                    )
                  : Text(l10n.joinRoom, textAlign: TextAlign.center),
            ),
            if (widget.needsName) ...<Widget>[
              const SizedBox(height: Spacing.s),
              Text(
                l10n.noAccountNeeded,
                textAlign: TextAlign.center,
                style: text.bodySmall,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
