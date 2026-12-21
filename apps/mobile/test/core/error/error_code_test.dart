import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';

void main() {
  group('ErrorCode', () {
    test('knows every code listed in the protocol', () {
      const serverCodes = <String>[
        'VALIDATION_FAILED',
        'UNSUPPORTED_VERSION',
        'UNAUTHENTICATED',
        'INVALID_CREDENTIALS',
        'FORBIDDEN',
        'NOT_A_MEMBER',
        'REMOVED_FROM_ROOM',
        'NOT_FOUND',
        'CODE_INVALID',
        'EMAIL_TAKEN',
        'ROOM_FULL',
        'ROOM_CLOSED',
        'ROOM_NOT_CLOSED',
        'TOO_MANY_ROOMS',
        'INVITE_INVALID',
        'JOURNAL_PURGED',
        'RATE_LIMITED',
        'INTERNAL',
        'CELL_NOT_PAINTABLE',
        'NOTHING_TO_UNDO',
        'STALE_EPOCH',
        'NOT_JOINED',
      ];
      for (final wire in serverCodes) {
        final code = ErrorCode.fromWire(wire);
        expect(code, isNot(ErrorCode.unknown), reason: wire);
        expect(code.wire, wire);
      }
    });

    test('maps a code it does not know to unknown', () {
      expect(ErrorCode.fromWire('SOMETHING_NEW'), ErrorCode.unknown);
    });

    test('has unique wire values', () {
      final wires = ErrorCode.values.map((code) => code.wire).toSet();
      expect(wires, hasLength(ErrorCode.values.length));
    });
  });

  group('AppFailure', () {
    test('describes itself with its code and message', () {
      const failure = AppFailure(ErrorCode.roomFull, message: 'no seat');
      expect(failure.toString(), 'AppFailure(ROOM_FULL: no seat)');
    });

    test('omits the message when there is none', () {
      const failure = AppFailure(ErrorCode.internal);
      expect(failure.toString(), 'AppFailure(INTERNAL)');
    });
  });
}
