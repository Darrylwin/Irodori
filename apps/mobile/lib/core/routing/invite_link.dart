final RegExp _token = RegExp(r'^[A-Za-z0-9_-]{1,64}$');

/// The token of `irodori://i/<token>` or `https://<domain>/i/<token>`, or null
/// for any other link.
String? inviteTokenFrom(Uri uri) {
  final segments = switch (uri.scheme) {
    'irodori' => <String>[uri.host, ...uri.pathSegments],
    'https' || 'http' => uri.pathSegments,
    _ => const <String>[],
  };
  if (segments case ['i', final String token] when _token.hasMatch(token)) {
    return token;
  }
  return null;
}

// ASSUMPTION: custom scheme until the server has a public domain.
Uri appInviteLink(String token) => Uri.parse('irodori://i/$token');
