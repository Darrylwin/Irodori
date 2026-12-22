import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/presentation/room_cubit.dart';
import 'package:mocktail/mocktail.dart';

import '../../../support/fake_repositories.dart';

const JoinedRoom _hosted = JoinedRoom(
  participantId: 'm1',
  room: Room(
    id: 'r1',
    code: 'AB3D9Z',
    status: RoomStatus.active,
    puzzleId: 'p1',
    maxPlayers: 5,
    correctCells: 0,
    paintableCells: 4,
    members: <Participant>[
      Participant(
        id: 'm1',
        displayName: 'Maya',
        colorSlot: 0,
        isBot: false,
        isHost: true,
      ),
    ],
  ),
);

MockRoomsRepository _rooms() {
  final rooms = MockRoomsRepository();
  when(() => rooms.rejoin('r1')).thenAnswer((_) async => _hosted);
  when(() => rooms.invites('r1')).thenAnswer((_) async => <Invite>[]);
  return rooms;
}

void main() {
  test('does not rejoin after leaving', () async {
    final rooms = _rooms();
    when(() => rooms.leave('r1')).thenAnswer((_) async {});
    final cubit = RoomCubit(rooms, 'r1');
    addTearDown(cubit.close);

    await cubit.load();
    expect(await cubit.leave(), isTrue);

    verify(() => rooms.rejoin('r1')).called(1);
  });

  test('keeps the room on screen when an action fails', () async {
    final rooms = _rooms();
    when(() => rooms.end('r1')).thenThrow(const AppFailure(ErrorCode.network));
    final cubit = RoomCubit(rooms, 'r1');
    addTearDown(cubit.close);

    await cubit.load();
    expect(await cubit.end(), isFalse);

    expect(cubit.state.data?.isHost, isTrue);
    expect(cubit.state.failure?.code, ErrorCode.network);
  });
}
