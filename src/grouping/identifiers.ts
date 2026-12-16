import { LiveTab } from '../app/types';
import { normalizeUrlForComparison } from '../utils/url';

export const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'how', 'in',
  'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'with',
  'you', 'your', 'page', 'home', 'welcome', 'login', 'logout', 'sign', 'signin',
  'signup', 'app', 'web', 'new', 'tab', 'untitled', 'www', 'com', 'org', 'net',
  'io', 'co', 'html', 'http', 'https', 'docs', 'google', 'document', 'pdf',
  'example', 'view', 'index', 'overview', 'dashboard', 'portal', 'default',
  'search', 'watch', 'blob', 'main', 'master', 'tree', 'issues', 'pull',
  'status', 'github', 'gitlab', 'youtube', 'reddit', 'linkedin', 'medium',
  'notion', 'spotify', 'figma', 'vercel', 'netlify', 'linear', 'atlassian',
  'jira', 'articles', 'guide', 'notes', 'summary', 'checklist', 'today',
  'local', 'developer', 'developers', 'blog', 'support', 'help', 'wiki',
  'learn', 'reference', 'settings', 'account', 'profile', 'edit', 'share',
  'draft', 'file', 'design', 'sheet', 'sheets', 'slides', 'tab', 'tabs'
]);

export const GENERIC_PORTAL_DOMAINS = new Set([
  'google.com',
  'docs.google.com',
  'drive.google.com',
  'mail.google.com',
  'accounts.google.com',
  'youtube.com',
  'linkedin.com',
  'github.com',
  'gitlab.com',
  'notion.so',
  'notion.site',
  'reddit.com',
  'medium.com',
  'x.com',
  'twitter.com',
  'figma.com',
  'vercel.com',
  'netlify.com',
  'linear.app',
  'atlassian.net',
  'stackoverflow.com',
  'bing.com',
  'duckduckgo.com',
  'chatgpt.com',
  'claude.ai',
  'perplexity.ai',
  'gemini.google.com',
  'openai.com'
]);

const MULTI_PART_TLDS = new Set(['co.uk', 'org.uk', 'com.au', 'co.in', 'co.jp', 'github.io', 'vercel.app', 'netlify.app']);

export type EntityKind =
  | 'github_repo'
  | 'github_item'
  | 'ticket'
  | 'localhost'
  | 'gdoc'
  | 'figma'
  | 'notion'
  | 'ai_chat'
  | 'preview'
  | 'doc_project';

export interface TabIdentifier {
  kind: EntityKind;
  key: string;
  label: string;
  /** When set, two tabs having DIFFERENT keys of the same conflictScope signal a conflict */
  conflictScope?: 'repo' | 'gdoc' | 'figma' | 'notion' | 'ai_chat';
}

export interface TabFeatures {
  canonicalUrl: string;
  hostname: string;
  registrableDomain: string;
  isGenericPortal: boolean;
  isSearchEngine: boolean;
  isAuthPage: boolean;
  isIncompleteMeta: boolean;
  pathScope: string | null;
  tokens: Set<string>;
  identifiers: TabIdentifier[];
  identifierKeys: Set<string>;
  workflows: string[];
}

interface WorkflowRule {
  label: string;
  patterns: RegExp;
}

