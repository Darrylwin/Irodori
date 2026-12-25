import 'package:material_ui/material_ui.dart';

/// A pixel art picture: one color number per cell, row by row. Numbers missing
/// from [palette] are left empty.
class PixelImage extends StatelessWidget {
  const PixelImage({
    required this.width,
    required this.height,
    required this.cells,
    required this.palette,
    super.key,
  });

  final int width;
  final int height;
  final List<int> cells;
  final Map<int, Color> palette;

  @override
  Widget build(BuildContext context) {
    return AspectRatio(
      aspectRatio: width / height,
      child: CustomPaint(painter: _PixelPainter(width, cells, palette)),
    );
  }
}

class _PixelPainter extends CustomPainter {
  const _PixelPainter(this.width, this.cells, this.palette);

  final int width;
  final List<int> cells;
  final Map<int, Color> palette;

  @override
  void paint(Canvas canvas, Size size) {
    final side = size.width / width;
    final paint = Paint()..isAntiAlias = false;
    for (var i = 0; i < cells.length; i++) {
      final color = palette[cells[i]];
      if (color != null) {
        canvas.drawRect(
          Rect.fromLTWH((i % width) * side, (i ~/ width) * side, side, side),
          paint..color = color,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_PixelPainter oldDelegate) =>
      oldDelegate.cells != cells || oldDelegate.palette != palette;
}
