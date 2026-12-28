interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetsFetcher;
  KLIPY_API_KEY?: string;
}

const KLIPY_BASE_URL = 'https://api.klipy.com/api/v1';

const CSP_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self' 'sha256-YPJ/HUPu7yYhrrVImFQP+0ht/RRu0pJ0fs1pBI9u7yA='",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://cdn.discordapp.com https://res.cloudinary.com https://*.klipy.com https://static.klipy.com https://media.klipy.com https://i.ytimg.com https://i.scdn.co",
  "media-src 'self' blob: https://res.cloudinary.com https://*.klipy.com",
  "connect-src 'self' https://jmupkpczcistaravnwag.supabase.co wss://jmupkpczcistaravnwag.supabase.co https://api.cloudinary.com https://api.web3forms.com https://fonts.googleapis.com https://fonts.gstatic.com",
  "frame-src 'self' https://*.klipy.com https://www.youtube-nocookie.com https://www.youtube.com https://open.spotify.com https://www.tiktok.com about:",
].join('; ');

function applySecurityHeaders(headers: Headers, pathname: string, contentType: string): void {
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', CSP_POLICY);

  if (pathname.startsWith('/assets/')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (pathname === '/sw.js') {
    headers.set('Content-Type', 'application/javascript; charset=utf-8');
    headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  } else if (pathname === '/manifest.json') {
    headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
    headers.set('Cache-Control', 'public, max-age=3600');
  } else if (contentType.includes('text/html') || pathname === '/' || pathname === '/index.html') {
    headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  applySecurityHeaders(headers, '/api/', 'application/json');
  return new Response(JSON.stringify(body), {status, headers});
}

function isAllowedSameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    const reqUrl = new URL(request.url);
    const originUrl = new URL(origin);
    return originUrl.origin === reqUrl.origin;
  } catch {
    return false;
  }
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function sanitizeKlipyResource(raw: string | null): 'gifs' | 'stickers' {
  return raw === 'sticker' || raw === 'stickers' ? 'stickers' : 'gifs';
}

function sanitizeCustomerId(raw: string | null): string {
  const clean = (raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return clean.slice(0, 64) || 'aftloz-web';
}

function sanitizeLocale(raw: string | null): string {
  const clean = (raw ?? 'en').trim().replace(/[^a-zA-Z-]/g, '');
  return clean.slice(0, 12) || 'en';
}

async function handleKlipyProxy(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (!isAllowedSameOrigin(request)) {
    return jsonResponse({error: 'Forbidden origin'}, 403);
  }

  const apiKey = env.KLIPY_API_KEY?.trim();
  const action = url.pathname.replace(/^\/api\/klipy\/?/, '').replace(/\/+$/, '');

  if (action === 'status' && request.method === 'GET') {
    return jsonResponse({configured: Boolean(apiKey)});
  }

  if (!apiKey) {
    return jsonResponse({configured: false, data: [], has_next: false}, 503);
  }

  if (action === 'trending' && request.method === 'GET') {
    const resource = sanitizeKlipyResource(url.searchParams.get('type'));
    const params = new URLSearchParams({
      page: String(clampInt(url.searchParams.get('page'), 1, 1, 50)),
      per_page: String(clampInt(url.searchParams.get('per_page'), 24, 1, 36)),
      customer_id: sanitizeCustomerId(url.searchParams.get('customer_id')),
      locale: sanitizeLocale(url.searchParams.get('locale')),
      content_filter: 'medium',
      'ad-min-width': '50',
      'ad-max-width': String(clampInt(url.searchParams.get('ad_max_width'), 320, 50, 400)),
      'ad-min-height': '50',
      'ad-max-height': '250',
    });

    const upstream = await fetch(
      `${KLIPY_BASE_URL}/${encodeURIComponent(apiKey)}/${resource}/trending?${params.toString()}`,
    );
    const data = await upstream.text();
    const headers = new Headers({
      'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json; charset=utf-8',
      'Cache-Control': 'private, max-age=60',
    });
    applySecurityHeaders(headers, url.pathname, 'application/json');
    return new Response(data, {status: upstream.status, headers});
  }

  if (action === 'search' && request.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
    if (!q) {
      return jsonResponse({data: [], has_next: false});
    }
    const resource = sanitizeKlipyResource(url.searchParams.get('type'));
    const params = new URLSearchParams({
      q,
      page: String(clampInt(url.searchParams.get('page'), 1, 1, 50)),
      per_page: String(clampInt(url.searchParams.get('per_page'), 24, 1, 36)),
      customer_id: sanitizeCustomerId(url.searchParams.get('customer_id')),
      locale: sanitizeLocale(url.searchParams.get('locale')),
      content_filter: 'medium',
      rating: 'pg-13',
      'ad-min-width': '50',
      'ad-max-width': String(clampInt(url.searchParams.get('ad_max_width'), 320, 50, 400)),
      'ad-min-height': '50',
      'ad-max-height': '250',
    });

    const upstream = await fetch(
      `${KLIPY_BASE_URL}/${encodeURIComponent(apiKey)}/${resource}/search?${params.toString()}`,
    );
    const data = await upstream.text();
    const headers = new Headers({
      'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json; charset=utf-8',
      'Cache-Control': 'private, max-age=60',
    });
    applySecurityHeaders(headers, url.pathname, 'application/json');
    return new Response(data, {status: upstream.status, headers});
  }

  if (action === 'share' && request.method === 'POST') {
    let payload: {type?: string; slug?: string; customer_id?: string; q?: string} = {};
    try {
      payload = (await request.json()) as typeof payload;
    } catch {
      return jsonResponse({error: 'Invalid JSON body'}, 400);
    }

    const slug = (payload.slug ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
    if (!slug) {
      return jsonResponse({error: 'Missing media slug'}, 400);
    }
    const resource = sanitizeKlipyResource(payload.type ?? null);
    const upstreamBody: Record<string, string> = {
      customer_id: sanitizeCustomerId(payload.customer_id ?? null),
    };
    const cleanQuery = (payload.q ?? '').trim().slice(0, 80);
    if (cleanQuery) upstreamBody.q = cleanQuery;

    try {
      await fetch(
        `${KLIPY_BASE_URL}/${encodeURIComponent(apiKey)}/${resource}/share/${encodeURIComponent(slug)}`,
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(upstreamBody),
        },
      );
    } catch {
      // Non-blocking upstream failure
    }
    return jsonResponse({ok: true});
  }

  return jsonResponse({error: 'Not found'}, 404);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/robots.txt') {
      const headers = new Headers({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      });
      applySecurityHeaders(headers, url.pathname, 'text/plain');
      return new Response('User-agent: *\nAllow: /\n', {status: 200, headers});
    }

    if (url.pathname === '/llms.txt') {
      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'text/plain; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      applySecurityHeaders(headers, url.pathname, 'text/plain');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    if (url.pathname === '/sw.js') {
      const assetResponse = await env.ASSETS.fetch(request);
      const upstreamType = assetResponse.headers.get('Content-Type') ?? '';
      if (!assetResponse.ok || upstreamType.includes('text/html')) {
        return new Response('// sw.js not found\n', {
          status: 404,
          headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        });
      }
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'application/javascript; charset=utf-8');
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      applySecurityHeaders(headers, url.pathname, 'application/javascript');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    if (url.pathname === '/manifest.json') {
      const assetResponse = await env.ASSETS.fetch(request);
      const upstreamType = assetResponse.headers.get('Content-Type') ?? '';
      if (!assetResponse.ok || upstreamType.includes('text/html')) {
        return new Response('{"error":"manifest.json not found"}', {
          status: 404,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      applySecurityHeaders(headers, url.pathname, 'application/manifest+json');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    if (url.pathname === '/.well-known/assetlinks.json') {
      const assetResponse = await env.ASSETS.fetch(request);
      const upstreamType = assetResponse.headers.get('Content-Type') ?? '';
      if (!assetResponse.ok || upstreamType.includes('text/html')) {
        return new Response('{"error":"assetlinks.json not found"}', {
          status: 404,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'application/json; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      applySecurityHeaders(headers, url.pathname, 'application/json');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    if (url.pathname === '/.well-known/ard.json') {
      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'application/json; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      applySecurityHeaders(headers, url.pathname, 'application/json');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    if (url.pathname === '/api/oembed' && request.method === 'GET') {
      if (!isAllowedSameOrigin(request)) {
        return jsonResponse({valid: false, reason: 'Forbidden origin'}, 403);
      }
      const rawTarget = (url.searchParams.get('url') ?? '').trim();
      let parsedTarget: URL;
      try {
        parsedTarget = new URL(rawTarget);
      } catch {
        return jsonResponse({valid: false, reason: 'Invalid URL format.'}, 422);
      }
      if (parsedTarget.protocol !== 'https:' || parsedTarget.username || parsedTarget.password) {
        return jsonResponse({valid: false, reason: 'Only HTTPS links are supported.'}, 422);
      }
      const host = parsedTarget.hostname.toLowerCase();
      let oembedUrl = '';
      if (
        host === 'youtube.com' ||
        host === 'www.youtube.com' ||
        host === 'm.youtube.com' ||
        host === 'youtu.be' ||
        host === 'music.youtube.com'
      ) {
        oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsedTarget.toString())}&format=json`;
      } else if (host === 'open.spotify.com') {
        oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(parsedTarget.toString())}`;
      } else if (
        host === 'tiktok.com' ||
        host === 'www.tiktok.com' ||
        host === 'm.tiktok.com'
      ) {
        oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsedTarget.toString())}`;
      } else {
        return jsonResponse({valid: false, reason: 'Unsupported provider.'}, 422);
      }

      try {
        const upstream = await fetch(oembedUrl, {
          headers: {Accept: 'application/json', 'User-Agent': 'AftlozLinkCheck/1.0'},
        });
        if (
          upstream.status === 400 ||
          upstream.status === 401 ||
          upstream.status === 403 ||
          upstream.status === 404
        ) {
          return jsonResponse(
            {
              valid: false,
              reason:
                'This link appears to be private, deleted, or unavailable to embed.',
            },
            422,
          );
        }
        if (!upstream.ok) {
          return jsonResponse({valid: true});
        }
        const data = (await upstream.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        return jsonResponse({
          valid: true,
          title: typeof data.title === 'string' ? data.title.slice(0, 120) : undefined,
          authorName:
            typeof data.author_name === 'string' ? data.author_name.slice(0, 80) : undefined,
          thumbnailUrl:
            typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://')
              ? data.thumbnail_url
              : null,
        });
      } catch {
        return jsonResponse({valid: true});
      }
    }

    if (url.pathname.startsWith('/api/klipy/')) {
      return handleKlipyProxy(request, env, url);
    }

    if (url.pathname.startsWith('/assets/')) {
      const assetResponse = await env.ASSETS.fetch(request);
      const upstreamType = assetResponse.headers.get('Content-Type') ?? '';
      if (!assetResponse.ok || upstreamType.includes('text/html')) {
        return new Response('Asset not found', {
          status: 404,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
      const headers = new Headers(assetResponse.headers);
      applySecurityHeaders(headers, url.pathname, upstreamType);
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const headers = new Headers(assetResponse.headers);
    const contentType = headers.get('Content-Type') ?? '';
    applySecurityHeaders(headers, url.pathname, contentType);

    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
