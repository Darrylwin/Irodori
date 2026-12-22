import 'package:dio/dio.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/network/api_failure.dart';

/// Runs a REST call and its parsing, so that only [AppFailure] escapes.
Future<T> guardApi<T>(Future<T> Function() call) async {
  try {
    return await call();
  } on AppFailure {
    rethrow;
  } on DioException catch (error) {
    throw failureFromDio(error);
  } on Exception catch (error) {
    // Only the type: the content of a response may hold tokens.
    throw AppFailure(ErrorCode.unknown, message: '${error.runtimeType}');
  }
}

Map<String, dynamic> asJsonObject(Object? value) {
  if (value is Map<String, dynamic>) {
    return value;
  }
  throw const FormatException('expected a JSON object');
}

/// The objects under the `items` key of a list response.
List<Map<String, dynamic>> asJsonItems(Object? value) {
  final Object? items = asJsonObject(value)['items'];
  if (items is List<dynamic>) {
    return items.map(asJsonObject).toList();
  }
  throw const FormatException('expected a list of items');
}
