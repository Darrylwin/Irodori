import 'package:dio/dio.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/token_store.dart';

/// Adds the access token to requests and retries once after a refresh.
final class AuthInterceptor extends Interceptor {
  AuthInterceptor({required this._tokens, required this._client});

  /// Request extra for the routes that open a session.
  static const Map<String, Object?> anonymous = <String, Object?>{
    _anonymousKey: true,
  };

  static const String _anonymousKey = 'anonymous';
  static const String _sentTokenKey = 'sentToken';
  static const String _retriedKey = 'retried';

  final TokenManager _tokens;
  final Dio _client;

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    if (options.extra[_anonymousKey] != true) {
      final SessionTokens? tokens;
      try {
        tokens = await _tokens.read();
      } on Exception catch (error) {
        handler.reject(DioException(requestOptions: options, error: error));
        return;
      }
      if (tokens != null) {
        options.headers['Authorization'] = 'Bearer ${tokens.accessToken}';
        options.extra[_sentTokenKey] = tokens.accessToken;
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final options = err.requestOptions;
    final Object? sentToken = options.extra[_sentTokenKey];
    if (sentToken is! String ||
        options.extra[_retriedKey] == true ||
        !_isExpiredToken(err)) {
      handler.next(err);
      return;
    }
    try {
      final tokens = await _tokens.refresh(staleAccessToken: sentToken);
      if (tokens == null) {
        handler.next(err);
        return;
      }
      options.extra[_retriedKey] = true;
      // Signing out sends the refresh token, which has just been rotated.
      final Object? data = options.data;
      if (data is Map && data.containsKey('refreshToken')) {
        options.data = <String, String>{'refreshToken': tokens.refreshToken};
      }
      handler.resolve(await _client.fetch<Object?>(options));
    } on DioException catch (error) {
      handler.next(error);
    } on Exception {
      handler.next(err);
    }
  }

  /// Wrong credentials also answer 401, hence the check on the code.
  bool _isExpiredToken(DioException error) {
    final Object? body = error.response?.data;
    return error.response?.statusCode == 401 &&
        body is Map &&
        body['error'] is Map &&
        (body['error'] as Map)['code'] == 'UNAUTHENTICATED';
  }
}
