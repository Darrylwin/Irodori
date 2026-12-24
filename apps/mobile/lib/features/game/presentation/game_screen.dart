import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/application/game_session_factory.dart';
import 'package:irodori/features/game/domain/game_room.dart';
import 'package:irodori/features/game/presentation/game_bloc.dart';
import 'package:irodori/features/game/presentation/grid_canvas.dart';
import 'package:irodori/features/game/presentation/palette_bar.dart';
import 'package:irodori/features/game/presentation/player_colors.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:material_ui/material_ui.dart';

class GameScreen extends StatefulWidget {
  const GameScreen({required this.roomId, super.key});

  final String roomId;

  @override
  State<GameScreen> createState() => _GameScreenState();
}

class _GameScreenState extends State<GameScreen> {
  late final GameBloc _game = GameBloc(
    roomId: widget.roomId,
    rooms: context.read<RoomsRepository>(),
    catalog: context.read<CatalogRepository>(),
    sessions: context.read<GameSessionFactory>(),
  );

  @override
  void initState() {
    super.initState();
    _game.add(const GameStarted());
  }

  @override
  void dispose() {
    unawaited(_game.close());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return BlocConsumer<GameBloc, GameViewState>(
      bloc: _game,
      listenWhen: (previous, current) => previous.refusals != current.refusals,
      listener: (context, state) {
        final refusal = state.refusal;
        if (refusal != null) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(failureMessage(l10n, refusal))),
          );
        }
      },
      builder: (context, state) => Scaffold(
        appBar: AppBar(
          title: Text(state.puzzle?.title ?? l10n.room),
          leading: IconButton(
            tooltip: l10n.close,
            icon: const Icon(Icons.close),
            onPressed: _exit,
          ),
          actions: <Widget>[
            IconButton(
              tooltip: l10n.players,
              icon: const Icon(Icons.group),
              onPressed: () {
                unawaited(
                  context.push<void>(RoutePaths.roomPanel(widget.roomId)),
                );
              },
            ),
          ],
        ),
        body: SafeArea(child: _body(state)),
      ),
    );
  }

  void _exit() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(RoutePaths.home);
    }
  }

  Widget _body(GameViewState state) {
    final l10n = AppLocalizations.of(context);
    final ending = switch (state.link) {
      LinkStatus.closed => l10n.errorRoomClosed,
      LinkStatus.replaced => l10n.linkReplaced,
      LinkStatus.throttled => l10n.errorRateLimited,
      LinkStatus.outdated => l10n.errorUnsupportedVersion,
      LinkStatus.failed => l10n.errorGeneric,
      LinkStatus.removed => l10n.errorNotAMember,
      LinkStatus.signedOut => l10n.errorSessionExpired,
      LinkStatus.connecting ||
      LinkStatus.synced ||
      LinkStatus.reconnecting => null,
    };
    final failure = state.loadFailure;
    if (ending != null) {
      return _message(ending, l10n.backHome, _exit);
    }
    if (failure != null) {
      return _message(
        failureMessage(l10n, failure),
        l10n.retry,
        () => _game.add(const GameStarted()),
      );
    }
    final puzzle = state.puzzle;
    if (puzzle == null) {
      return const Center(child: CircularProgressIndicator());
    }
    return _board(puzzle, state);
  }

  Widget _message(String text, String action, VoidCallback onPressed) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(text, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(onPressed: onPressed, child: Text(action)),
        ],
      ),
    );
  }

  Widget _board(Puzzle puzzle, GameViewState state) {
    final l10n = AppLocalizations.of(context);
    final progress = puzzle.paintableCells == 0
        ? 0.0
        : state.correct / puzzle.paintableCells;
    final synced = state.link == LinkStatus.synced;
    return Column(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Column(
            children: <Widget>[
              Text(l10n.progress((progress * 100).floor())),
              LinearProgressIndicator(value: progress),
              Wrap(
                spacing: 8,
                children: <Widget>[
                  for (final member in state.members)
                    Opacity(
                      opacity: state.present.contains(member.id) || member.isBot
                          ? 1
                          : 0.4,
                      child: Chip(
                        avatar: member.isBot
                            ? const Icon(Icons.smart_toy_outlined)
                            : CircleAvatar(
                                backgroundColor: playerColor(member.colorSlot),
                              ),
                        label: Text(member.displayName),
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: GridCanvas(
            puzzle: puzzle,
            controller: _game.grid,
            cursorColors: <String, Color>{
              for (final member in state.members)
                member.id: playerColor(member.colorSlot),
            },
            onStrokeStart: _game.beginStroke,
            onCell: _game.paintCell,
            onStrokeEnd: _game.endStroke,
          ),
        ),
        PaletteBar(
          palette: puzzle.palette,
          selected: state.selectedColor,
          onSelected: (color) => _game.add(ColorSelected(color)),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(
            children: <Widget>[
              TextButton.icon(
                onPressed: synced ? () => _game.add(const UndoPressed()) : null,
                icon: const Icon(Icons.undo),
                label: Text(l10n.undo),
              ),
              const Spacer(),
              Icon(synced ? Icons.cloud_done : Icons.cloud_off, size: 18),
              const SizedBox(width: 6),
              Text(switch (state.link) {
                LinkStatus.synced => l10n.linkConnected,
                LinkStatus.reconnecting => l10n.linkReconnecting,
                _ => l10n.linkConnecting,
              }),
            ],
          ),
        ),
      ],
    );
  }
}
