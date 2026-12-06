/**
 * Builds the absolute page URL for the given path.
 *
 * @deprecated Use `useAbsoluteUrl` composable instead.
 */
export function getAbsoluteUrl(fullPath: string, baseUrl: string = ''): string {
  return baseUrl + fullPath;
}
