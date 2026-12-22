import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/grid_codec.dart';

void main() {
  final fixtures = jsonDecode(
    File('../../contracts/fixtures/grid-codec.json').readAsStringSync(),
  ) as Map<String, dynamic>;

  test('decodes and encodes the shared cases', () {
    for (final Object? item in fixtures['valid'] as List<dynamic>) {
      final sample = item! as Map<String, dynamic>;
      final text = sample['text'] as String;
      final values = (sample['values'] as List<dynamic>).cast<int>();
      expect(GridCodec.decode(text), values, reason: '${sample['name']}');
      expect(GridCodec.encode(values), text, reason: '${sample['name']}');
    }
  });

  test('rejects the shared invalid texts', () {
    for (final Object? text in fixtures['invalidTexts'] as List<dynamic>) {
      expect(
        () => GridCodec.decode(text! as String),
        throwsFormatException,
        reason: '$text',
      );
    }
  });

  test('rejects a value outside the alphabet', () {
    expect(() => GridCodec.encode(<int>[36]), throwsRangeError);
  });
}
