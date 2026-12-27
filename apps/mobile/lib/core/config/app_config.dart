/// True in a release build only: debug and profile builds may use a local
/// server without TLS.
const bool _releaseBuild = bool.fromEnvironment('dart.vm.product');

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
  ///
  /// [requireHttps] is enforced here because the cleartext policies of Android
  /// and iOS do not apply to the sockets opened by Dart.
  factory AppConfig.parse(
    String apiBaseUrl, {
    bool requireHttps = _releaseBuild,
  }) {
    final uri = Uri.tryParse(apiBaseUrl.trim());
    final valid =
        uri != null &&
        (uri.scheme == 'https' || (!requireHttps && uri.scheme == 'http')) &&
        uri.host.isNotEmpty &&
        (uri.path.isEmpty || uri.path == '/') &&
        !uri.hasQuery &&
        !uri.hasFragment;
    if (!valid) {
      final schemes = requireHttps ? 'https' : 'http(s)';
      throw FormatException(
        'API_BASE_URL must look like $schemes://host[:port]',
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
