import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/config/app_config.dart';

void main() {
  group('AppConfig.parse', () {
    test('derives the REST and real time endpoints', () {
      final config = AppConfig.parse('http://localhost:3000');
      expect(config.restBaseUri.toString(), 'http://localhost:3000/v1');
      expect(config.playUri.toString(), 'http://localhost:3000/play');
    });

    test('ignores a trailing slash', () {
      final config = AppConfig.parse('http://localhost:3000/');
      expect(config.apiBaseUri.toString(), 'http://localhost:3000');
    });

    test('accepts https without a port', () {
      final config = AppConfig.parse('https://api.example.test');
      expect(config.restBaseUri.toString(), 'https://api.example.test/v1');
    });

    test('refuses cleartext when https is required', () {
      expect(
        () => AppConfig.parse('http://api.example.test', requireHttps: true),
        throwsFormatException,
      );
    });

    test('accepts https when it is required', () {
      final config = AppConfig.parse(
        'https://api.example.test',
        requireHttps: true,
      );
      expect(config.apiBaseUri.scheme, 'https');
    });

    test('rejects malformed values', () {
      const rejected = <String>[
        '',
        'localhost:3000',
        'ftp://host',
        'http://host/api',
        'http://host?x=1',
        'http://host#fragment',
        'http:///path',
      ];
      for (final raw in rejected) {
        expect(
          () => AppConfig.parse(raw),
          throwsFormatException,
          reason: 'value: "$raw"',
        );
      }
    });
  });
}
