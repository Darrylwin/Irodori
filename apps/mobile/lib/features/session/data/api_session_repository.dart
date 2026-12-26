import 'dart:developer' as developer;

import 'package:dio/dio.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/network/api_failure.dart';
import 'package:irodori/core/network/api_guard.dart';
import 'package:irodori/core/network/auth_interceptor.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/token_store.dart';
import 'package:irodori/features/session/data/auth_dto.dart';
import 'package:irodori/features/session/domain/session_repository.dart';
import 'package:irodori/features/session/domain/user.dart';

final class ApiSessionRepository implements SessionRepository {
  ApiSessionRepository({required this._client, required this._tokens});

  final Dio _client;
  final TokenManager _tokens;

  @override
  Stream<void> get expired => _tokens.expired;

  @override
  Future<User?> restore() async {
    try {
      return await guardApi(() async {
        if (await _tokens.read() == null) {
          return null;
        }
        final response = await _client.get<Object?>('/me');
        return UserDto.fromJson(asJsonObject(response.data)).toDomain();
      });
    } on AppFailure catch (failure) {
      if (failure.code == ErrorCode.unauthenticated &&
          await _tokens.read() == null) {
        return null;
      }
      rethrow;
    }
  }

  @override
  Future<User> playAsGuest(String displayName) {
    return _openSession('/auth/guest', <String, String>{
      'displayName': displayName,
    }, extra: AuthInterceptor.anonymous);
  }

  @override
  Future<User> register({
    required String email,
    required String password,
    String? displayName,
  }) {
    // Not anonymous: the token of a guest is what upgrades it.
    return _openSession('/auth/register', <String, String>{
      'email': email,
      'password': password,
      'displayName': ?displayName,
    });
  }

  @override
  Future<User> login({required String email, required String password}) {
    return _openSession('/auth/login', <String, String>{
      'email': email,
      'password': password,
    }, extra: AuthInterceptor.anonymous);
  }

  @override
  Future<User> rename(String displayName) {
    return guardApi(() async {
      final response = await _client.patch<Object?>(
        '/me',
        data: <String, String>{'displayName': displayName},
      );
      return UserDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }

  @override
  Future<void> deleteAccount() {
    return guardApi(() async {
      await _client.delete<Object?>('/me');
      await _tokens.clear();
    });
  }

  @override
  Future<void> logout() async {
    final current = await _tokens.read();
    if (current == null) {
      return;
    }
    try {
      await _client.post<Object?>(
        '/auth/logout',
        data: <String, String>{'refreshToken': current.refreshToken},
      );
    } on DioException catch (error) {
      // Signing out must work offline: the session then expires on its own.
      developer.log(
        'Logout not sent: ${failureFromDio(error).code.wire}',
        name: 'irodori.session',
      );
    } finally {
      await _tokens.clear();
    }
  }

  Future<User> _openSession(
    String path,
    Map<String, String> body, {
    Map<String, Object?>? extra,
  }) {
    return guardApi(() async {
      final response = await _client.post<Object?>(
        path,
        data: body,
        options: Options(extra: extra),
      );
      final json = asJsonObject(response.data);
      final user = AuthResponseDto.fromJson(json).user.toDomain();
      await _tokens.save(SessionTokens.fromJson(json));
      return user;
    });
  }
}
