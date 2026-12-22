/// Route paths, kept in `core` so that any feature can navigate to another
/// one without importing its screens.
abstract final class RoutePaths {
  static const String startup = '/';
  static const String welcome = '/welcome';
  static const String home = '/home';
  static const String login = '/auth/login';
  static const String register = '/auth/register';
}
