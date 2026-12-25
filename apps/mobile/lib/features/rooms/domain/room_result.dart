import 'package:irodori/features/rooms/domain/room.dart';

/// What one participant did during a closed game.
final class PlayerStats {
  const PlayerStats({
    required this.participantId,
    required this.displayName,
    required this.colorSlot,
    required this.isBot,
    required this.cellsPainted,
  });

  final String participantId;
  final String displayName;
  final int colorSlot;
  final bool isBot;
  final int cellsPainted;
}

final class RoomResult {
  const RoomResult({
    required this.status,
    required this.puzzleId,
    required this.grid,
    required this.correctCells,
    required this.paintableCells,
    this.stats,
    this.journalAvailable = false,
  });

  final RoomStatus status;
  final String puzzleId;

  /// Final color number of each cell, row by row.
  final List<int> grid;
  final int correctCells;
  final int paintableCells;

  /// Null while the server has not computed it yet.
  final List<PlayerStats>? stats;

  /// False once the server has deleted the events: no timelapse.
  final bool journalAvailable;
}
