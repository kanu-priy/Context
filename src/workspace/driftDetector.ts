import { LiveTab, SavedTab, Workspace } from '../app/types';
import { extractDomain, normalizeUrlForComparison } from '../utils/url';

export interface WorkspaceDriftReport {
  workspaceId: string;
  openMatches: Array<{ savedTab: SavedTab; liveTab: LiveTab }>;
  newRelatedTabs: LiveTab[];
  missingSavedCount: number;
  windowIndices: number[];
  hasDrift: boolean;
}

const TICKET_REGEX = /\b([A-Z]{2,8}-\d{1,6})\b/;

export function extractDevEntityKeys(title: string, url: string): string[] {
  const keys: string[] = [];
  const ticketMatch = `${title} ${url}`.match(TICKET_REGEX);
  if (ticketMatch) {
    keys.push(`ticket:${ticketMatch[1].toLowerCase()}`);
  }

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const segs = parsed.pathname.split('/').filter(Boolean);

    if (host === 'github.com' && segs.length >= 2) {
      keys.push(`repo:${segs[0].toLowerCase()}/${segs[1].toLowerCase()}`);
    } else if (host === 'gitlab.com' && segs.length >= 2) {
      keys.push(`repo:${segs[0].toLowerCase()}/${segs[1].toLowerCase()}`);
    } else if ((host === 'localhost' || host === '127.0.0.1') && parsed.port) {
      keys.push(`local:${parsed.port}`);
    } else if (host.endsWith('.vercel.app') || host.endsWith('.netlify.app')) {
      keys.push(`preview:${host.split('.')[0]}`);
    } else if (host === 'docs.google.com' && segs[0] === 'document' && segs[2]) {
      keys.push(`gdoc:${segs[2]}`);
    } else if (host === 'figma.com' && segs[1]) {
      keys.push(`figma:${segs[1]}`);
    }
  } catch {
    // ignore malformed URL
  }

  return keys;
}

/**
 * Compares a saved Workspace against all currently open Chrome windows cleanly (100% locally)
 * to identify tabs already open across windows plus newly spawned related tabs ("drift").
 */
export function computeWorkspaceDrift(
  workspace: Workspace,
  liveTabs: LiveTab[]
): WorkspaceDriftReport {
  const openByCanonical = new Map<string, LiveTab>();
  for (const lt of liveTabs) {
    if (lt.isRestricted || lt.isInternal || lt.isExcluded) continue;
    const key = normalizeUrlForComparison(lt.url);
    if (!openByCanonical.has(key)) {
      openByCanonical.set(key, lt);
    }
  }

  const openMatches: Array<{ savedTab: SavedTab; liveTab: LiveTab }> = [];
  const savedKeys = new Set<string>();
  const savedEntityKeys = new Set<string>();
  const savedDomains = new Set<string>();
  const windowSet = new Set<number>();

  for (const st of workspace.tabs) {
    const key = normalizeUrlForComparison(st.url);
    savedKeys.add(key);
    savedDomains.add(extractDomain(st.url).toLowerCase());
    for (const ek of extractDevEntityKeys(st.title, st.url)) {
      savedEntityKeys.add(ek);
    }
    const matchedLive = openByCanonical.get(key);
    if (matchedLive) {
      openMatches.push({ savedTab: st, liveTab: matchedLive });
      windowSet.add(matchedLive.windowIndex);
    }
  }

  const noteWords = new Set(
    `${workspace.name} ${workspace.contextNote} ${workspace.nextStep}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4)
  );

  const newRelatedTabs: LiveTab[] = [];
  for (const lt of liveTabs) {
    if (lt.isRestricted || lt.isInternal || lt.isExcluded) continue;
    const key = normalizeUrlForComparison(lt.url);
    if (savedKeys.has(key)) continue;

    const liveEntities = extractDevEntityKeys(lt.title, lt.url);
    const sharesEntity = liveEntities.some((ek) => savedEntityKeys.has(ek));
    const liveDom = extractDomain(lt.url).toLowerCase();
    const sharesDevDomain =
      savedDomains.has(liveDom) &&
      liveDom !== 'google.com' &&
      liveDom !== 'youtube.com' &&
      liveDom !== 'github.com';
    const sharesNoteTerm = lt.title
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 5)
      .some((w) => noteWords.has(w));

    if (sharesEntity || sharesDevDomain || sharesNoteTerm) {
      newRelatedTabs.push(lt);
      windowSet.add(lt.windowIndex);
    }
  }

  const missingSavedCount = Math.max(0, workspace.tabs.length - openMatches.length);
  const hasDrift = openMatches.length > 0 || newRelatedTabs.length > 0;

  return {
    workspaceId: workspace.id,
    openMatches,
    newRelatedTabs: newRelatedTabs.slice(0, 10),
    missingSavedCount,
    windowIndices: [...windowSet].sort((a, b) => a - b),
    hasDrift
  };
}
