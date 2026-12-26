import 'dart:developer' as developer;

import 'package:irodori/core/device/wake_lock.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

/// A refusal of the platform must never interrupt a game.
final class PlusWakeLock implements WakeLock {
  const PlusWakeLock();

  @override
  Future<void> enable() => _guard(WakelockPlus.enable);

  @override
  Future<void> disable() => _guard(WakelockPlus.disable);

  Future<void> _guard(Future<void> Function() call) async {
    try {
      await call();
    } on Exception catch (error) {
      developer.log(
        'Wake lock refused: ${error.runtimeType}',
        name: 'irodori.device',
      );
    }
  }
}
