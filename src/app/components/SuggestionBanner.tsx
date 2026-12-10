import React from 'react';
import { ArrowRight, Briefcase, Check, Code2, Sparkles, X } from 'lucide-react';
import { TabGroupSuggestion } from '../types';
import { extractDomain } from '../../utils/url';

interface SuggestionBannerProps {
  suggestion: TabGroupSuggestion;
  onSelectGroup: (suggestion: TabGroupSuggestion) => void;
  onSaveDirectly: (suggestion: TabGroupSuggestion) => void;
  onDismiss: (id: string) => void;
}

export const SuggestionBanner: React.FC<SuggestionBannerProps> = ({
  suggestion,
  onSelectGroup,
  onSaveDirectly,
  onDismiss
}) => {
  const isCareer = /intern|career|job|application/i.test(suggestion.suggestedName + suggestion.reason);
  const isDev = /debug|docs|oauth|api|code|research/i.test(suggestion.suggestedName + suggestion.reason);
  const GroupIcon = isCareer ? Briefcase : isDev ? Code2 : Sparkles;

  const previewTabs = suggestion.tabs.slice(0, 5);
  const extraCount = Math.max(0, suggestion.tabs.length - 5);

  return (
    <section className="suggestion-box" aria-label={`Suggested group: ${suggestion.suggestedName}`}>
      <div className="suggestion-top">
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <span className="suggestion-icon-badge" aria-hidden="true">
            <GroupIcon size={18} />
          </span>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
              <h3 className="suggestion-title" style={{ margin: 0 }}>{suggestion.suggestedName}</h3>
              <span className="badge">{suggestion.tabs.length} tabs</span>
            </div>
            <p className="suggestion-reason">{suggestion.reason}</p>

            <div className="popup-favicon-row" style={{ margin: '10px 0 4px' }}>
              {previewTabs.map((t, i) => (
                <span key={`${t.url}-${i}`} className="popup-favicon-chip" title={t.title}>
                  {t.faviconUrl ? (
                    <img src={t.faviconUrl} alt="" style={{ width: 14, height: 14 }} />
                  ) : (
                    (extractDomain(t.url)[0] || '?').toUpperCase()
                  )}
                </span>
              ))}
              {extraCount > 0 && <span className="popup-favicon-chip">+{extraCount}</span>}
            </div>
          </div>
        </div>

        <div className="suggestion-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onSelectGroup(suggestion)}
          >
            Select tabs
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onSaveDirectly(suggestion)}
          >
            <Check size={14} />
            Save group
            <ArrowRight size={13} className="btn-arrow" />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onDismiss(suggestion.id)}
            aria-label={`Dismiss suggestion ${suggestion.suggestedName}`}
            title="Dismiss suggestion"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {suggestion.signals.length > 0 && (
        <div className="suggestion-signals">
          {suggestion.signals.map((sig) => (
            <span key={sig} className="signal-tag">
              {sig}
            </span>
          ))}
        </div>
      )}
    </section>
  );
};
