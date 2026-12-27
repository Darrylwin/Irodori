import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/observability/crash_reporting.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

void main() {
  test('hides invite tokens, session tokens and addresses', () {
    expect(
      redact('GET http://host/v1/invites/aB3_-x/accept'),
      'GET http://host/v1/invites/[redacted]/accept',
    );
    expect(redact('irodori://i/aB3_-x'), 'irodori://i/[redacted]');
    expect(redact('Bearer eyJhbGci.eyJzdWIi.c2ln'), 'Bearer [redacted]');
    expect(
      redact('{"refreshToken":"abc_123"}'),
      '{"refreshToken":"[redacted]"}',
    );
    expect(redact('for maya@example.test'), 'for [redacted]');
  });

  test('keeps a harmless text', () {
    const text = 'Bad state: no element in api/puzzles';

    expect(redact(text), text);
  });

  test('cleans exceptions and breadcrumbs of an event', () {
    final event = SentryEvent(
      exceptions: <SentryException>[
        SentryException(type: 'StateError', value: 'irodori://i/secret'),
      ],
      breadcrumbs: <Breadcrumb>[
        Breadcrumb(
          message: '/i/secret',
          data: <String, dynamic>{'url': '/invites/secret', 'status': 410},
        ),
      ],
    );

    final cleaned = redactEvent(event);

    expect(cleaned.exceptions?.single.value, 'irodori://i/[redacted]');
    expect(cleaned.breadcrumbs?.single.message, '/i/[redacted]');
    expect(cleaned.breadcrumbs?.single.data, <String, dynamic>{
      'url': '/invites/[redacted]',
      'status': 410,
    });
  });
}
