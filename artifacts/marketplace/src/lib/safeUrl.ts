/**
 * Returns a safe href for dealer-controlled URLs (CTA buttons, social links).
 * Allows http(s), mailto, tel, internal relative paths and anchors.
 * Bare domains ("example.com") are upgraded to https.
 * Unsafe schemes (javascript:, data:, vbscript:, …) return undefined so the
 * anchor renders inert instead of executing script in the visitor's origin.
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const u = String(url).trim();
  if (!u) return undefined;
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  if (u.startsWith('/') || u.startsWith('#')) return u;
  // reject anything else with an explicit scheme (javascript:, data:, etc.)
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return undefined;
  // bare domain like "example.com/page"
  if (/^[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(u)) return `https://${u}`;
  return undefined;
}
