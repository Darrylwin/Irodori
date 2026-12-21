import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import 'import_rules.dart';

List<String> _scanLib() {
  final violations = <String>[];
  for (final entity in Directory('lib').listSync(recursive: true)) {
    if (entity is! File || !entity.path.endsWith('.dart')) {
      continue;
    }
    final normalized = entity.path.replaceAll(r'\', '/');
    final relative = normalized.substring(normalized.indexOf('lib/') + 4);
    final generated =
        relative.endsWith('.g.dart') ||
        relative.endsWith('.freezed.dart') ||
        relative.startsWith('l10n/');
    if (generated) {
      continue;
    }
    violations.addAll(violationsIn(relative, entity.readAsStringSync()));
  }
  return violations;
}

String _import(String uri) => "import '$uri';";

void main() {
  test('every source file under lib respects the layer rules', () {
    final violations = _scanLib();
    expect(violations, isEmpty, reason: violations.join('\n'));
  });

  group('rule engine', () {
    test('rejects Flutter in domain code', () {
      expect(
        violationsIn(
          'features/game/domain/state.dart',
          _import('package:flutter/widgets.dart'),
        ),
        hasLength(1),
      );
    });

    test('rejects dart:io in domain code', () {
      expect(
        violationsIn('features/game/domain/state.dart', _import('dart:io')),
        hasLength(1),
      );
    });

    test('rejects domain code that reaches the data layer', () {
      expect(
        violationsIn(
          'features/game/domain/state.dart',
          _import('package:irodori/features/game/data/dto.dart'),
        ),
        hasLength(1),
      );
    });

    test('rejects an I/O package in presentation code', () {
      expect(
        violationsIn(
          'features/rooms/presentation/rooms_cubit.dart',
          _import('package:dio/dio.dart'),
        ),
        hasLength(1),
      );
    });

    test('rejects presentation code that imports its own data layer', () {
      expect(
        violationsIn(
          'features/rooms/presentation/rooms_cubit.dart',
          _import('package:irodori/features/rooms/data/rooms_dto.dart'),
        ),
        hasLength(1),
      );
    });

    test('rejects the presentation layer of another feature', () {
      expect(
        violationsIn(
          'features/rooms/presentation/rooms_screen.dart',
          _import(
            'package:irodori/features/game/presentation/game_screen.dart',
          ),
        ),
        hasLength(1),
      );
    });

    test('accepts the domain layer of another feature', () {
      expect(
        violationsIn(
          'features/rooms/presentation/rooms_screen.dart',
          _import('package:irodori/features/session/domain/user.dart'),
        ),
        isEmpty,
      );
    });

    test('accepts the data layer from the application layer of a feature', () {
      expect(
        violationsIn(
          'features/game/application/game_session.dart',
          _import('package:irodori/features/game/data/realtime_client.dart'),
        ),
        isEmpty,
      );
    });

    test('rejects core code that imports a feature', () {
      expect(
        violationsIn(
          'core/network/client.dart',
          _import('package:irodori/features/session/domain/user.dart'),
        ),
        hasLength(1),
      );
    });

    test('rejects relative imports', () {
      expect(
        violationsIn('core/config/a.dart', _import('b.dart')),
        hasLength(1),
      );
    });

    test('accepts any import from the app layer', () {
      expect(
        violationsIn(
          'app/di/app_dependencies.dart',
          '${_import('package:irodori/features/game/data/realtime_client.dart')}\n'
              '${_import('package:dio/dio.dart')}',
        ),
        isEmpty,
      );
    });
  });
}
