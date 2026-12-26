import 'dart:async';

import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/features/session/domain/session_repository.dart';
import 'package:irodori/features/session/domain/user.dart';

const User maya = User(id: 'u1', kind: UserKind.guest, displayName: 'Maya');

final class FakeSessionRepository implements SessionRepository {
  FakeSessionRepository({this.restored, this.failure});

  User? restored;
  AppFailure? failure;
  final StreamController<void> expirations = StreamController<void>.broadcast();

  @override
  Stream<void> get expired => expirations.stream;

  @override
  Future<User?> restore() async => _answer(restored);

  @override
  Future<User> playAsGuest(String displayName) async => _answer(maya);

  @override
  Future<User> register({
    required String email,
    required String password,
    String? displayName,
  }) async => _answer(maya);

  @override
  Future<User> login({required String email, required String password}) async =>
      _answer(maya);

  @override
  Future<User> rename(String displayName) async =>
      _answer(User(id: maya.id, kind: maya.kind, displayName: displayName));

  @override
  Future<void> deleteAccount() async => _answer<Object?>(null);

  @override
  Future<void> logout() async {}

  T _answer<T>(T value) {
    final error = failure;
    if (error != null) {
      throw error;
    }
    return value;
  }
}
