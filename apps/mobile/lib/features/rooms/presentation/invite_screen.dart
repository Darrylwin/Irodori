import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/display_name.dart';
import 'package:irodori/shared/failure_message.dart';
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
        body: LoadConsumer<LoadCubit<InvitePreview>, InvitePreview>(
          bloc: _preview,
          onRetry: () => unawaited(_preview.load()),
          builder: (context, preview, {required busy}) =>
              _content(preview, joining: accept.busy),
        ),
      ),
    );
  }

  Widget _content(InvitePreview preview, {required bool joining}) {
    final l10n = AppLocalizations.of(context);
    final open = preview.status == RoomStatus.active;
    return Form(
      key: _form,
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: <Widget>[
          Text(
            preview.puzzleTitle,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          const SizedBox(height: 8),
          Text(
            l10n.seats(preview.memberCount, preview.maxPlayers),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 24),
          if (!open)
            Text(l10n.errorRoomClosed, textAlign: TextAlign.center)
          else ...<Widget>[
            if (widget.needsName) ...<Widget>[
              TextFormField(
                controller: _name,
                maxLength: 24,
                decoration: InputDecoration(labelText: l10n.nameInRoomLabel),
                validator: (value) => validateDisplayName(l10n, value),
              ),
              const SizedBox(height: 8),
            ],
            FilledButton(
              onPressed: joining ? null : () => unawaited(_join()),
              child: Text(l10n.joinRoom),
            ),
            if (widget.needsName) ...<Widget>[
              const SizedBox(height: 8),
              Text(l10n.noAccountNeeded, textAlign: TextAlign.center),
            ],
          ],
        ],
      ),
    );
  }
}
