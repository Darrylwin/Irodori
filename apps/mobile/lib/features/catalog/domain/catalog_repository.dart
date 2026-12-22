import 'package:irodori/features/catalog/domain/puzzle.dart';

/// Failures are `AppFailure`.
abstract interface class CatalogRepository {
  Future<List<Puzzle>> puzzles();

  Future<Puzzle> puzzle(String id);
}
