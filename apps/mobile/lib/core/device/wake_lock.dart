/// Keeps the screen on. An interface, so that tests need no device.
abstract interface class WakeLock {
  Future<void> enable();

  Future<void> disable();
}

/// Does nothing, for builds without a device such as tests.
final class NoWakeLock implements WakeLock {
  const NoWakeLock();

  @override
  Future<void> enable() async {}

  @override
  Future<void> disable() async {}
}
