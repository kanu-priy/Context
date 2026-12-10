import { describe, expect, it } from 'vitest';
import { LiveTab } from '../app/types';
import { suggestTabGroups } from '../grouping/similarity';
import { extractDomain } from '../utils/url';

function makeTab(
  partial: Partial<LiveTab> & { title: string; url: string; position: number }
): LiveTab {
  return {
    windowId: 1,
    windowIndex: 1,
    isFocusedWindow: true,
    domain: extractDomain(partial.url),
    pinned: false,
    active: false,
    isDuplicate: false,
    duplicateOfCount: 1,
    isInternal: false,
    isRestricted: false,
    ...partial
  };
}

describe('Smart tab similarity grouping', () => {
  it('groups cross-domain tabs belonging to the same internship task with an explanation', () => {
    const tabs: LiveTab[] = [
      makeTab({
        position: 0,
        title: 'Acme Robotics — Careers',
        url: 'https://acmerobotics.example.com/careers'
      }),
      makeTab({
        position: 1,
        title: 'Software Engineering Intern — Acme Robotics',
        url: 'https://boards.greenhouse.io/acmerobotics/jobs/123'
      }),
      makeTab({
        position: 2,
        title: 'Acme Robotics Engineering Blog',
        url: 'https://engineering.acmerobotics.example.com/telemetry'
      }),
      makeTab({
        position: 3,
        title: 'Jordan Lee — Recruiter at Acme Robotics | LinkedIn',
        url: 'https://www.linkedin.com/in/jordan-lee-acme'
      }),
      makeTab({
        position: 4,
        title: 'Daily Mix 4 — Spotify',
        url: 'https://open.spotify.com/playlist/abc'
      }),
      makeTab({
        position: 5,
        title: 'Weather Forecast — Local News',
        url: 'https://weather.example.net/forecast'
      })
    ];

    const suggestions = suggestTabGroups(tabs);
    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    const top = suggestions[0];
    expect(top.tabs).toHaveLength(4);
    expect(top.tabs.map((t) => t.url)).not.toContain('https://open.spotify.com/playlist/abc');
    expect(top.tabs.map((t) => t.url)).not.toContain('https://weather.example.net/forecast');
    expect(top.reason.toLowerCase()).toContain('acme');
    expect(top.signals.length).toBeGreaterThan(0);
  });

  it('does not blindly group unrelated tabs merely for sharing a generic domain', () => {
    const tabs: LiveTab[] = [
      makeTab({
        position: 0,
        title: 'React Compiler Notes',
        url: 'https://github.com/facebook/react/issues/1'
      }),
      makeTab({
        position: 1,
        title: 'Sourdough Bread Recipe',
        url: 'https://github.com/baker/recipes/blob/main/sourdough.md'
      }),
      makeTab({
        position: 2,
        title: 'Cat Videos Compilation',
        url: 'https://www.youtube.com/watch?v=111'
      }),
      makeTab({
        position: 3,
        title: 'Linear Algebra Lecture 4',
        url: 'https://www.youtube.com/watch?v=222'
      })
    ];

    const suggestions = suggestTabGroups(tabs);
    expect(suggestions).toHaveLength(0);
  });
});
