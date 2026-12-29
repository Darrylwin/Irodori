import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:irodori/app/app.dart';
import 'package:irodori/app/di/app_dependencies.dart';
import 'package:irodori/features/game/presentation/game_screen.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:material_ui/material_ui.dart'
    show FilledButton, Text, TextFormField;
import 'package:mocktail/mocktail.dart';

import '../support/fake_repositories.dart';
import '../support/fake_session_repository.dart';

const JoinedRoom _joined = JoinedRoom(
  participantId: 'm1',
  room: Room(
    id: 'r1',
    code: 'AB3D9Z',
    status: RoomStatus.active,
    puzzleId: 'p1',
    maxPlayers: 5,
    correctCells: 0,
    paintableCells: 4,
    members: <Participant>[],
  ),
);

void main() {
  testWidgets('takes a visitor from an invite link into the room', (
    tester,
  ) async {
    final session = FakeSessionRepository();
    final rooms = emptyRoomsRepository();
    when(() => rooms.previewInvite('abc')).thenAnswer(
      (_) async => const InvitePreview(
        puzzleTitle: 'Heart',
        memberCount: 1,
        maxPlayers: 5,
        status: RoomStatus.active,
      ),
    );
    when(
      () => rooms.acceptInvite('abc', displayName: any(named: 'displayName')),
    ).thenAnswer((_) async {
      session.restored = maya;
      return _joined;
    });
    when(() => rooms.rejoin('r1')).thenAnswer((_) async => _joined);
    final links = StreamController<Uri>();
    addTearDown(links.close);

    await tester.pumpWidget(
      App(
        dependencies: AppDependencies(
          sessionRepository: session,
          catalogRepository: EmptyCatalogRepository(),
          roomsRepository: rooms,
          gameSessionFactory: (_, _) => throw StateError('not used'),
          links: links.stream,
        ),
      ),
    );
    await tester.pumpAndSettle();
    links.add(Uri.parse('irodori://i/abc'));
    await tester.pumpAndSettle();
    expect(find.text('Heart'), findsOneWidget);

    await tester.enterText(find.byType(TextFormField), 'Maya');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();

    final visible = tester
        .widgetList<Text>(find.byType(Text))
        .map((text) => text.data)
        .join(' | ');
    expect(find.byType(GameScreen), findsOneWidget, reason: visible);
  });
}
