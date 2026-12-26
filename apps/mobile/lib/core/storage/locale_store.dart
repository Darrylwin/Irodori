import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Keeps the language chosen by the user. Null means the system one.
abstract interface class LocaleStore {
  Future<String?> read();

  Future<void> write(String? languageCode);
}

/// Forgets the choice, for builds without storage such as tests.
final class VolatileLocaleStore implements LocaleStore {
  const VolatileLocaleStore();

  @override
  Future<String?> read() async => null;

  @override
  Future<void> write(String? languageCode) async {}
}

final class SecureLocaleStore implements LocaleStore {
  const SecureLocaleStore([this._storage = const FlutterSecureStorage()]);

  static const String _key = 'language';

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read() => _storage.read(key: _key);

  @override
  Future<void> write(String? languageCode) => languageCode == null
      ? _storage.delete(key: _key)
      : _storage.write(key: _key, value: languageCode);
}