const WORKFLOW_RULES: WorkflowRule[] = [
  {
    label: 'technical docs & debugging',
    patterns: /\b(docs|documentation|api|rfc|spec|issue|pull|commit|debug|error|exception|stack|lifecycle|oauth|pkce|token|mv3|worker|css|animations|npm|pypi|vercel|netlify|railway|cloudflare|docker|kubernetes|supabase)\b/i
  },
  {
    label: 'AI assistants & prompting',
    patterns: /\b(chatgpt|claude|gemini|perplexity|poe|openai|anthropic|deepseek|copilot|hugging\s*face|prompt)\b/i
  },
  {
    label: 'coding practice & DSA',
    patterns: /\b(leetcode|hackerrank|codeforces|codechef|atcoder|neetcode|geeksforgeeks|algorithm|problemset)\b/i
  },
  {
    label: 'travel & trip planning',
    patterns: /\b(flight|hotel|itinerary|booking|reservation|airbnb|trip|rail|pass|station|locker|luggage|map|kyoto)\b/i
  },
  {
    label: 'academic / research reading',
    patterns: /\b(arxiv|scholar|paper|study|research|journal|abstract|citation|dataset|report)\b/i
  },
  {
    label: 'career & recruiting',
    patterns: /\b(career|careers|intern|internship|job|jobs|apply|application|recruiter|resume|cv|greenhouse|lever|workday|ashby|naukri|internshala|wellfound|hiring|interview|shortlist|assessment)\b/i
  },
  {
    label: 'cloud & deployments',
    patterns: /(vercel\.com|netlify\.com|railway\.app|cloudflare\.com|supabase\.com|console\.aws|console\.cloud\.google)/i
  }
];

const SPECIALIZED_WORKFLOWS = new Set([
  'coding practice & DSA',
  'travel & trip planning',
  'career & recruiting',
  'academic / research reading'
]);

const TRACKING_QUERY_KEYS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'ref_src', 'si', 'feature',
  'sxsrf', 'ei', 'ved', 'oq', 'gs_lcrp', 'sourceid', 'ie'
]);

const GENERIC_PATH_SEGMENTS = new Set([
  'document', 'spreadsheets', 'presentation', 'watch', 'search', 'login',
  'signin', 'sign-in', 'signup', 'oauth', 'authorize', 'sso', 'dashboard',
  'settings', 'overview', 'home', 'index', 'edit', 'view', 'blob', 'tree',
  'docs', 'concepts', 'components', 'guides', 'en', 'us', 'v1', 'v2'
]);

const TICKET_REGEX = /\b([A-Z]{2,8}-\d{1,6})\b/g;

