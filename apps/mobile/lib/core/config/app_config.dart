/// Build time configuration, read from `--dart-define`.
final class AppConfig {
  AppConfig._(this.apiBaseUri);

  /// There is no default value: a build without configuration fails at
  /// startup instead of silently calling the wrong server.
  factory AppConfig.fromEnvironment() =>
      AppConfig.parse(const String.fromEnvironment('API_BASE_URL'));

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

  /// Server origin, without trailing slash.
  final Uri apiBaseUri;

  /// Base of the REST API.
  Uri get restBaseUri => apiBaseUri.replace(path: '/v1');

  /// Socket.IO endpoint of the real time protocol (namespace `/play`).
  Uri get playUri => apiBaseUri.replace(path: '/play');
}
