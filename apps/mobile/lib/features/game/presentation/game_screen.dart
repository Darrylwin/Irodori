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
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/game_colors.dart';
import 'package:irodori/shared/design/state_message.dart';
import 'package:irodori/shared/design/tokens.dart';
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

  /// Messages of the board stay over the grid, never over the controls.
  final GlobalKey<ScaffoldMessengerState> _boardMessenger =
      GlobalKey<ScaffoldMessengerState>();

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
      listenWhen: (previous, current) =>
          previous.refusals != current.refusals ||
          previous.link != current.link,
      listener: (context, state) {
        // Under another screen, the closed message offers the result instead.
        if (state.link == LinkStatus.closed) {
          if (ModalRoute.of(context)?.isCurrent ?? false) {
            _showResult();
          }
          return;
        }
        final refusal = state.refusal;
        if (refusal != null) {
          _boardMessenger.currentState?.showSnackBar(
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

  void _showResult() => context.go(RoutePaths.result(widget.roomId));

  Widget _body(GameViewState state) {
    final l10n = AppLocalizations.of(context);
    if (state.link == LinkStatus.closed) {
      return StateMessage(
        icon: Icons.flag_outlined,
        message: l10n.errorRoomClosed,
        actionLabel: l10n.showResult,
        onAction: _showResult,
      );
    }
    final ending = switch (state.link) {
      LinkStatus.replaced => (Icons.devices, l10n.linkReplaced),
      LinkStatus.throttled => (Icons.speed, l10n.errorRateLimited),
      LinkStatus.outdated => (
        Icons.system_update,
        l10n.errorUnsupportedVersion,
      ),
      LinkStatus.failed => (Icons.error_outline, l10n.errorGeneric),
      LinkStatus.removed => (Icons.block, l10n.errorNotAMember),
      LinkStatus.signedOut => (Icons.lock_outline, l10n.errorSessionExpired),
      LinkStatus.closed ||
      LinkStatus.connecting ||
      LinkStatus.synced ||
      LinkStatus.reconnecting => null,
    };
    if (ending != null) {
      final (icon, message) = ending;
      return StateMessage(
        icon: icon,
        message: message,
        actionLabel: l10n.backHome,
        onAction: _exit,
      );
    }
    final failure = state.loadFailure;
    if (failure != null) {
      return StateMessage(
        icon: Icons.cloud_off_outlined,
        message: failureMessage(l10n, failure),
        actionLabel: l10n.retry,
        onAction: () => _game.add(const GameStarted()),
      );
    }
    final puzzle = state.puzzle;
    if (puzzle == null) {
      return const Center(child: CircularProgressIndicator());
    }
    return _board(puzzle, state);
  }

  Widget _board(Puzzle puzzle, GameViewState state) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final progress = puzzle.paintableCells == 0
        ? 0.0
        : state.correct / puzzle.paintableCells;
    final percent = (progress * 100).floor();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(
            Spacing.page,
            0,
            Spacing.page,
            Spacing.s,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text('${l10n.room} ${state.roomCode}', style: text.bodySmall),
              Text(l10n.progress(percent), style: text.titleMedium),
              const SizedBox(height: Spacing.xs),
              ExcludeSemantics(child: LinearProgressIndicator(value: progress)),
            ],
          ),
        ),
        // One line: a new player must not change the height of the grid.
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: Spacing.page),
          child: Row(
            spacing: Spacing.s,
            children: <Widget>[
              for (final member in state.members)
                _player(member, here: state.present.contains(member.id)),
            ],
          ),
        ),
        const SizedBox(height: Spacing.s),
        Expanded(
          child: ScaffoldMessenger(
            key: _boardMessenger,
            child: Scaffold(
              backgroundColor: Colors.transparent,
              body: Semantics(
                container: true,
                explicitChildNodes: true,
                label: l10n.progress(percent),
                child: GridCanvas(
                  puzzle: puzzle,
                  controller: _game.grid,
                  cursorColors: <String, Color>{
                    for (final member in state.members)
                      member.id: playerColor(member.colorSlot),
                  },
                  describeCell: (x, y, target, painted) => l10n.cellLabel(
                    y + 1,
                    x + 1,
                    target,
                    painted == 0
                        ? l10n.cellEmpty
                        : painted == target
                        ? l10n.cellCorrect
                        : l10n.cellWrong(painted),
                  ),
                  onStrokeStart: _game.beginStroke,
                  onCell: _game.paintCell,
                  onStrokeEnd: _game.endStroke,
                ),
              ),
            ),
          ),
        ),
        PaletteBar(
          palette: puzzle.palette,
          selected: state.selectedColor,
          onSelected: (color) => _game.add(ColorSelected(color)),
        ),
        _actionBar(state.link),
      ],
    );
  }

  Widget _player(Participant member, {required bool here}) {
    final color = playerColor(member.colorSlot);
    final l10n = AppLocalizations.of(context);
    return Chip(
      // Presence is told by the shape, not by the color.
      avatar: member.isBot
          ? const Icon(Icons.smart_toy_outlined)
          : here
          ? CircleAvatar(backgroundColor: color)
          : Icon(Icons.cloud_off, color: color, semanticLabel: l10n.playerAway),
      label: Text(member.displayName),
    );
  }

  Widget _actionBar(LinkStatus link) {
    final l10n = AppLocalizations.of(context);
    final colors = context.colors;
    final synced = link == LinkStatus.synced;
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        Spacing.page,
        0,
        Spacing.page,
        Spacing.s,
      ),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: Spacing.m,
        children: <Widget>[
          OutlinedButton.icon(
            onPressed: synced ? () => _game.add(const UndoPressed()) : null,
            icon: const Icon(Icons.undo),
            label: Text(l10n.undo),
          ),
          Semantics(
            liveRegion: true,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              spacing: Spacing.xs,
              children: <Widget>[
                Icon(
                  synced ? Icons.cloud_done : Icons.cloud_off,
                  size: 18,
                  color: synced ? colors.teal : colors.ochre,
                ),
                // Wraps with large text instead of overflowing.
                Flexible(
                  child: Text(switch (link) {
                    LinkStatus.synced => l10n.linkConnected,
                    LinkStatus.reconnecting => l10n.linkReconnecting,
                    _ => l10n.linkConnecting,
                  }),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
