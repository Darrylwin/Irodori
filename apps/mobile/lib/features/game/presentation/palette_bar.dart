import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

class PaletteBar extends StatelessWidget {
  const PaletteBar({
    required this.palette,
    required this.selected,
    required this.onSelected,
    super.key,
  });

  final List<PaletteColor> palette;
  final int selected;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return SizedBox(
      height: 64,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        children: <Widget>[
          for (final color in palette)
            _swatch(
              context,
              value: color.number,
              label: l10n.colorLabel(color.number),
              fill: Color(0xFF000000 | color.rgb),
              child: Text('${color.number}'),
            ),
          _swatch(
            context,
            value: 0,
            label: l10n.eraser,
            fill: Colors.white,
            child: const Icon(Icons.backspace_outlined),
          ),
        ],
      ),
    );
  }

  Widget _swatch(
    BuildContext context, {
    required int value,
    required String label,
    required Color fill,
    required Widget child,
  }) {
    final chosen = value == selected;
    final text = fill.computeLuminance() < 0.3 ? Colors.white : Colors.black;
    return Padding(
      padding: const EdgeInsets.all(8),
      child: Semantics(
        button: true,
        selected: chosen,
        label: label,
        excludeSemantics: true,
        onTap: () => onSelected(value),
        child: InkResponse(
          onTap: () => onSelected(value),
          child: Container(
            width: 48,
            height: 48,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: fill,
              shape: BoxShape.circle,
              border: Border.all(
                width: chosen ? 4 : 1,
                color: chosen
                    ? Theme.of(context).colorScheme.onSurface
                    : Colors.black26,
              ),
            ),
            child: IconTheme(
              data: IconThemeData(color: text),
              child: DefaultTextStyle(
                style: TextStyle(color: text, fontWeight: FontWeight.bold),
                child: child,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
