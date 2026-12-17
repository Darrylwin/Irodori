export interface UserDto {
  id: string;
  kind: 'GUEST' | 'ACCOUNT';
  displayName: string;
  email: string | null;
}

export interface AuthResponse {
  user: UserDto;
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
}
