export const repositoryUrl = 'https://github.com/Darrylwin/Irodori';

export const releasesUrl = `${repositoryUrl}/releases`;

export function sourceUrl(path: string): string {
  return `${repositoryUrl}/blob/main/${path}`;
}
