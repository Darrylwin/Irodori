import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/irodori_logo.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

const int _codeLength = 6;

/// Crockford base32: no I, L, O or U.
final RegExp _codeCharacters = RegExp('[0-9A-HJKMNP-TV-Z]');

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
    final code = _code.text;
    if (code.length != _codeLength) {
      return;
    }
    final rooms = context.read<RoomsRepository>();
    await _join.update(() async => (await rooms.joinByCode(code)).room.id);
  }

  Future<void> _openRoom(String roomId) async {
    await context.push<void>(RoutePaths.room(roomId));
    if (!mounted) {
      return;
    }
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(RoutePaths.home);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    return BlocConsumer<ActionCubit, LoadState<String?>>(
      bloc: _join,
      listener: (context, state) {
        final roomId = state.data;
        if (!state.busy && state.failure == null && roomId != null) {
          unawaited(_openRoom(roomId));
        }
      },
      builder: (context, state) {
        final failure = state.failure;
        return Scaffold(
          appBar: AppBar(
            title: Text(l10n.joinWithCode),
            // Reached straight from the registration, there is no way back.
            leading: Navigator.of(context).canPop()
                ? null
                : IconButton(
                    tooltip: l10n.close,
                    icon: const Icon(Icons.close),
                    onPressed: () => context.go(RoutePaths.home),
                  ),
          ),
          body: SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(Spacing.l),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      const Center(child: IrodoriLogo(size: 72)),
                      const SizedBox(height: Spacing.m),
                      Text(
                        l10n.joinRoomTitle,
                        textAlign: TextAlign.center,
                        style: text.headlineMedium,
                      ),
                      const SizedBox(height: Spacing.s),
                      Text(l10n.askHostForCode, textAlign: TextAlign.center),
                      const SizedBox(height: Spacing.l),
                      TextField(
                        controller: _code,
                        textAlign: TextAlign.center,
                        style: text.headlineMedium,
                        autocorrect: false,
                        textCapitalization: TextCapitalization.characters,
                        inputFormatters: <TextInputFormatter>[
                          TextInputFormatter.withFunction(
                            (_, value) =>
                                value.copyWith(text: value.text.toUpperCase()),
                          ),
                          FilteringTextInputFormatter.allow(_codeCharacters),
                          LengthLimitingTextInputFormatter(_codeLength),
                        ],
                        decoration: InputDecoration(labelText: l10n.roomCode),
                        onSubmitted: (_) => unawaited(_submit()),
                      ),
                      if (failure != null) ...<Widget>[
                        const SizedBox(height: Spacing.s),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            failureMessage(l10n, failure),
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.error,
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: Spacing.l),
                      ValueListenableBuilder<TextEditingValue>(
                        valueListenable: _code,
                        builder: (context, value, _) => FilledButton(
                          onPressed:
                              state.busy || value.text.length != _codeLength
                              ? null
                              : () => unawaited(_submit()),
                          child: state.busy
                              ? SizedBox.square(
                                  dimension: 20,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    semanticsLabel: l10n.join,
                                  ),
                                )
                              : Text(l10n.join),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
