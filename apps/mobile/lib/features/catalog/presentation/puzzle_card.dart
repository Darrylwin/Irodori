import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:irodori/shared/design/pixel_image.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

/// A selectable puzzle of the catalogue.
class PuzzleCard extends StatelessWidget {
  const PuzzleCard({
    required this.puzzle,
    required this.selected,
    required this.onTap,
    super.key,
  });

  final Puzzle puzzle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final colors = context.colors;
    // ASSUMPTION: difficulty 1 is easy, 2 is medium, 3 and more is hard.
    final difficulty = switch (puzzle.difficulty) {
      1 => l10n.difficultyEasy,
      2 => l10n.difficultyMedium,
      _ => l10n.difficultyHard,
    };
    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: selected,
        child: Card(
          margin: EdgeInsets.zero,
          clipBehavior: Clip.antiAlias,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(Radii.card),
            side: BorderSide(
              width: selected ? 3 : 1,
              color: selected ? colors.accent : colors.border,
            ),
          ),
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(
                    child: Stack(
                      children: <Widget>[
                        Center(
                          child: PixelImage(
                            width: puzzle.width,
                            height: puzzle.height,
                            cells: puzzle.target,
                            palette: <int, Color>{
                              for (final color in puzzle.palette)
                                color.number: Color(0xFF000000 | color.rgb),
                            },
                          ),
                        ),
                        // The selection is never told by color alone.
                        if (selected)
                          Align(
                            alignment: Alignment.topRight,
                            child: Icon(
                              Icons.check_circle,
                              color: colors.accent,
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: Spacing.s),
                  Text(
                    puzzle.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: text.titleMedium,
                  ),
                  Text(
                    l10n.puzzleDetails(
                      puzzle.width,
                      puzzle.height,
                      puzzle.palette.length,
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: text.bodySmall,
                  ),
                  Text(difficulty, maxLines: 1, style: text.labelMedium),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
