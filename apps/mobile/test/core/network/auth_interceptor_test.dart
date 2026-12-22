import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/network/auth_interceptor.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/token_store.dart';

import '../../support/fakes.dart';

const SessionTokens _old = SessionTokens(accessToken: 'a1', refreshToken: 'r1');

({Dio client, TokenManager tokens, MemoryTokenStore store}) _setUp(
  FakeServer server,
) {
  final store = MemoryTokenStore(_old);
  final tokens = TokenManager(store: store, refreshClient: server.client());
  final client = server.client();
  client.interceptors.add(AuthInterceptor(tokens: tokens, client: client));
  return (client: client, tokens: tokens, store: store);
}

FakeServer _server({required Reply refresh}) {
  return FakeServer((request) {
    if (request.path == '/auth/refresh') {
      return refresh;
    }
    return request.headers['Authorization'] == 'Bearer a2'
        ? (status: 200, body: <String, Object?>{})
        : errorReply(401, 'UNAUTHENTICATED');
  });
}

void main() {
  test('refreshes once for concurrent requests and retries them', () async {
    final server = _server(
      refresh: (
        status: 200,
        body: <String, Object?>{'accessToken': 'a2', 'refreshToken': 'r2'},
      ),
    );
    final context = _setUp(server);

    await Future.wait(<Future<Object?>>[
      context.client.get<Object?>('/me'),
      context.client.get<Object?>('/puzzles'),
    ]);

    expect(server.paths.where((path) => path == '/auth/refresh'), hasLength(1));
    expect(context.store.tokens?.refreshToken, 'r2');
  });

  test('ends the session when the refresh is rejected', () async {
    final context = _setUp(
      _server(refresh: errorReply(401, 'UNAUTHENTICATED')),
    );
    final expired = expectLater(context.tokens.expired, emits(null));

    await expectLater(
      context.client.get<Object?>('/me'),
      throwsA(isA<DioException>()),
    );

    await expired;
    expect(context.store.tokens, isNull);
  });

  test('keeps the session when the refresh fails for a while', () async {
    final context = _setUp(_server(refresh: errorReply(503, 'INTERNAL')));

    await expectLater(
      context.client.get<Object?>('/me'),
      throwsA(isA<DioException>()),
    );

    expect(context.store.tokens?.refreshToken, 'r1');
  });

  test('does not refresh on wrong credentials', () async {
    final server = FakeServer((_) => errorReply(401, 'INVALID_CREDENTIALS'));
    final context = _setUp(server);

    await expectLater(
      context.client.post<Object?>('/auth/login'),
      throwsA(isA<DioException>()),
    );

    expect(server.paths, <String>['/auth/login']);
  });
}
