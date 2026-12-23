import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/features/game/data/realtime_protocol.dart';
import 'package:irodori/features/game/domain/game_room.dart';

Map<String, dynamic> _object(Object? value) => value! as Map<String, dynamic>;

List<Map<String, dynamic>> _list(Object? value) =>
    (value! as List<dynamic>).map(_object).toList();

void main() {
  final fixtures = _object(
    jsonDecode(
      File('../../contracts/fixtures/realtime.json').readAsStringSync(),
    ),
  );
  final commands = _object(fixtures['commands']);
  final acks = _object(fixtures['acks']);
  final messages = _object(fixtures['messages']);

  List<Map<String, dynamic>> valid(String name) =>
      _list(_object(commands[name])['valid']);

  test('builds the valid commands', () {
    for (final sample in valid('room.join')) {
      expect(
        RealtimeCommands.join(
          sample['roomId'] as String,
          lastSeq: sample['lastSeq'] as int?,
          epoch: sample['epoch'] as int?,
        ),
        sample,
      );
    }
    for (final sample in valid('cells.paint')) {
      final cells = <int, int>{
        for (final Object? cell in sample['cells'] as List<dynamic>)
          (cell! as List<dynamic>)[0] as int: (cell as List<dynamic>)[1] as int,
      };
      expect(
        RealtimeCommands.paint(
          sample['opId'] as String,
          sample['actionId'] as String,
          cells,
        ),
        sample,
      );
    }
    for (final sample in valid('action.undo')) {
      expect(RealtimeCommands.undo(sample['opId'] as String), sample);
    }
    for (final sample in valid('cursor.move')) {
      expect(RealtimeCommands.cursor(sample['i'] as int?), sample);
    }
  });

  test('reads every acknowledgement', () {
    for (final sample in _list(acks['room.join'])) {
      if (sample['ok'] == true) {
        expect(RealtimeParser.join(sample).seq, sample['seq']);
      } else {
        expect(() => RealtimeParser.join(sample), throwsA(isA<AppFailure>()));
      }
    }
    for (final name in <String>['cells.paint', 'action.undo']) {
      for (final sample in _list(acks[name])) {
        if (sample['ok'] == true) {
          expect(RealtimeParser.sequence(sample), sample['seq']);
        } else {
          expect(
            () => RealtimeParser.sequence(sample),
            throwsA(isA<AppFailure>()),
          );
        }
      }
    }
  });

  test('reads every broadcast message', () {
    final events = _list(messages['evt']).map(RealtimeParser.event).toList();
    expect(events.first.event.cells, <int, int>{5: 2, 6: 1});
    expect(events.last.change, isA<RoomClosed>());
    for (final sample in _list(messages['presence'])) {
      expect(RealtimeParser.presence(sample), isNotEmpty);
    }
    for (final sample in _list(messages['cursor'])) {
      expect(RealtimeParser.cursor(sample).index, sample['i']);
    }
  });
}
