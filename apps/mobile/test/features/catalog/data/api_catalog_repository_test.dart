import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/features/catalog/data/api_catalog_repository.dart';

import '../../../support/fakes.dart';

ApiCatalogRepository _repository(String grid) {
  final server = FakeServer(
    (_) => (
      status: 200,
      body: <String, Object?>{
        'items': <Object?>[
          <String, Object?>{
            'id': 'p1',
            'title': 'Heart',
            'difficulty': 1,
            'width': 2,
            'height': 2,
            'paintableCells': 3,
            'palette': <Object?>[
              <String, Object?>{'number': 1, 'hex': '#C8401F', 'label': null},
            ],
            'targetGrid': grid,
          },
        ],
      },
    ),
  );
  return ApiCatalogRepository(server.client());
}

void main() {
  test('maps a puzzle to the domain', () async {
    final puzzle = (await _repository('1101').puzzles()).single;

    expect(puzzle.target, <int>[1, 1, 0, 1]);
    expect(puzzle.palette.single.rgb, 0xC8401F);
  });

  test('rejects a grid that does not match the dimensions', () async {
    await expectLater(_repository('11').puzzles(), throwsA(isA<AppFailure>()));
  });
}
