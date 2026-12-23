import 'package:flutter/foundation.dart';

/// What the grid displays. Painting goes through here, not through bloc state.
final class GridController extends ChangeNotifier {
  Uint8List _cells = Uint8List(0);
  final Map<String, int> _cursors = <String, int>{};

  Uint8List get cells => _cells;

  /// Cell index of the other players, by participant.
  Map<String, int> get cursors => _cursors;

  void show(Uint8List cells) {
    if (identical(cells, _cells)) {
      return;
    }
    _cells = cells;
    notifyListeners();
  }

  void moveCursor(String participantId, int? index) {
    if (index == null) {
      _cursors.remove(participantId);
    } else {
      _cursors[participantId] = index;
    }
    notifyListeners();
  }

  void keepCursorsOf(Set<String> participantIds) {
    _cursors.removeWhere((id, _) => !participantIds.contains(id));
    notifyListeners();
  }
}
