import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

// ASSUMPTION: screen not designed yet.
class JoinScreen extends StatefulWidget {
  const JoinScreen({super.key});

  @override
  State<JoinScreen> createState() => _JoinScreenState();
}

class _JoinScreenState extends State<JoinScreen> {
  final TextEditingController _code = TextEditingController();
  final ActionCubit _join = ActionCubit();

  @override
  void dispose() {
    _code.dispose();
    unawaited(_join.close());
    super.dispose();
  }

  Future<void> _submit() async {
    final code = _code.text.trim();
    if (code.length != 6) {
      return;
    }
    final rooms = context.read<RoomsRepository>();
    await _join.update(() async => (await rooms.joinByCode(code)).room.id);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return BlocConsumer<ActionCubit, LoadState<String?>>(
      bloc: _join,
      listener: (context, state) {
        final failure = state.failure;
        final roomId = state.data;
        if (failure != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(failureMessage(l10n, failure))),
          );
        } else if (roomId != null) {
          unawaited(context.push<void>(RoutePaths.room(roomId)));
        }
      },
      builder: (context, state) => Scaffold(
        appBar: AppBar(title: Text(l10n.joinWithCode)),
        body: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              TextField(
                controller: _code,
                maxLength: 6,
                textCapitalization: TextCapitalization.characters,
                decoration: InputDecoration(labelText: l10n.roomCode),
                onSubmitted: (_) => unawaited(_submit()),
              ),
              FilledButton(
                onPressed: state.busy ? null : () => unawaited(_submit()),
                child: Text(l10n.join),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
