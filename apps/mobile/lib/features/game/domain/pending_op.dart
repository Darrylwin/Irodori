/// A command of this player that the server has not settled yet.
sealed class PendingOp {
  const PendingOp({required this.opId, this.sentAtMs});

  final String opId;

  /// Null while the command has never been sent.
  final int? sentAtMs;

  PendingOp sentAt(int nowMs);
}

final class PendingPaint extends PendingOp {
  const PendingPaint({
    required super.opId,
    required this.actionId,
    required this.cells,
    super.sentAtMs,
    this.ackSeq,
  });

  final String actionId;

  /// Color by cell index.
  final Map<int, int> cells;

  /// Sequence number given by the server, within the current epoch.
  final int? ackSeq;

  PendingPaint withCell(int index, int color) => PendingPaint(
    opId: opId,
    actionId: actionId,
    cells: <int, int>{...cells, index: color},
  );

  PendingPaint acknowledged(int seq) => PendingPaint(
    opId: opId,
    actionId: actionId,
    cells: cells,
    sentAtMs: sentAtMs,
    ackSeq: seq,
  );

  @override
  PendingPaint sentAt(int nowMs) => PendingPaint(
    opId: opId,
    actionId: actionId,
    cells: cells,
    sentAtMs: nowMs,
  );
}

final class PendingUndo extends PendingOp {
  const PendingUndo({required super.opId, super.sentAtMs});

  @override
  PendingUndo sentAt(int nowMs) => PendingUndo(opId: opId, sentAtMs: nowMs);
}
