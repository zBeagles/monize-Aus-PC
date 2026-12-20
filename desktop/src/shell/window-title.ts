/**
 * The main window's title bar text: the page title with the app version after
 * it, so the running version is visible without opening About.
 */
export function windowTitleWithVersion(
  pageTitle: string,
  version: string,
): string {
  const title = pageTitle.trim();
  return version ? `${title} v${version}` : title;
}
