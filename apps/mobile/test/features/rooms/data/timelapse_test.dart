import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/features/rooms/data/api_rooms_repository.dart';

import '../../../support/fakes.dart';

ApiRoomsRepository _repository(FakeServer server) {
  return ApiRoomsRepository(
    client: server.client(),
    tokens: TokenManager(
      store: MemoryTokenStore(),
      refreshClient: server.client(),
    ),
  );
}

Map<String, Object?> _page(int cell, int? nextSeq) => <String, Object?>{
  'events': <Object?>[
    <String, Object?>{
      'payload': <String, Object?>{
        'cells': <Object?>[
          <int>[cell, 1],
        ],
      },
    },
  ],
  'nextSeq': nextSeq,
};

void main() {
  test('reads every page in order', () async {
    final server = FakeServer(
      (request) => (
        status: 200,
        body: request.queryParameters['afterSeq'] == '0'
            ? _page(0, 5)
            : _page(1, null),
      ),
    );

    final steps = await _repository(server).timelapse('r1');

    expect(steps, <Map<int, int>>[
      <int, int>{0: 1},
      <int, int>{1: 1},
    ]);
  });

  test('stops on a server that does not advance', () async {
    final server = FakeServer((_) => (status: 200, body: _page(0, 0)));

    await expectLater(
      _repository(server).timelapse('r1'),
      throwsA(isA<AppFailure>()),
    );
  });
}
