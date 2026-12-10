import React, { useState } from 'react';
import { Check, Pin } from 'lucide-react';
import { extractDomain } from '../../utils/url';

interface TabRowProps {
  title: string;
  url: string;
  faviconUrl?: string;
  pinned?: boolean;
  isDuplicate?: boolean;
  isInternal?: boolean;
  isInvalidUrl?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  done?: boolean;
  onToggleDone?: () => void;
  actionSlot?: React.ReactNode;
}

export const TabRow: React.FC<TabRowProps> = ({
  title,
  url,
  faviconUrl,
  pinned = false,
  isDuplicate = false,
  isInternal = false,
  isInvalidUrl = false,
  selectable = false,
  selected = false,
  onToggleSelect,
  done,
  onToggleDone,
  actionSlot
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const domain = extractDomain(url);
  const initial = (domain[0] || title[0] || '?').toUpperCase();

  let displaySubtitle = domain;
  let displayTitle = title;
  try {
    const parsed = new URL(url);
    const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
    const suffix = `${cleanPath}${parsed.search ? parsed.search : ''}`;
    if (suffix && !isInternal) {
      displaySubtitle = `${domain}${suffix}`;
      if (title.trim().toLowerCase() === domain.toLowerCase()) {
        const prettySlug = decodeURIComponent(cleanPath.split('/').filter(Boolean).slice(-2).join(' / '))
          .replace(/[-_]+/g, ' ')
          .trim();
        if (prettySlug) displayTitle = prettySlug;
      }
    }
  } catch {
    // Keep default domain/title
  }

  return (
    <div className={`tab-row ${selected ? 'selected' : ''} ${done ? 'is-done' : ''}`}>
      {selectable && (
        <input
          type="checkbox"
          className="tab-checkbox"
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select ${title}`}
        />
      )}

      {onToggleDone && (
        <button
          type="button"
          className={`tab-done-btn ${done ? 'checked' : ''}`}
          onClick={onToggleDone}
          aria-pressed={Boolean(done)}
          aria-label={done ? `Mark ${title} as unfinished` : `Mark ${title} as reviewed`}
          title={done ? 'Reviewed (click to revisit)' : 'Mark tab reviewed'}
        >
          {done && <Check size={11} strokeWidth={3} />}
        </button>
      )}

      {faviconUrl && !imgFailed ? (
        <img
          src={faviconUrl}
          alt=""
          className="tab-favicon"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className="tab-favicon-fallback" aria-hidden="true">
          {initial}
        </span>
      )}

      <div className="tab-meta">
        <div className="tab-title" title={title}>
          {displayTitle}
        </div>
        <div className="tab-domain" title={url}>
          {displaySubtitle}
        </div>
      </div>

      <div className="tab-badges">
        {done && <span className="badge badge-done">Reviewed</span>}
        {pinned && (
          <span className="badge" title="Pinned tab">
            <Pin size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            Pinned
          </span>
        )}
        {isDuplicate && (
          <span className="badge badge-warning" title="Same URL is open more than once">
            Duplicate
          </span>
        )}
        {isInternal && (
          <span className="badge" title="Browser internal page">
            Browser page
          </span>
        )}
        {isInvalidUrl && (
          <span className="badge badge-danger" title="URL scheme is invalid or blocked">
            Invalid URL
          </span>
        )}
        {actionSlot}
      </div>
    </div>
  );
};
