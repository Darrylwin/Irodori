import 'package:dio/dio.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';

/// Turns a transport or server error into the failure the UI understands.
AppFailure failureFromDio(DioException error) {
  final Object? body = error.response?.data;
  if (body case {'error': final Map<String, dynamic> details}) {
    if (details case {'code': final String code}) {
      final Object? message = details['message'];
      final seconds = int.tryParse(
        error.response?.headers.value('retry-after') ?? '',
      );
      return AppFailure(
        ErrorCode.fromWire(code),
        message: message is String ? message : null,
        retryAfter: seconds == null ? null : Duration(seconds: seconds),
      );
    }
  }
  return AppFailure(switch (error.type) {
    DioExceptionType.connectionTimeout ||
    DioExceptionType.sendTimeout ||
    DioExceptionType.receiveTimeout => ErrorCode.timeout,
    DioExceptionType.connectionError ||
    DioExceptionType.badCertificate => ErrorCode.network,
    _ => ErrorCode.unknown,
  });
}
