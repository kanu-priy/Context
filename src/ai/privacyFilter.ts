import { LiveTab } from '../app/types';
import { extractDomain, normalizeUrlForComparison } from '../utils/url';

const SENSITIVE_QUERY_KEY_PATTERNS = [
  'token',
  'auth',
  'code',
  'key',
  'secret',
  'session',
  'sig',
  'signature',
  'password',
  'passwd',
  'pwd',
  'oauth',
  'state',
  'ticket',
  'credential',
  'jwt',
  'bearer',
  'cookie',
  'email',
  'user'
];

const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JWT_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{6,})?\b/g;
const KNOWN_SECRET_PREFIX_REGEX = /\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|AIza[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{12,}|Bearer\s+[A-Za-z0-9._-]{12,})\b/gi;
const SENSITIVE_PATH_PREFIXES = new Set([
  'reset',
  'reset-password',
  'verify',
  'magic',
  'magic-link',
  'invite',
  'token',
  'auth',
  'oauth',
  'callback',
  'session',
  'secret',
  'activate'
]);

function isSensitiveParamKey(paramKey: string): boolean {
  const lower = paramKey.toLowerCase();
  return SENSITIVE_QUERY_KEY_PATTERNS.some((pat) => lower.includes(pat));
}

function redactInlineSecrets(text: string): string {
  return text
    .replace(EMAIL_REGEX, '[redacted-email]')
    .replace(JWT_REGEX, '[redacted-jwt]')
    .replace(KNOWN_SECRET_PREFIX_REGEX, '[redacted-token]');
}

/**
 * Redacts emails, JWTs, API tokens, and excessive length from page titles before AI inference.
 */
export function sanitizeTitleForAi(rawTitle: string): string {
  const clean = redactInlineSecrets(rawTitle.trim());
  return clean.length > 120 ? `${clean.slice(0, 117)}...` : clean;
}

/**
 * Redacts sensitive query parameters, URL credentials, sensitive path tokens, emails, and fragments before AI inference.
 */
export function sanitizeUrlForAi(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '[restricted-url]';
    }
    parsed.username = '';
    parsed.password = '';
    parsed.hash = '';

    const segments = parsed.pathname.split('/').filter(Boolean);
    const sanitizedSegments = segments.map((seg, idx) => {
      const prev = idx > 0 ? segments[idx - 1].toLowerCase() : '';
      if (
        EMAIL_REGEX.test(seg) ||
        JWT_REGEX.test(seg) ||
        KNOWN_SECRET_PREFIX_REGEX.test(seg)
      ) {
        EMAIL_REGEX.lastIndex = 0;
        JWT_REGEX.lastIndex = 0;
        KNOWN_SECRET_PREFIX_REGEX.lastIndex = 0;
        return '[redacted]';
      }
      EMAIL_REGEX.lastIndex = 0;
      JWT_REGEX.lastIndex = 0;
      KNOWN_SECRET_PREFIX_REGEX.lastIndex = 0;

      const looksLikeHighEntropySecret =
        seg.length >= 24 && /[0-9]/.test(seg) && /[a-zA-Z]/.test(seg) && !seg.includes('-');
      if (SENSITIVE_PATH_PREFIXES.has(prev) && seg.length >= 12) {
        return '[redacted]';
      }
      if (looksLikeHighEntropySecret) {
        return '[redacted]';
      }
      return seg;
    });

    const cleanParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      if (isSensitiveParamKey(k) || EMAIL_REGEX.test(v) || JWT_REGEX.test(v) || KNOWN_SECRET_PREFIX_REGEX.test(v)) {
        EMAIL_REGEX.lastIndex = 0;
        JWT_REGEX.lastIndex = 0;
        KNOWN_SECRET_PREFIX_REGEX.lastIndex = 0;
        cleanParams.set(k, '[redacted]');
      } else {
        cleanParams.set(k, v.length > 48 ? `${v.slice(0, 45)}...` : v);
      }
    }
    const qs = cleanParams.toString();
    const rawPath = sanitizedSegments.length > 0 ? `/${sanitizedSegments.join('/')}` : '/';
    const cleanPath = rawPath.length > 96 ? `${rawPath.slice(0, 93)}...` : rawPath;
    return `${parsed.hostname}${cleanPath}${qs ? `?${qs}` : ''}`;
  } catch {
    return '[invalid-url]';
  }
}

/**
 * Strips incognito tabs, restricted pages, and user-excluded domains/URLs strictly before AI access.
 */
export function filterAuthorizedLiveTabs(
  tabs: LiveTab[],
  excludedDomains: string[] = [],
  excludedTabUrls: string[] = []
): LiveTab[] {
  const domainSet = new Set(excludedDomains.map((d) => d.trim().toLowerCase().replace(/^www\./, '')));
  const urlSet = new Set(excludedTabUrls.map(normalizeUrlForComparison));

  return tabs.filter((tab) => {
    if (tab.incognito) return false;
    if (tab.isRestricted || tab.isInternal || tab.isExcluded) return false;
    const dom = extractDomain(tab.url).toLowerCase().replace(/^www\./, '');
    if (domainSet.has(dom)) return false;
    if (urlSet.has(normalizeUrlForComparison(tab.url))) return false;
    return true;
  });
}
