import 'package:irodori/features/session/domain/user.dart';

/// Opens, restores and closes the session. Failures are `AppFailure`.
abstract interface class SessionRepository {
  /// Emits when the server ends the session.
  Stream<void> get expired;

  /// The signed in user, or null when there is no session.
  Future<User?> restore();

  Future<User> playAsGuest(String displayName);

  /// Turns the current guest into an account, or creates one.
  Future<User> register({
    required String email,
    required String password,
    String? displayName,
  });

  Future<User> login({required String email, required String password});

  Future<User> rename(String displayName);

  /// Anonymizes the user on the server, then forgets the session.
  Future<void> deleteAccount();

  Future<void> logout();
}
