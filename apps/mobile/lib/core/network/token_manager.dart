import 'dart:async';

import 'package:dio/dio.dart';
import 'package:irodori/core/storage/token_store.dart';

/// Single owner of the session tokens. The server rotates the refresh token
/// and revokes the session when an old one is replayed, so at most one refresh
/// may run at a time.
final class TokenManager {
  TokenManager({required this._store, required this._refreshClient});

  final TokenStore _store;

  /// Must not carry the authentication interceptor.
  final Dio _refreshClient;

  final StreamController<void> _expired = StreamController<void>.broadcast();
  Future<SessionTokens?>? _inFlight;

  /// Changes on each sign in or sign out, to discard a late refresh.
  int _generation = 0;

  /// Emits when the server refuses to renew the session.
  Stream<void> get expired => _expired.stream;

  Future<SessionTokens?> read() => _store.read();

  Future<void> save(SessionTokens tokens) async {
    _generation++;
    await _store.write(tokens);
  }

  Future<void> clear() async {
    _generation++;
    await _store.clear();
  }

  /// Returns tokens newer than [staleAccessToken], or null when there is no
  /// session to retry with. A transient error is thrown and keeps the session:
  /// a guest who loses its tokens cannot sign in again.
  Future<SessionTokens?> refresh({required String staleAccessToken}) async {
    return _inFlight ??= _refresh(staleAccessToken).whenComplete(() {
      _inFlight = null;
    });
  }

  Future<SessionTokens?> _refresh(String staleAccessToken) async {
    final current = await _store.read();
    if (current == null || current.accessToken != staleAccessToken) {
      return current;
    }
    final generation = _generation;
    try {
      final response = await _refreshClient.post<Object?>(
        '/auth/refresh',
        data: <String, String>{'refreshToken': current.refreshToken},
      );
      final tokens = SessionTokens.fromJson(response.data);
      if (generation != _generation) {
        return null;
      }
      await _store.write(tokens);
      return tokens;
    } on DioException catch (error) {
      if (error.response?.statusCode != 401) {
        rethrow;
      }
      if (generation == _generation) {
        await _store.clear();
        _expired.add(null);
      }
      return null;
    }
  }
}
