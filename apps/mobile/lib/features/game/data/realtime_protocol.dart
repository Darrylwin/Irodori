import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/grid_codec.dart';
import 'package:irodori/features/game/data/realtime_client.dart';
import 'package:irodori/features/game/domain/game_room.dart';
import 'package:irodori/features/game/domain/game_state.dart';
import 'package:irodori/features/rooms/domain/room.dart';

/// Payloads sent to the server.
abstract final class RealtimeCommands {
  static const int _version = 1;

  static Map<String, Object?> join(String roomId, {int? lastSeq, int? epoch}) =>
      <String, Object?>{
        'v': _version,
        'roomId': roomId,
        'lastSeq': ?lastSeq,
        'epoch': ?epoch,
      };

  static Map<String, Object?> paint(
    String opId,
    String actionId,
    Map<int, int> cells,
  ) => <String, Object?>{
    'v': _version,
    'opId': opId,
    'actionId': actionId,
    'cells': <List<int>>[
      for (final cell in cells.entries) <int>[cell.key, cell.value],
    ],
  };

  static Map<String, Object?> undo(String opId) => <String, Object?>{
    'v': _version,
    'opId': opId,
  };

  static Map<String, Object?> cursor(int? index) => <String, Object?>{
    'v': _version,
    'i': index,
  };
}

/// Validates what the server sends.
abstract final class RealtimeParser {
  static Map<String, dynamic> acknowledgement(Object? raw) {
    if (raw case final Map<String, dynamic> json) {
      if (json['ok'] == true) {
        return json;
      }
      if (json case {'ok': false, 'code': final String code}) {
        throw AppFailure(ErrorCode.fromWire(code));
      }
    }
    throw const FormatException('invalid acknowledgement');
  }

  static int? sequence(Object? raw) {
    if (acknowledgement(raw) case {'seq': final int? seq}) {
      return seq;
    }
    throw const FormatException('acknowledgement without seq');
  }

  static JoinAnswer join(Object? raw) {
    final json = acknowledgement(raw);
    if (json case {
      'participantId': final String participantId,
      'epoch': final int epoch,
      'seq': final int seq,
      'mode': final String mode,
      'room': {'members': final List<dynamic> members},
      'present': final List<dynamic> present,
    }) {
      final Object? grid = json['grid'];
      final Object? events = json['events'];
      if (mode == 'full' && grid is String) {
        return JoinAnswer(
          participantId: participantId,
          epoch: epoch,
          seq: seq,
          members: members.map(_member).toList(),
          present: present.cast<String>().toSet(),
          grid: GridCodec.decode(grid),
        );
      }
      if (mode == 'delta' && events is List<dynamic>) {
        return JoinAnswer(
          participantId: participantId,
          epoch: epoch,
          seq: seq,
          members: members.map(_member).toList(),
          present: present.cast<String>().toSet(),
          events: events.map((item) => event(item).event).toList(),
        );
      }
    }
    throw const FormatException('invalid join answer');
  }

  static EventMessage event(Object? raw) {
    if (raw case {
      'type': final String type,
      'seq': final int seq,
      'epoch': final int epoch,
      'participantId': final String? participantId,
      'payload': final Map<String, dynamic> payload,
    }) {
      final drawing = type == 'cells.painted' || type == 'action.undone';
      return EventMessage(
        GameEvent(
          seq: seq,
          epoch: epoch,
          cells: drawing ? _cells(payload['cells']) : const <int, int>{},
        ),
        _change(type, participantId, payload),
      );
    }
    throw const FormatException('invalid event');
  }

  static Set<String> presence(Object? raw) {
    if (raw case {'present': final List<dynamic> present}) {
      return present.cast<String>().toSet();
    }
    throw const FormatException('invalid presence');
  }

  static CursorPosition cursor(Object? raw) {
    if (raw case {
      'participantId': final String participantId,
      'i': final int? index,
    }) {
      return CursorPosition(participantId, index);
    }
    throw const FormatException('invalid cursor');
  }

  static RoomChange? _change(
    String type,
    String? participantId,
    Map<String, dynamic> payload,
  ) {
    return switch (type) {
      'room.completed' => const RoomClosed(RoomStatus.completed),
      'room.ended' => const RoomClosed(RoomStatus.ended),
      'room.expired' => const RoomClosed(RoomStatus.expired),
      _ when participantId == null => null,
      'member.joined' => MemberJoined(
        _member(<String, dynamic>{
          ...payload,
          'id': participantId,
          'role': 'PLAYER',
        }),
      ),
      'member.left' || 'member.removed' => MemberGone(participantId),
      'host.changed' => HostChanged(participantId),
      _ => null,
    };
  }

  static Participant _member(Object? raw) {
    if (raw case {
      'id': final String id,
      'kind': final String kind,
      'role': final String role,
      'displayName': final String displayName,
      'colorSlot': final int colorSlot,
    }) {
      return Participant(
        id: id,
        displayName: displayName,
        colorSlot: colorSlot,
        isBot: kind == 'BOT',
        isHost: role == 'HOST',
      );
    }
    throw const FormatException('invalid member');
  }

  static Map<int, int> _cells(Object? raw) {
    if (raw is! List<dynamic>) {
      throw const FormatException('invalid cells');
    }
    final cells = <int, int>{};
    for (final Object? item in raw) {
      if (item case [final int index, final int color] when index >= 0) {
        cells[index] = color;
      } else {
        throw const FormatException('invalid cell');
      }
    }
    return cells;
  }
}
