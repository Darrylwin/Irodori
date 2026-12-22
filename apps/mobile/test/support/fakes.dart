import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:irodori/core/storage/token_store.dart';

typedef Reply = ({int status, Object? body});

final class FakeServer implements HttpClientAdapter {
  FakeServer(this.handler);

  final Reply Function(RequestOptions request) handler;
  final List<String> paths = <String>[];

  Dio client() =>
      Dio(BaseOptions(baseUrl: 'http://server.test/v1'))
        ..httpClientAdapter = this;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.path);
    final reply = handler(options);
    return ResponseBody.fromString(
      jsonEncode(reply.body),
      reply.status,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>[Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

final class MemoryTokenStore implements TokenStore {
  MemoryTokenStore([this.tokens]);

  SessionTokens? tokens;

  @override
  Future<SessionTokens?> read() async => tokens;

  @override
  Future<void> write(SessionTokens tokens) async => this.tokens = tokens;

  @override
  Future<void> clear() async => tokens = null;
}

Reply errorReply(int status, String code) => (
  status: status,
  body: <String, Object?>{
    'error': <String, Object?>{'code': code, 'message': code},
  },
);
