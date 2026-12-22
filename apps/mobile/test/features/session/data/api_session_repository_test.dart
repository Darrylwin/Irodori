import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/token_store.dart';
import 'package:irodori/features/session/data/api_session_repository.dart';
import 'package:irodori/features/session/domain/user.dart';

import '../../../support/fakes.dart';

ApiSessionRepository _repository(FakeServer server, MemoryTokenStore store) {
  return ApiSessionRepository(
    client: server.client(),
    tokens: TokenManager(store: store, refreshClient: server.client()),
  );
}

void main() {
  test('stores the tokens of a new guest', () async {
    final server = FakeServer(
      (_) => (
        status: 201,
        body: <String, Object?>{
          'user': <String, Object?>{
            'id': 'u1',
            'kind': 'GUEST',
            'displayName': 'Maya',
            'email': null,
          },
          'accessToken': 'a1',
          'refreshToken': 'r1',
        },
      ),
    );
    final store = MemoryTokenStore();

    final user = await _repository(server, store).playAsGuest('Maya');

    expect(user.kind, UserKind.guest);
    expect(store.tokens?.accessToken, 'a1');
  });

  test('raises a failure carrying the server code', () async {
    final server = FakeServer((_) => errorReply(409, 'EMAIL_TAKEN'));

    await expectLater(
      _repository(
        server,
        MemoryTokenStore(),
      ).register(email: 'a@b.test', password: 'long enough password'),
      throwsA(
        isA<AppFailure>().having(
          (failure) => failure.code,
          'code',
          ErrorCode.emailTaken,
        ),
      ),
    );
  });

  test('signs out locally even when the server fails', () async {
    final server = FakeServer((_) => errorReply(500, 'INTERNAL'));
    final store = MemoryTokenStore(
      const SessionTokens(accessToken: 'a1', refreshToken: 'r1'),
    );

    await _repository(server, store).logout();

    expect(store.tokens, isNull);
  });
}
