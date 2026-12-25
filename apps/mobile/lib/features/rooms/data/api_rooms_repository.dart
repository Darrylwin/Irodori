import 'package:dio/dio.dart';
import 'package:irodori/core/error/app_failure.dart';
import 'package:irodori/core/error/error_code.dart';
import 'package:irodori/core/network/api_guard.dart';
import 'package:irodori/core/network/auth_interceptor.dart';
import 'package:irodori/core/network/token_manager.dart';
import 'package:irodori/core/storage/token_store.dart';
import 'package:irodori/features/rooms/data/result_dto.dart';
import 'package:irodori/features/rooms/data/room_dto.dart';
import 'package:irodori/features/rooms/data/timelapse_parser.dart';
import 'package:irodori/features/rooms/domain/room.dart';
import 'package:irodori/features/rooms/domain/room_result.dart';
import 'package:irodori/features/rooms/domain/rooms_repository.dart';

/// Invite tokens come from links: anything else must not reach a path.
final RegExp _inviteToken = RegExp(r'^[A-Za-z0-9_-]+$');

final class ApiRoomsRepository implements RoomsRepository {
  ApiRoomsRepository({required this._client, required this._tokens});

  final Dio _client;
  final TokenManager _tokens;

  @override
  Future<JoinedRoom> create(String puzzleId) {
    return _join('/rooms', <String, String>{'puzzleId': puzzleId});
  }

  @override
  Future<JoinedRoom> joinByCode(String code) {
    return _join('/rooms/join', <String, String>{'code': code});
  }

  @override
  Future<JoinedRoom> rejoin(String roomId) {
    return _join('/rooms/$roomId/rejoin', null);
  }

  @override
  Future<RoomPage> mine({required bool closed, String? cursor}) {
    return guardApi(() async {
      final response = await _client.get<Object?>(
        '/rooms/mine',
        queryParameters: <String, String>{
          'status': closed ? 'closed' : 'active',
          'cursor': ?cursor,
        },
      );
      final Object? next = asJsonObject(response.data)['nextCursor'];
      return RoomPage(
        items: asJsonItems(response.data)
            .map((json) => RoomSummaryDto.fromJson(json).toDomain())
            .toList(),
        nextCursor: next is String ? next : null,
      );
    });
  }

  @override
  Future<Room> room(String roomId) {
    return guardApi(() async {
      final response = await _client.get<Object?>('/rooms/$roomId');
      return RoomDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }

  @override
  Future<RoomResult> result(String roomId) {
    return guardApi(() async {
      final response = await _client.get<Object?>('/rooms/$roomId/result');
      return RoomResultDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }

  @override
  Future<List<Map<int, int>>> timelapse(String roomId) {
    return guardApi(() async {
      final steps = <Map<int, int>>[];
      int? after = 0;
      while (after != null) {
        final response = await _client.get<Object?>(
          '/rooms/$roomId/timelapse',
          queryParameters: <String, String>{'afterSeq': '$after'},
        );
        final page = parseTimelapsePage(response.data, after: after);
        steps.addAll(page.steps);
        after = page.nextSeq;
      }
      return steps;
    });
  }

  @override
  Future<void> leave(String roomId) => _post('/rooms/$roomId/leave');

  @override
  Future<void> end(String roomId) => _post('/rooms/$roomId/end');

  @override
  Future<void> removeMember(String roomId, String participantId) {
    return _post('/rooms/$roomId/members/$participantId/remove');
  }

  @override
  Future<Invite> createInvite(String roomId) {
    return guardApi(() async {
      final response = await _client.post<Object?>(
        '/rooms/$roomId/invites',
        data: <String, Object?>{},
      );
      return InviteDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }

  @override
  Future<List<Invite>> invites(String roomId) {
    return guardApi(() async {
      final response = await _client.get<Object?>('/rooms/$roomId/invites');
      return asJsonItems(response.data)
          .map((json) => InviteDto.fromJson(json).toDomain())
          .toList();
    });
  }

  @override
  Future<void> revokeInvite(String roomId, String inviteId) {
    return guardApi(() async {
      await _client.delete<Object?>('/rooms/$roomId/invites/$inviteId');
    });
  }

  @override
  Future<InvitePreview> previewInvite(String token) {
    return guardApi(() async {
      final response = await _client.get<Object?>(
        '/invites/${_checked(token)}',
        options: Options(extra: AuthInterceptor.anonymous),
      );
      return InvitePreviewDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }

  @override
  Future<JoinedRoom> acceptInvite(String token, {String? displayName}) {
    return guardApi(() async {
      final response = await _client.post<Object?>(
        '/invites/${_checked(token)}/accept',
        data: <String, String>{'displayName': ?displayName},
      );
      final json = asJsonObject(response.data);
      final joined = JoinedRoomDto.fromJson(json).toDomain();
      final Object? auth = json['auth'];
      if (auth != null) {
        await _tokens.save(SessionTokens.fromJson(auth));
      }
      return joined;
    });
  }

  String _checked(String token) {
    if (_inviteToken.hasMatch(token)) {
      return token;
    }
    throw const AppFailure(ErrorCode.inviteInvalid);
  }

  Future<JoinedRoom> _join(String path, Map<String, String>? body) {
    return guardApi(() async {
      final response = await _client.post<Object?>(path, data: body);
      return JoinedRoomDto.fromJson(asJsonObject(response.data)).toDomain();
    });
  }

  Future<void> _post(String path) {
    return guardApi(() async {
      await _client.post<Object?>(path);
    });
  }
}
