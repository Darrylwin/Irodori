import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/failure_message.dart';
import 'package:irodori/shared/load_consumer.dart';
import 'package:irodori/shared/load_cubit.dart';
import 'package:material_ui/material_ui.dart';

class PuzzlesScreen extends StatefulWidget {
  const PuzzlesScreen({super.key});

  @override
  State<PuzzlesScreen> createState() => _PuzzlesScreenState();
}

class _PuzzlesScreenState extends State<PuzzlesScreen> {
  late final LoadCubit<List<Puzzle>> _puzzles = LoadCubit<List<Puzzle>>(
    context.read<CatalogRepository>().puzzles,
  );
  final ActionCubit _creation = ActionCubit();
  int? _difficulty;
  Puzzle? _selected;

  @override
  void initState() {
    super.initState();
    unawaited(_puzzles.load());
  }

  @override
  void dispose() {
    unawaited(_puzzles.close());
    unawaited(_creation.close());
    super.dispose();
  }

  Future<void> _create(String puzzleId) async {
    final rooms = context.read<RoomsRepository>();
    await _creation.update(() async => (await rooms.create(puzzleId)).room.id);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final selected = _selected;
    return BlocConsumer<ActionCubit, LoadState<String?>>(
      bloc: _creation,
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
      builder: (context, creation) => Scaffold(
        appBar: AppBar(title: Text(l10n.choosePuzzle)),
        body: LoadConsumer<LoadCubit<List<Puzzle>>, List<Puzzle>>(
          bloc: _puzzles,
          onRetry: () => unawaited(_puzzles.load()),
          builder: (context, puzzles, {required busy}) => _grid(puzzles),
        ),
        bottomNavigationBar: selected == null
            ? null
            : SafeArea(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: FilledButton(
                    onPressed: creation.busy
                        ? null
                        : () => unawaited(_create(selected.id)),
                    child: Text(l10n.createRoom),
                  ),
                ),
              ),
      ),
    );
  }

  Widget _grid(List<Puzzle> puzzles) {
    final l10n = AppLocalizations.of(context);
    // ASSUMPTION: difficulty 1 is easy, 2 is medium, 3 and more is hard.
    final filters = <int?, String>{
      null: l10n.filterAll,
      1: l10n.difficultyEasy,
      2: l10n.difficultyMedium,
      3: l10n.difficultyHard,
    };
    final filter = _difficulty;
    final shown = puzzles
        .where(
          (puzzle) =>
              filter == null ||
              (filter == 3
                  ? puzzle.difficulty >= 3
                  : puzzle.difficulty == filter),
        )
        .toList();
    return Column(
      children: <Widget>[
        Wrap(
          spacing: 8,
          children: <Widget>[
            for (final entry in filters.entries)
              ChoiceChip(
                label: Text(entry.value),
                selected: _difficulty == entry.key,
                onSelected: (_) => setState(() {
                  _difficulty = entry.key;
                  _selected = null;
                }),
              ),
          ],
        ),
        Expanded(
          child: GridView.count(
            crossAxisCount: 2,
            childAspectRatio: 0.75,
            padding: const EdgeInsets.all(16),
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            children: <Widget>[for (final puzzle in shown) _card(puzzle)],
          ),
        ),
      ],
    );
  }

  Widget _card(Puzzle puzzle) {
    final l10n = AppLocalizations.of(context);
    final selected = _selected?.id == puzzle.id;
    return Semantics(
      selected: selected,
      button: true,
      child: Card(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: selected
              ? BorderSide(
                  width: 3,
                  color: Theme.of(context).colorScheme.primary,
                )
              : BorderSide.none,
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => setState(() => _selected = puzzle),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              children: <Widget>[
                Expanded(
                  child: Center(
                    child: AspectRatio(
                      aspectRatio: puzzle.width / puzzle.height,
                      child: CustomPaint(painter: _PreviewPainter(puzzle)),
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Text(puzzle.title, maxLines: 1),
                Text(
                  l10n.puzzleDetails(
                    puzzle.width,
                    puzzle.height,
                    puzzle.palette.length,
                  ),
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PreviewPainter extends CustomPainter {
  const _PreviewPainter(this.puzzle);

  final Puzzle puzzle;

  @override
  void paint(Canvas canvas, Size size) {
    final colors = <int, Paint>{
      for (final color in puzzle.palette)
        color.number: Paint()..color = Color(0xFF000000 | color.rgb),
    };
    final cell = size.width / puzzle.width;
    for (var i = 0; i < puzzle.target.length; i++) {
      final paint = colors[puzzle.target[i]];
      if (paint != null) {
        final x = (i % puzzle.width) * cell;
        final y = (i ~/ puzzle.width) * cell;
        canvas.drawRect(Rect.fromLTWH(x, y, cell, cell), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_PreviewPainter oldDelegate) =>
      oldDelegate.puzzle != puzzle;
}
