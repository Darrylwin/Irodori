export const repository = 'Darrylwin/Irodori';

export const repositoryUrl = `https://github.com/${repository}`;

/** The releases page, searched for the mobile ones. */
export const mobileReleasesUrl = `${repositoryUrl}/releases?q=mobile&expanded=true`;

export function sourceUrl(path: string): string {
  return `${repositoryUrl}/blob/main/${path}`;
}
