import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:irodori/core/routing/route_paths.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/catalog/presentation/puzzle_card.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/state_message.dart';
import 'package:irodori/shared/design/tokens.dart';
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

  Future<void> _openRoom(String roomId) async {
    await context.push<void>(RoutePaths.room(roomId));
    // Coming back must not offer to create the same room again.
    if (mounted && context.canPop()) {
      context.pop();
    }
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
        } else if (!state.busy && roomId != null) {
          unawaited(_openRoom(roomId));
        }
      },
      builder: (context, creation) => Scaffold(
        appBar: AppBar(title: Text(l10n.choosePuzzle)),
        body: LoadConsumer<LoadCubit<List<Puzzle>>, List<Puzzle>>(
          bloc: _puzzles,
          onRetry: () => unawaited(_puzzles.load()),
          builder: (context, puzzles, {required busy}) => _catalogue(puzzles),
        ),
        bottomNavigationBar: selected == null
            ? null
            : _creationBar(selected, busy: creation.busy),
      ),
    );
  }

  Widget _creationBar(Puzzle puzzle, {required bool busy}) {
    final l10n = AppLocalizations.of(context);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(Spacing.m),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              l10n.puzzleSummary(puzzle.title, puzzle.paintableCells),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: Spacing.s),
            FilledButton(
              onPressed: busy ? null : () => unawaited(_create(puzzle.id)),
              child: busy
                  ? SizedBox.square(
                      dimension: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        semanticsLabel: l10n.createRoom,
                      ),
                    )
                  : Text(l10n.createRoom),
            ),
          ],
        ),
      ),
    );
  }

  Widget _catalogue(List<Puzzle> puzzles) {
    final l10n = AppLocalizations.of(context);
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
    // The preview keeps its height, the texts below grow with the font size.
    final cardHeight = 128 + MediaQuery.textScalerOf(context).scale(80);
    return CustomScrollView(
      slivers: <Widget>[
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: Spacing.m),
          sliver: SliverToBoxAdapter(
            child: Wrap(
              spacing: Spacing.s,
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
          ),
        ),
        if (shown.isEmpty)
          SliverFillRemaining(
            hasScrollBody: false,
            child: StateMessage(icon: Icons.grid_view, message: l10n.noPuzzles),
          )
        else
          SliverPadding(
            padding: const EdgeInsets.all(Spacing.m),
            sliver: SliverGrid.builder(
              gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 220,
                mainAxisExtent: cardHeight,
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
              ),
              itemCount: shown.length,
              itemBuilder: (context, index) {
                final puzzle = shown[index];
                return PuzzleCard(
                  puzzle: puzzle,
                  selected: _selected?.id == puzzle.id,
                  onTap: () => setState(() => _selected = puzzle),
                );
              },
            ),
          ),
      ],
    );
  }
}
