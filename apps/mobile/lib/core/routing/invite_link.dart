final RegExp _token = RegExp(r'^[A-Za-z0-9_-]{1,64}$');

/// Domain of the invite links, also declared in the Android manifest.
const String inviteHost = 'irodori-him.vercel.app';

/// The token of `irodori://i/<token>` or `https://<inviteHost>/i/<token>`, or
/// null for any other link.
String? inviteTokenFrom(Uri uri) {
  final segments = switch ((uri.scheme, uri.host)) {
    ('irodori', final String host) => <String>[host, ...uri.pathSegments],
    ('https', inviteHost) => uri.pathSegments,
    _ => const <String>[],
  };
  if (segments case ['i', final String token] when _token.hasMatch(token)) {
    return token;
  }
  return null;
}

/// The link to share: it opens the application, or the site without it.
Uri appInviteLink(String token) => Uri.https(inviteHost, '/i/$token');
