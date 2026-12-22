import 'package:dio/dio.dart';
import 'package:irodori/core/network/api_guard.dart';
import 'package:irodori/features/catalog/data/puzzle_dto.dart';
import 'package:irodori/features/catalog/domain/catalog_repository.dart';
import 'package:irodori/features/catalog/domain/puzzle.dart';

final class ApiCatalogRepository implements CatalogRepository {
  const ApiCatalogRepository(this._client);

  final Dio _client;

  @override
  Future<List<Puzzle>> puzzles() {
    return guardApi(() async {
      final response = await _client.get<Object?>('/puzzles');
      return asJsonItems(response.data)
          .map((json) => PuzzleDto.fromJson(json).toDomain())
          .toList();
    });
  }

  @override
  Future<Puzzle> puzzle(String id) {
    return guardApi(() async {
      final response = await _client.get<Object?>('/puzzles/$id');
      return PuzzleDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }
}
