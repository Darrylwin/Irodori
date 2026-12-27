import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/page_layout.dart';
import 'package:irodori/shared/design/pixel_image.dart';
import 'package:irodori/shared/design/player_marker.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

typedef _ResultView = ({RoomResult result, Puzzle puzzle});

class ResultScreen extends StatefulWidget {
  const ResultScreen({required this.roomId, super.key});

  final String roomId;

  @override
  State<ResultScreen> createState() => _ResultScreenState();
}

class _ResultScreenState extends State<ResultScreen> {
  late final LoadCubit<_ResultView> _result = LoadCubit<_ResultView>(_fetch);

  @override
  void initState() {
    super.initState();
    unawaited(_result.load());
  }

  @override
  void dispose() {
    unawaited(_result.close());
    super.dispose();
  }

  Future<_ResultView> _fetch() async {
    final catalog = context.read<CatalogRepository>();
    final rooms = context.read<RoomsRepository>();
    final result = await rooms.result(widget.roomId);
    final puzzle = await catalog.puzzle(result.puzzleId);
    return (result: result, puzzle: puzzle);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(
        child: LoadConsumer<LoadCubit<_ResultView>, _ResultView>(
          bloc: _result,
          onRetry: () => unawaited(_result.load()),
          builder: (context, view, {required busy}) =>
              _content(view, busy: busy),
        ),
      ),
    );
  }

  Widget _content(_ResultView view, {required bool busy}) {
    final l10n = AppLocalizations.of(context);
    return Column(
      children: <Widget>[
        Expanded(child: _summary(view, busy: busy)),
        BottomActions(
          children: <Widget>[
            if (view.result.journalAvailable)
              OutlinedButton(
                onPressed: () => unawaited(
                  context.push<void>(RoutePaths.timelapse(widget.roomId)),
                ),
                child: Text(l10n.watchTimelapse, textAlign: TextAlign.center),
              ),
            FilledButton(
              onPressed: () => context.go(RoutePaths.home),
              child: Text(l10n.backHome, textAlign: TextAlign.center),
            ),
          ],
        ),
      ],
    );
  }

  Widget _summary(_ResultView view, {required bool busy}) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final (:result, :puzzle) = view;
    final stats = result.stats;
    return ListView(
      padding: const EdgeInsets.all(Spacing.page),
      children: <Widget>[
        Text(
          result.status == RoomStatus.completed
              ? l10n.resultBravo
              : l10n.resultOver,
          textAlign: TextAlign.center,
          style: text.displaySmall,
        ),
        const SizedBox(height: Spacing.s),
        Text(
          l10n.resultScore(result.correctCells, result.paintableCells),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: Spacing.l),
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 280, maxHeight: 280),
            child: Semantics(
              image: true,
              label: puzzle.title,
              child: PixelImage(
                width: puzzle.width,
                height: puzzle.height,
                cells: result.grid,
                palette: <int, Color>{
                  for (final color in puzzle.palette)
                    color.number: Color(0xFF000000 | color.rgb),
                },
              ),
            ),
          ),
        ),
        const SizedBox(height: Spacing.l),
        if (stats == null) ...<Widget>[
          Text(l10n.statsPending, textAlign: TextAlign.center),
          TextButton(
            onPressed: busy ? null : () => unawaited(_result.load()),
            child: Text(l10n.refresh),
          ),
        ] else
          GroupCard(
            children: <Widget>[
              for (final player in [
                ...stats,
              ]..sort((a, b) => b.cellsPainted.compareTo(a.cellsPainted)))
                _player(player),
            ],
          ),
      ],
    );
  }

  Widget _player(PlayerStats player) {
    final l10n = AppLocalizations.of(context);
    return ListTile(
      leading: PlayerMarker(colorSlot: player.colorSlot, isBot: player.isBot),
      title: Text(player.displayName),
      trailing: Text(
        '${player.cellsPainted}',
        semanticsLabel: l10n.paintedCells(player.cellsPainted),
        style: Theme.of(context).textTheme.titleMedium,
      ),
    );
  }
}
