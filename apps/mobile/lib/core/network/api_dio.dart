import 'package:dio/dio.dart';

const Duration _timeout = Duration(seconds: 10);

/// A Dio client for the REST API, with bounded waits.
Dio createApiDio(Uri baseUri) {
  return Dio(
    BaseOptions(
      baseUrl: baseUri.toString(),
      connectTimeout: _timeout,
      sendTimeout: _timeout,
      receiveTimeout: _timeout,
    ),
  );
}
