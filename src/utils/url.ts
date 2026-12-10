const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref_src'
]);

const SAFE_WEB_PROTOCOLS = new Set(['http:', 'https:']);
const INTERNAL_PROTOCOLS = new Set(['chrome:', 'chrome-extension:', 'edge:', 'about:', 'devtools:']);

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  reason?: string;
}

/**
 * Validates that a URL uses an allowed web scheme (http/https) and is well-formed.
 * Blocks unsafe schemes such as javascript:, data:, vbscript:, or malformed inputs.
 */
export function validateSafeUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', reason: 'URL is empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: trimmed, reason: 'URL format is invalid.' };
  }

  if (INTERNAL_PROTOCOLS.has(parsed.protocol)) {
    return {
      valid: false,
      normalizedUrl: parsed.href,
      reason: `Browser-internal URL (${parsed.protocol}) cannot be opened safely.`
    };
  }

  if (!SAFE_WEB_PROTOCOLS.has(parsed.protocol)) {
    return {
      valid: false,
      normalizedUrl: parsed.href,
      reason: `Blocked unsafe URL scheme (${parsed.protocol}). Only http and https are allowed.`
    };
  }

  if (!parsed.hostname) {
    return { valid: false, normalizedUrl: parsed.href, reason: 'URL is missing a hostname.' };
  }

  return { valid: true, normalizedUrl: parsed.href };
}

export function isInternalBrowserUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return INTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (INTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return parsed.protocol.replace(':', '');
    }
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'unknown';
  }
}

/**
 * Produces a canonical key for duplicate comparison, stripping tracking params
 * and trailing slashes while preserving meaningful path/query/hash identity.
 */
export function normalizeUrlForComparison(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const params = new URLSearchParams();
    for (const [key, value] of parsed.searchParams.entries()) {
      if (!TRACKING_PARAMS.has(key.toLowerCase())) {
        params.append(key, value);
      }
    }
    params.sort();
    const pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
    const isDefaultPort =
      (parsed.protocol === 'http:' && parsed.port === '80') ||
      (parsed.protocol === 'https:' && parsed.port === '443');
    const portPart = parsed.port && !isDefaultPort ? `:${parsed.port}` : '';
    const query = params.toString();
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${portPart}${pathname}${query ? `?${query}` : ''}${parsed.hash}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function normalizeUrlHostPathOnly(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : parsed.pathname;
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${pathname}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function isSafeFaviconUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'data:'
    );
  } catch {
    return false;
  }
}
