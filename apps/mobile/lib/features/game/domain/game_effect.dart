import 'package:irodori/features/game/domain/pending_op.dart';

/// What the session must do after a state change.
sealed class GameEffect {
  const GameEffect();
}

final class JoinRoom extends GameEffect {
  const JoinRoom({this.lastSeq, this.epoch});

  final int? lastSeq;
  final int? epoch;
}

final class SendCommand extends GameEffect {
  const SendCommand(this.op);

  final PendingOp op;
}

final class StartGapTimer extends GameEffect {
  const StartGapTimer();
}

final class CancelGapTimer extends GameEffect {
  const CancelGapTimer();
}
