/// Build time configuration, read from `--dart-define`.
final class AppConfig {
  AppConfig._(this.apiBaseUri);

  factory AppConfig.fromEnvironment() => AppConfig.parse(_apiBaseUrlDefine);

  /// Validates [apiBaseUrl]: `http(s)://host[:port]`, without path, query or
  /// fragment. Throws [FormatException] otherwise, so a bad value fails at
  /// startup and not at the first request.
  factory AppConfig.parse(String apiBaseUrl) {
    final uri = Uri.tryParse(apiBaseUrl.trim());
    final valid =
        uri != null &&
        (uri.scheme == 'http' || uri.scheme == 'https') &&
        uri.host.isNotEmpty &&
        (uri.path.isEmpty || uri.path == '/') &&
        !uri.hasQuery &&
        !uri.hasFragment;
    if (!valid) {
      throw FormatException(
        'API_BASE_URL must look like http(s)://host[:port]',
        apiBaseUrl,
      );
    }
    return AppConfig._(uri.replace(path: ''));
  }

  // ASSUMPTION: 10.0.2.2 is the host machine seen from the Android emulator.
  // A physical device needs the LAN address of the machine, or
  // `adb reverse tcp:3000 tcp:3000` together with http://localhost:3000.
  static const String _apiBaseUrlDefine = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );

  /// Server origin, without trailing slash.
  final Uri apiBaseUri;

  /// Base of the REST API.
  Uri get restBaseUri => apiBaseUri.replace(path: '/v1');

  /// Socket.IO endpoint of the real time protocol (namespace `/play`).
  Uri get playUri => apiBaseUri.replace(path: '/play');
}
