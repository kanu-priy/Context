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

function isSensitiveParamKey(paramKey: string): boolean {
  const lower = paramKey.toLowerCase();
  return SENSITIVE_QUERY_KEY_PATTERNS.some((pat) => lower.includes(pat));
}

/**
 * Redacts sensitive query parameters, URL credentials, and fragments before any AI inference.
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

    const cleanParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      if (isSensitiveParamKey(k)) {
        cleanParams.set(k, '[redacted]');
      } else {
        cleanParams.set(k, v.length > 48 ? `${v.slice(0, 45)}...` : v);
      }
    }
    const qs = cleanParams.toString();
    const cleanPath = parsed.pathname.length > 96 ? `${parsed.pathname.slice(0, 93)}...` : parsed.pathname;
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