export function getRegistrableDomain(hostname: string): string {
  const clean = hostname.replace(/^www\./i, '').toLowerCase();
  if (!clean || clean === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(clean)) {
    return clean;
  }
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join('.');
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function addWordTokens(raw: string, out: Set<string>): void {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  for (const word of cleaned.split(/\s+/)) {
    if (word.length < 3) continue;
    if (/^\d+$/.test(word)) continue;
    if (STOP_WORDS.has(word)) continue;
    out.add(word);
  }
}

const FEATURE_CACHE = new Map<string, TabFeatures>();
const MAX_CACHE_ENTRIES = 2000;

export function clearFeatureCache(): void {
  FEATURE_CACHE.clear();
}

export function extractTabFeatures(tab: LiveTab): TabFeatures {
  const cacheKey = `${tab.title}\0${tab.url}\0${tab.domain}`;
  const cached = FEATURE_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }

  const canonicalUrl = normalizeUrlForComparison(tab.url);
  const tokens = new Set<string>();
  const identifiers: TabIdentifier[] = [];
  const seenEntityKeys = new Set<string>();

  const pushEntity = (ent: TabIdentifier) => {
    if (seenEntityKeys.has(ent.key)) return;
    seenEntityKeys.add(ent.key);
    identifiers.push(ent);
  };

  let hostname = tab.domain.toLowerCase();
  let registrableDomain = getRegistrableDomain(hostname);
  let pathText: string;
  let queryTopicText = '';
  let isSearchEngine = false;
  let isAuthPage = false;
  let pathScope: string | null = null;

  try {
    const parsed = new URL(tab.url);
    hostname = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    registrableDomain = getRegistrableDomain(hostname);
    pathText = decodeURIComponent(parsed.pathname || '/');
    const segs = pathText.split('/').filter(Boolean);

    // Search Engine detection (extract actual query ?q=... keywords cleanly)
    const isGoogleSearch = (hostname === 'google.com' || hostname.startsWith('google.')) && pathText.startsWith('/search');
    const isBingOrDdg = (hostname === 'bing.com' || hostname === 'duckduckgo.com' || hostname === 'search.brave.com');
    if (isGoogleSearch || isBingOrDdg) {
      isSearchEngine = true;
      const q = parsed.searchParams.get('q') || parsed.searchParams.get('query') || '';
      if (q) {
        queryTopicText += ` ${q}`;
      }
    } else {
      // Extract non-tracking meaningful query values
      for (const [k, v] of parsed.searchParams.entries()) {
        if (TRACKING_QUERY_KEYS.has(k.toLowerCase())) continue;
        if (k.length <= 2 && k !== 'v') continue;
        if (v.length >= 3 && v.length <= 48) {
          queryTopicText += ` ${v}`;
        }
      }
    }

    // Auth / Login / SSO detection
    const lowerPath = pathText.toLowerCase();
    if (
      hostname === 'accounts.google.com' ||
      hostname === 'login.microsoftonline.com' ||
      hostname.endsWith('.auth0.com') ||
      /^\/(login|signin|sign-in|signup|logout|sso|auth\/login|oauth\/authorize)(\/|$)/.test(lowerPath) ||
      (/\b(sign in|log in|single sign-on)\b/i.test(tab.title) &&
        /\b(accounts|auth|login|signin)\b/i.test(`${hostname}${lowerPath}`))
    ) {
      isAuthPage = true;
    }

    // Structured Entity Extraction
    const titleAndUrl = `${tab.title} ${tab.url}`;
    for (const match of titleAndUrl.matchAll(TICKET_REGEX)) {
      const code = match[1].toUpperCase();
      pushEntity({
        kind: 'ticket',
        key: `ticket:${code.toLowerCase()}`,
        label: `Issue ${code}`
      });
    }

    if ((hostname === 'github.com' || hostname === 'gitlab.com') && segs.length >= 2) {
      const owner = segs[0].toLowerCase();
      const repo = segs[1].toLowerCase();
      if (!GENERIC_PATH_SEGMENTS.has(owner)) {
        pushEntity({
          kind: 'github_repo',
          key: `repo:${owner}/${repo}`,
          label: `Repository ${owner}/${repo}`,
          conflictScope: 'repo'
        });
        tokens.add(repo);
        if ((segs[2] === 'pull' || segs[2] === 'issues') && /^\d+$/.test(segs[3] || '')) {
          pushEntity({
            kind: 'github_item',
            key: `gh_item:${owner}/${repo}#${segs[3]}`,
            label: `${owner}/${repo}#${segs[3]}`
          });
        }
      }
    } else if (hostname === 'localhost' || hostname === '127.0.0.1') {
      const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
      pushEntity({
        kind: 'localhost',
        key: `local:${port}`,
        label: `Local dev server :${port}`
      });
    } else if (hostname.endsWith('.vercel.app') || hostname.endsWith('.netlify.app')) {
      const appSlug = hostname.split('.')[0];
      pushEntity({
        kind: 'preview',
        key: `preview:${appSlug}`,
        label: `Preview app ${appSlug}`
      });
    } else if (hostname === 'docs.google.com' && segs[2] && !GENERIC_PATH_SEGMENTS.has(segs[2].toLowerCase())) {
      pushEntity({
        kind: 'gdoc',
        key: `gdoc:${segs[0]}:${segs[2]}`,
        label: `Google ${segs[0]} doc`,
        conflictScope: 'gdoc'
      });
    } else if (hostname === 'figma.com' && segs[1]) {
      pushEntity({
        kind: 'figma',
        key: `figma:${segs[1]}`,
        label: 'Figma design file',
        conflictScope: 'figma'
      });
    } else if ((hostname === 'notion.so' || hostname === 'notion.site') && segs.length >= 1) {
      const idSlug = segs[segs.length - 1];
      pushEntity({
        kind: 'notion',
        key: `notion:${idSlug.toLowerCase()}`,
        label: 'Notion page',
        conflictScope: 'notion'
      });
    } else if (
      (hostname === 'chatgpt.com' && segs[0] === 'c' && segs[1]) ||
      (hostname === 'claude.ai' && segs[0] === 'chat' && segs[1]) ||
      (hostname === 'gemini.google.com' && segs[0] === 'app' && segs[1])
    ) {
      pushEntity({
        kind: 'ai_chat',
        key: `ai_chat:${hostname}:${segs[1].toLowerCase()}`,
        label: 'AI conversation thread',
        conflictScope: 'ai_chat'
      });
    }

    // Documentation site project affinity (e.g. apollographql.com/docs, prisma.io/docs)
    if (!GENERIC_PORTAL_DOMAINS.has(hostname) && segs[0]?.toLowerCase() === 'docs') {
      const docName = registrableDomain.split('.')[0];
      if (docName && docName.length >= 3) {
        pushEntity({
          kind: 'doc_project',
          key: `doc:${docName}`,
          label: `${docName} documentation`
        });
      }
    }

    // Project pathScope (ignore generic routes)
    if (GENERIC_PORTAL_DOMAINS.has(hostname)) {
      if (
        segs.length >= 2 &&
        !GENERIC_PATH_SEGMENTS.has(segs[0].toLowerCase()) &&
        !GENERIC_PATH_SEGMENTS.has(segs[1].toLowerCase())
      ) {
        pathScope = `${hostname}/${segs[0].toLowerCase()}/${segs[1].toLowerCase()}`;
      }
    } else if (segs.length >= 1 && !GENERIC_PATH_SEGMENTS.has(segs[0].toLowerCase())) {
      pathScope = `${hostname}/${segs[0].toLowerCase()}`;
    } else if (hostname !== 'localhost' && hostname !== '127.0.0.1' && !GENERIC_PORTAL_DOMAINS.has(hostname)) {
      pathScope = hostname;
    }

    // Include meaningful non-portal subdomain/host token
    if (!GENERIC_PORTAL_DOMAINS.has(hostname) && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      const hostBase = registrableDomain.split('.')[0];
      if (hostBase && hostBase.length >= 3 && !STOP_WORDS.has(hostBase)) {
        tokens.add(hostBase);
      }
    }
  } catch {
    pathText = tab.url;
  }

  // Incomplete metadata detection ("New Tab", "about:blank", bare loading placeholder)
  const cleanTitle = tab.title.trim().toLowerCase();
  const isBareHostTitle = cleanTitle === hostname || cleanTitle === `${hostname}/`;
  const isIncompleteMeta =
    tab.url === 'about:blank' ||
    cleanTitle === '' ||
    cleanTitle === 'new tab' ||
    cleanTitle === 'untitled' ||
    (isBareHostTitle && (!pathText || pathText === '/'));

  if (!isAuthPage && !isIncompleteMeta) {
    // Exclude SERP title suffix "- Google Search" cleanly
    const normalizedTitle = isSearchEngine
      ? tab.title.replace(/\s*[-–|]\s*(google search|bing|duckduckgo).*$/i, '')
      : tab.title;
    addWordTokens(normalizedTitle, tokens);
    // Avoid tokenizing opaque IDs in docs.google.com/d/<ID> or figma file hash
    if (!hostname.endsWith('google.com') && hostname !== 'figma.com') {
      addWordTokens(pathText, tokens);
    }
    addWordTokens(queryTopicText, tokens);
  }

  const haystack = `${tab.title} ${tab.url}`;
  const workflows = isAuthPage || isIncompleteMeta
    ? []
    : WORKFLOW_RULES.filter((r) => r.patterns.test(haystack)).map((r) => r.label);

  const features: TabFeatures = {
    canonicalUrl,
    hostname,
    registrableDomain,
    isGenericPortal: GENERIC_PORTAL_DOMAINS.has(hostname) || GENERIC_PORTAL_DOMAINS.has(registrableDomain),
    isSearchEngine,
    isAuthPage,
    isIncompleteMeta,
    pathScope,
    tokens,
    identifiers,
    identifierKeys: seenEntityKeys,
    workflows
  };

  if (FEATURE_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = FEATURE_CACHE.keys().next().value;
    if (firstKey) FEATURE_CACHE.delete(firstKey);
  }
  FEATURE_CACHE.set(cacheKey, features);
  return features;
}

export function isSpecializedSupportingWorkflow(label: string): boolean {
  return SPECIALIZED_WORKFLOWS.has(label);
}
