/**
 * Self-hosted Plane: the address is configured in the popup and kept in
 * extension storage, so the background and content scripts can read it too.
 */

export const SELF_HOSTED_PLANE_URL_KEY = "self_hosted_plane_url";

/**
 * Reduces a URL typed by the user to its origin, e.g.
 * "https://plane.example.com/acme/" -> "https://plane.example.com".
 * Returns null if it is not an http(s) URL. The scheme is required: guessing
 * https for an http-only instance would never match the page's origin.
 */
export function normalizePlaneUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const url = new URL(trimmed);
    if (!url.hostname) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/** The configured origin, or an empty string if none is set */
export async function getSelfHostedPlaneOrigin(): Promise<string> {
  const result = await browser.storage.local.get<{
    [SELF_HOSTED_PLANE_URL_KEY]?: string;
  }>([SELF_HOSTED_PLANE_URL_KEY]);
  return result[SELF_HOSTED_PLANE_URL_KEY] || "";
}

export async function setSelfHostedPlaneOrigin(origin: string): Promise<void> {
  if (origin) {
    await browser.storage.local.set({ [SELF_HOSTED_PLANE_URL_KEY]: origin });
  } else {
    await browser.storage.local.remove(SELF_HOSTED_PLANE_URL_KEY);
  }
}

/**
 * Match pattern for the content script. Firefox rejects ports in match
 * patterns, so the pattern covers the host and the content script compares
 * the full origin itself.
 */
export function planeMatchPattern(origin: string): string {
  return `*://${new URL(origin).hostname}/*`;
}
