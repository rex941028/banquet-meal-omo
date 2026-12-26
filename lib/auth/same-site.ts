// A host that cannot exist: a path that leaves it would leave this site too.
const HERE = 'http://here.invalid';

/**
 * `path` when it stays on this site, otherwise `fallback`. It is resolved the way a browser
 * does it (tabs and line breaks dropped, "\" read as "/", dots collapsed), because
 * "/\t/evil.example" passes for a path of ours but takes the visitor to evil.example.
 */
export function sameSitePath(path: string | null | undefined, fallback: string): string {
  if (!path?.startsWith('/')) return fallback;
  try {
    const url = new URL(path, HERE);
    if (url.origin !== HERE || url.pathname.startsWith('//')) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
