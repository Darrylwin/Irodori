import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/features/rooms/data/api_rooms_repository.dart';

import '../../../support/fakes.dart';

ApiRoomsRepository _repository(FakeServer server, MemoryTokenStore store) {
  return ApiRoomsRepository(
    client: server.client(),
    tokens: TokenManager(store: store, refreshClient: server.client()),
  );
}

Map<String, Object?> _participant() => <String, Object?>{
  'id': 'm1',
  'kind': 'HUMAN',
  'role': 'HOST',
  'displayName': 'Maya',
  'colorSlot': 0,
};

Map<String, Object?> _summary(String status) => <String, Object?>{
  'id': 'r1',
  'status': status,
  'puzzle': <String, Object?>{'id': 'p1', 'title': 'Heart'},
  'correctCells': 1,
  'paintableCells': 4,
  'memberCount': 1,
  'createdAt': '2026-12-22T10:00:00.000Z',
};

FakeServer _page(String status) => FakeServer(
  (_) => (
    status: 200,
    body: <String, Object?>{
      'items': <Object?>[_summary(status)],
      'nextCursor': 'next',
    },
  ),
);

void main() {
  test('reads a page of rooms', () async {
    final page = await _repository(
      _page('ACTIVE'),
      MemoryTokenStore(),
    ).mine(closed: false);

    expect(page.items.single.progress, 0.25);
    expect(page.nextCursor, 'next');
  });

  test('fails on a status it does not know', () async {
    await expectLater(
      _repository(_page('PAUSED'), MemoryTokenStore()).mine(closed: false),
      throwsA(isA<AppFailure>()),
    );
  });

  test('stores the session opened by accepting an invite', () async {
    final server = FakeServer(
      (_) => (
        status: 201,
        body: <String, Object?>{
          'room': <String, Object?>{
            'id': 'r1',
            'code': 'AB3D9Z',
            'status': 'ACTIVE',
            'puzzleId': 'p1',
            'maxPlayers': 5,
            'correctCells': 0,
            'paintableCells': 4,
            'members': <Object?>[_participant()],
          },
          'participant': _participant(),
          'auth': <String, Object?>{'accessToken': 'a1', 'refreshToken': 'r1'},
        },
      ),
    );
    final store = MemoryTokenStore();

    final joined = await _repository(
      server,
      store,
    ).acceptInvite('token', displayName: 'Maya');

    expect(joined.participantId, 'm1');
    expect(store.tokens?.accessToken, 'a1');
  });

  test('does not send a malformed invite token', () async {
    final server = FakeServer((_) => errorReply(500, 'INTERNAL'));

    await expectLater(
      _repository(server, MemoryTokenStore()).previewInvite('../me'),
      throwsA(
        isA<AppFailure>().having(
          (failure) => failure.code,
          'code',
          ErrorCode.inviteInvalid,
        ),
      ),
    );
    expect(server.paths, isEmpty);
  });
}
