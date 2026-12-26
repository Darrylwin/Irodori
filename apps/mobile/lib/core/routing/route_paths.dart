/// Route paths, kept in `core` so that any feature can navigate to another
/// one without importing its screens.
abstract final class RoutePaths {
  static const String startup = '/';
  static const String welcome = '/welcome';
  static const String home = '/home';
  static const String login = '/auth/login';
  static const String register = '/auth/register';
  static const String registerThenJoin = '$register?next=join';
  static const String puzzles = '/puzzles';
  static const String join = '/join';
  static const String roomPattern = '/room/:id';
  static const String roomPanelPattern = '/room/:id/panel';
  static const String resultPattern = '/room/:id/result';
  static const String timelapsePattern = '/room/:id/timelapse';
  static const String invitePrefix = '/i/';
  static const String invitePattern = '/i/:token';

  static String room(String id) => '/room/$id';

  static String roomPanel(String id) => '/room/$id/panel';

  static String result(String id) => '/room/$id/result';

  static String timelapse(String id) => '/room/$id/timelapse';

  static String invite(String token) => '$invitePrefix$token';
}
