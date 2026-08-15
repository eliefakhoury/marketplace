/**
 * seo-bot-plugin — server-side Open Graph rendering for social crawlers.
 *
 * Social preview bots (WhatsApp, Facebook, Twitter/X, LinkedIn, Telegram,
 * Discord, Slack, iMessage…) do NOT execute JavaScript, so they normally see
 * only the generic index.html head. This plugin intercepts their requests to
 * dealer storefront URLs and answers with a tiny static HTML document whose
 * <head> carries the dealer-specific Open Graph / Twitter tags.
 *
 * Real browsers never match the bot regex and fall through to the normal SPA
 * (dev server and `vite preview` alike — the plugin hooks both).
 *
 * Data is fetched from the same-origin public API (`/api/dealers/:idOrSlug`),
 * which the platform routes to the api-server in both dev and production, so
 * no direct DB access or extra service wiring is needed here.
 */
import type { Plugin, Connect } from 'vite';
import type { ServerResponse } from 'node:http';

// UA fragments of link-preview / social crawlers. Deliberately excludes
// Googlebot: Google renders JS and sees the full client-side tags; serving it
// a stripped page invites cloaking heuristics for no benefit.
const BOT_RE =
  /whatsapp|facebookexternalhit|facebookcatalog|twitterbot|linkedinbot|telegrambot|discordbot|slackbot|pinterest(bot)?|redditbot|skypeuripreview|vkshare|applebot|snapchat|viber|line-poker|embedly|quora link preview|outbrain|bitlybot|nuzzel|xing-contenttabreceiver/i;

// /dealers/<slug-or-id>/storefront — optionally behind a base path
const STOREFRONT_RE = /\/dealers\/([A-Za-z0-9-]+)\/storefront\/?$/;

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Fixed origins — never derived from request headers (SSRF / cache-poisoning
// safety). In production the site lives at the canonical domain; in dev the
// local platform proxy fronts both the SPA and the API.
const IS_PROD = process.env.NODE_ENV === 'production';
// In a Replit deployment, REPLIT_DOMAINS holds the production domain(s).
// Resolved once at startup from the environment — never from request headers.
const PROD_DOMAIN = (process.env.REPLIT_DOMAINS ?? '').split(',')[0]?.trim();
const CANONICAL_ORIGIN = IS_PROD
  ? (PROD_DOMAIN ? `https://${PROD_DOMAIN}` : 'https://automoto.ci')
  : 'http://127.0.0.1:80';
const API_ORIGIN = CANONICAL_ORIGIN;

function absolutize(url: string | null | undefined, origin: string): string | undefined {
  if (!url) return undefined;
  return /^https?:\/\//i.test(url) ? url : `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
}

async function renderBotHtml(idOrSlug: string): Promise<string | null> {
  const origin = CANONICAL_ORIGIN;
  let d: any = null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(`${API_ORIGIN}/api/dealers/${encodeURIComponent(idOrSlug)}`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (r.status === 404) return null; // unknown dealer → let the SPA 404 UI handle it
    if (r.ok) d = await r.json();
  } catch { /* fall through to SPA */ }
  if (!d?.name) return null;

  const slug = d.slug ?? idOrSlug;
  const url = `${origin}/dealers/${slug}/storefront`;
  const title = `${d.name} — Vitrine AutoMoto`;
  const description: string =
    (d.description && String(d.description).slice(0, 300)) ||
    `Découvrez les véhicules de ${d.name}${d.city ? ` à ${d.city}` : ''} sur AutoMoto.`;
  const cover = Array.isArray(d.coverPhotos) && d.coverPhotos.length ? d.coverPhotos[0] : d.coverUrl;
  const image = absolutize(cover, origin) ?? absolutize(d.logoUrl, origin);

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${esc(url)}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="AutoMoto" />
<meta property="og:url" content="${esc(url)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
${image ? `<meta property="og:image" content="${esc(image)}" />` : ''}
<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
${image ? `<meta name="twitter:image" content="${esc(image)}" />` : ''}
</head>
<body>
<h1>${esc(d.name)}</h1>
<p>${esc(description)}</p>
<p><a href="${esc(url)}">${esc(url)}</a></p>
</body>
</html>`;
}

function middleware(): Connect.NextHandleFunction {
  return async (req: Connect.IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      const ua = req.headers['user-agent'] ?? '';
      if (!BOT_RE.test(ua)) return next();
      const m = (req.url ?? '').split('?')[0].match(STOREFRONT_RE);
      if (!m) return next();
      const html = await renderBotHtml(m[1]);
      if (!html) return next(); // any failure → serve the normal SPA
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      // Response varies by User-Agent — forbid shared caches from ever serving
      // this bot document to a normal browser.
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Vary', 'User-Agent');
      res.end(html);
    } catch {
      next();
    }
  };
}

export default function seoBotPlugin(): Plugin {
  return {
    name: 'seo-bot-og-rendering',
    // Dev server (vite) — middleware runs before SPA fallback
    configureServer(server) {
      server.middlewares.use(middleware());
    },
    // Production server (vite preview) — same behaviour
    configurePreviewServer(server) {
      server.middlewares.use(middleware());
    },
  };
}
