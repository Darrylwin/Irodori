import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/game/domain/bresenham.dart';
import 'package:irodori/features/game/presentation/grid_controller.dart';
import 'package:irodori/features/game/presentation/grid_painter.dart';
import 'package:irodori/features/game/presentation/grid_viewport.dart';
import 'package:irodori/shared/design/tokens.dart';
import 'package:material_ui/material_ui.dart';

/// Distance before a finger paints, so that a second one can still join.
const double _slop = 8;

enum _Mode { idle, pending, painting, transforming }

/// One finger paints, two fingers zoom and pan.
class GridCanvas extends StatefulWidget {
  const GridCanvas({
    required this.puzzle,
    required this.controller,
    required this.onStrokeStart,
    required this.onCell,
    required this.onStrokeEnd,
    this.cursorColors = const <String, Color>{},
    this.describeCell,
    super.key,
  });

  final Puzzle puzzle;
  final GridController controller;
  final VoidCallback onStrokeStart;
  final void Function(int x, int y) onCell;
  final VoidCallback onStrokeEnd;
  final Map<String, Color> cursorColors;
  final CellDescription? describeCell;

  @override
  State<GridCanvas> createState() => _GridCanvasState();
}

class _GridCanvasState extends State<GridCanvas> {
  final Map<int, Offset> _pointers = <int, Offset>{};
  GridViewport? _viewport;
  _Mode _mode = _Mode.idle;
  Offset _anchor = Offset.zero;
  (int, int) _last = (0, 0);

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = constraints.biggest;
        var viewport = _viewport;
        if (viewport == null) {
          viewport = GridViewport.fit(
            size,
            widget.puzzle.width,
            widget.puzzle.height,
          );
        } else if (viewport.size != size) {
          viewport = viewport.resized(size);
        }
        _viewport = viewport;
        final shown = viewport;
        return Listener(
          behavior: HitTestBehavior.opaque,
          onPointerDown: _down,
          onPointerMove: _move,
          onPointerUp: (event) => _up(event.pointer, tap: true),
          onPointerCancel: (event) => _up(event.pointer, tap: false),
          child: ClipRect(
            // A new painter on each change keeps the spoken cells up to date.
            child: ListenableBuilder(
              listenable: widget.controller,
              builder: (context, _) => CustomPaint(
                size: size,
                painter: GridPainter(
                  puzzle: widget.puzzle,
                  viewport: shown,
                  controller: widget.controller,
                  cursorColors: widget.cursorColors,
                  colors: colors,
                  describeCell: widget.describeCell,
                  onCellTap: _tapCell,
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  /// A tap made by a screen reader is a whole stroke.
  void _tapCell(int x, int y) {
    widget.onStrokeStart();
    widget.onCell(x, y);
    widget.onStrokeEnd();
  }

  void _down(PointerDownEvent event) {
    _pointers[event.pointer] = event.localPosition;
    if (_pointers.length == 1) {
      _mode = _Mode.pending;
      _anchor = event.localPosition;
    } else {
      if (_mode == _Mode.painting) {
        widget.onStrokeEnd();
      }
      _mode = _Mode.transforming;
    }
  }

  void _move(PointerMoveEvent event) {
    final viewport = _viewport;
    if (viewport == null || !_pointers.containsKey(event.pointer)) {
      return;
    }
    if (_mode == _Mode.transforming) {
      _transform(viewport, event);
      return;
    }
    _pointers[event.pointer] = event.localPosition;
    if (_mode == _Mode.pending &&
        (event.localPosition - _anchor).distance > _slop) {
      _start(viewport);
    }
    if (_mode == _Mode.painting) {
      final next = viewport.cellAt(event.localPosition);
      if (next != _last) {
        cellsBetween(_last, next).skip(1).forEach((cell) => _emit(cell));
        _last = next;
      }
    }
  }

  void _transform(GridViewport viewport, PointerMoveEvent event) {
    if (_pointers.length < 2) {
      _pointers[event.pointer] = event.localPosition;
      return;
    }
    final ids = _pointers.keys.take(2).toList();
    (Offset, double) measure() {
      final a = _pointers[ids[0]] ?? Offset.zero;
      final b = _pointers[ids[1]] ?? Offset.zero;
      return ((a + b) / 2, (a - b).distance);
    }

    final (previousFocal, previousSpan) = measure();
    _pointers[event.pointer] = event.localPosition;
    final (focal, span) = measure();
    setState(() {
      _viewport = viewport.transformed(
        previousFocal: previousFocal,
        focal: focal,
        factor: previousSpan == 0 ? 1 : span / previousSpan,
      );
    });
  }

  void _start(GridViewport viewport) {
    _mode = _Mode.painting;
    widget.onStrokeStart();
    _last = viewport.cellAt(_anchor);
    _emit(_last);
  }

  void _emit((int, int) cell) {
    final (x, y) = cell;
    if (_viewport?.contains(x, y) ?? false) {
      widget.onCell(x, y);
    }
  }

  void _up(int pointer, {required bool tap}) {
    final viewport = _viewport;
    if (tap && _mode == _Mode.pending && viewport != null) {
      _start(viewport);
    }
    if (_mode == _Mode.painting) {
      widget.onStrokeEnd();
      _mode = _Mode.idle;
    }
    _pointers.remove(pointer);
    if (_pointers.isEmpty) {
      _mode = _Mode.idle;
    }
  }
}
