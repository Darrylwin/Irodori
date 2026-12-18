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

export interface PaletteColorDto {
  number: number;
  hex: string;
  label: string | null;
}

export interface PuzzleDto {
  id: string;
  slug: string;
  version: number;
  title: string;
  description: string | null;
  tags: string[];
  difficulty: number;
  width: number;
  height: number;
  colorCount: number;
  paintableCells: number;
  palette: PaletteColorDto[];
  /** Target grid in the grid codec: width * height characters. */
  targetGrid: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string | null;
  attribution: string | null;
}
