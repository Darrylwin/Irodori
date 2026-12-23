import 'package:irodori/l10n/app_localizations.dart';
import 'package:material_ui/material_ui.dart';

// Keep in sync with tools/brand/generate-logo.mjs.
const List<String> _glyph = <String>[
  '..o..',
  '.....',
  '.rr..',
  '..r..',
  '.rrr.',
];
const double _gap = 0.12;
const double _radius = 0.18;

/// The application symbol: an "i" inside a coloring grid.
class IrodoriLogo extends StatelessWidget {
  const IrodoriLogo({this.size = 96, super.key});

  final double size;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Semantics(
      image: true,
      label: AppLocalizations.of(context).appName,
      child: CustomPaint(
        size: Size.square(size),
        painter: _LogoPainter(
          empty: dark ? const Color(0xFF3A342C) : const Color(0xFFEFE7DA),
        ),
      ),
    );
  }
}

class _LogoPainter extends CustomPainter {
  const _LogoPainter({required this.empty});

  final Color empty;

  @override
  void paint(Canvas canvas, Size size) {
    final cell =
        size.shortestSide / (_glyph.length + (_glyph.length - 1) * _gap);
    final step = cell * (1 + _gap);
    final paint = Paint();
    for (var row = 0; row < _glyph.length; row++) {
      for (var column = 0; column < _glyph[row].length; column++) {
        paint.color = switch (_glyph[row][column]) {
          'o' => const Color(0xFFE9A23B),
          'r' => const Color(0xFFC8401F),
          _ => empty,
        };
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromLTWH(column * step, row * step, cell, cell),
            Radius.circular(cell * _radius),
          ),
          paint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_LogoPainter oldDelegate) => oldDelegate.empty != empty;
}
