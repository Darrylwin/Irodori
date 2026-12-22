/// The two tokens of a session.
final class SessionTokens {
  const SessionTokens({required this.accessToken, required this.refreshToken});

  /// Reads the tokens from any JSON object carrying them.
  factory SessionTokens.fromJson(Object? json) {
    if (json case {
      'accessToken': final String accessToken,
      'refreshToken': final String refreshToken,
    }) {
      return SessionTokens(
        accessToken: accessToken,
        refreshToken: refreshToken,
      );
    }
    // The value is not attached to the exception: it may hold a token.
    throw const FormatException('invalid session tokens');
  }

  final String accessToken;
  final String refreshToken;

  Map<String, String> toJson() => <String, String>{
    'accessToken': accessToken,
    'refreshToken': refreshToken,
  };
}

/// Persistent storage of the session tokens.
abstract interface class TokenStore {
  Future<SessionTokens?> read();

  Future<void> write(SessionTokens tokens);

  Future<void> clear();
}
