import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:irodori/features/session/domain/user.dart';

part 'auth_dto.freezed.dart';
part 'auth_dto.g.dart';

@freezed
abstract class UserDto with _$UserDto {
  const factory UserDto({
    required String id,
    required String kind,
    required String displayName,
    String? email,
  }) = _UserDto;

  const UserDto._();

  factory UserDto.fromJson(Map<String, dynamic> json) =>
      _$UserDtoFromJson(json);

  User toDomain() => User(
    id: id,
    kind: switch (kind) {
      'GUEST' => UserKind.guest,
      'ACCOUNT' => UserKind.account,
      _ => throw FormatException('unknown user kind', kind),
    },
    displayName: displayName,
    email: email,
  );
}

/// The tokens of the same body are read by `SessionTokens.fromJson`.
@freezed
abstract class AuthResponseDto with _$AuthResponseDto {
  const factory AuthResponseDto({required UserDto user}) = _AuthResponseDto;

  factory AuthResponseDto.fromJson(Map<String, dynamic> json) =>
      _$AuthResponseDtoFromJson(json);
}
