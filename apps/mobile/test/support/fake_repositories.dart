import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';
import 'package:mocktail/mocktail.dart';

final class EmptyCatalogRepository implements CatalogRepository {
  @override
  Future<List<Puzzle>> puzzles() async => const <Puzzle>[];

  @override
  Future<Puzzle> puzzle(String id) =>
      Future<Puzzle>.error(const AppFailure(ErrorCode.notFound));
}

class MockRoomsRepository extends Mock implements RoomsRepository {}

MockRoomsRepository emptyRoomsRepository() {
  final rooms = MockRoomsRepository();
  when(() => rooms.mine(closed: any(named: 'closed')))
      .thenAnswer((_) async => const RoomPage(items: <RoomSummary>[]));
  return rooms;
}
