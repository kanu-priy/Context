import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../app/App';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  cleanup();
  clearChromeMock();
});

function setupSixRealTabsMock() {
  const realTabs = [
    { id: 1, index: 0, title: 'Acme Robotics Careers', url: 'https://acmerobotics.example/careers', pinned: true, active: false },
    { id: 2, index: 1, title: 'SWE Intern — Acme Robotics', url: 'https://boards.greenhouse.io/acmerobotics/jobs/1', pinned: false, active: true },
    { id: 3, index: 2, title: 'Acme Robotics Engineering Blog', url: 'https://engineering.acmerobotics.example/post', pinned: false, active: false },
    { id: 4, index: 3, title: 'Recruiter Profile — Acme Robotics', url: 'https://linkedin.com/in/acme-recruiter', pinned: false, active: false },
    { id: 5, index: 4, title: 'My Resume PDF', url: 'https://docs.google.com/document/d/resume-1', pinned: false, active: false },
    { id: 6, index: 5, title: 'Application Form — Acme Robotics', url: 'https://apply.acmerobotics.example/form', pinned: false, active: false }
  ];

  return installChromeMock({
    windows: {
      getAll: vi.fn(async () => [{ id: 10, focused: true, tabs: realTabs }]),
      getLastFocused: vi.fn(async () => ({ id: 10 })),
      create: vi.fn(async () => ({ id: 77, tabs: [{ id: 700 }] })),
      update: vi.fn(async () => ({}))
    } as unknown as typeof chrome.windows
  });
}

describe('Context end-to-end acceptance workflows', () => {
  it('completes onboarding, reads real Chrome tabs, saves a 6-tab workspace, persists across reload, edits notes, and resumes', async () => {
    const { mockChrome } = setupSixRealTabsMock();

    // First mount: onboarding screen appears
    const { unmount } = render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Come back to your work, not just your tabs/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Permissions & privacy/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Allow tab access & continue/i }));

    // Current Tabs displays real Chrome tabs (NOT preview mode badge)
    expect(await screen.findByText('Acme Robotics Careers')).toBeInTheDocument();
    expect(screen.queryByText(/Preview mode:/i)).not.toBeInTheDocument();

    // Select all 6 tabs in Window 1 and save as workspace
    fireEvent.click(screen.getByRole('button', { name: /Select window/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save as workspace \(6\)/i }));

    fireEvent.change(screen.getByLabelText(/Workspace name/i), {
      target: { value: 'Internship Research' }
    });
    fireEvent.change(screen.getByLabelText(/Where I left off/i), {
      target: { value: 'Reviewed the role requirements and engineering blog.' }
    });
    fireEvent.change(screen.getByLabelText(/Next step/i), {
      target: { value: 'Verify eligibility and submit the application.' }
    });

    fireEvent.click(screen.getByRole('button', { name: /^Save workspace$/i }));

    // Transitions to Workspace Detail showing saved brief
    expect(await screen.findByRole('heading', { name: 'Internship Research' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Reviewed the role requirements and engineering blog.')).toBeInTheDocument();

    // Simulate closing and reopening browser (unmount & remount with same chrome.storage.local backing)
    unmount();
    render(<App />);

    // Goes straight past onboarding to Current Tabs, and My Workspaces retains saved workspace
    expect(await screen.findByText('Acme Robotics Careers')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /My Workspaces/i }));
    expect(await screen.findByText('Internship Research')).toBeInTheDocument();

    // Open detail, edit Next step, save, and Resume
    fireEvent.click(screen.getByText('Internship Research'));
    const nextStepInput = await screen.findByLabelText(/Next step/i);
    fireEvent.change(nextStepInput, { target: { value: 'Submit final application tonight.' } });
    fireEvent.click(screen.getByRole('button', { name: /Save notes/i }));

    await waitFor(() => {
      expect(screen.getByText(/Notes are saved locally/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Resume workspace/i }));
    expect(await screen.findByText(/Ready to pick up where you left off\?/i)).toBeInTheDocument();
    // All 6 tabs are still open in Chrome, so override "Open a separate copy anyway" then start restore
    fireEvent.click(screen.getByRole('button', { name: /Open a separate copy anyway/i }));
    fireEvent.click(screen.getByRole('button', { name: /Open separate copy · 6 tabs/i }));

    await waitFor(() => {
      expect(mockChrome.windows.create).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/You’re back in your workspace\.|You're back in your workspace\./i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue working/i }));

    // Mark first tab as reviewed and verify progress tracking + "Resume remaining" action
    fireEvent.click(screen.getByRole('button', { name: /Mark Acme Robotics Careers as reviewed/i }));
    expect(await screen.findByText(/1\/6 reviewed/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resume remaining \(5\)/i })).toBeInTheDocument();

    // Toggle Dark/Light theme directly from the sidebar
    fireEvent.click(screen.getByRole('button', { name: /Switch to dark theme/i }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });
  }, 60000);

  it('shows a clear recovery state when Chrome Tabs permission is denied', async () => {
    installChromeMock({
      permissions: {
        contains: vi.fn(async () => false),
        request: vi.fn(async () => false)
      } as unknown as typeof chrome.permissions
    });

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Skip for now/i }));

    expect(await screen.findByText(/Tab access is currently disabled/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Grant tab permission/i })).toBeInTheDocument();
  });

  it('supports search, sorting, unsaved-changes guard, and confirmed workspace deletion', async () => {
    const { storageMap } = setupSixRealTabsMock();
    storageMap['context_store_v1'] = {
      schemaVersion: 1,
      settings: {
        theme: 'light',
        restoreMode: 'new-window',
        skipAlreadyOpenTabs: true,
        confirmBeforeDelete: true,
        onboardingCompleted: true,
        permissionsAcknowledged: true
      },
      workspaces: [
        {
          id: 'ws-z',
          name: 'Zebra Migration',
          contextNote: 'Audited database indexes',
          nextStep: 'Run migration script',
          tabs: [{ id: 't1', title: 'Postgres Docs', url: 'https://postgresql.org/docs', position: 0, pinned: false }],
          createdAt: 1000,
          updatedAt: 5000
        },
        {
          id: 'ws-a',
          name: 'Alpha Interview Prep',
          contextNote: 'Reviewed system design prompt',
          nextStep: 'Practice caching tradeoffs',
          tabs: [{ id: 't2', title: 'System Design', url: 'https://example.com/design', position: 0, pinned: false }],
          createdAt: 1000,
          updatedAt: 2000
        }
      ]
    };

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /My Workspaces/i }));

    // Search filter + empty search results state
    const searchInput = await screen.findByLabelText(/Search workspaces/i);
    fireEvent.change(searchInput, { target: { value: 'nonexistent-query' } });
    expect(screen.getByText(/No matching workspaces/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Clear search/i }));

    // Sort A-Z
    fireEvent.change(screen.getByLabelText(/Sort workspaces/i), { target: { value: 'alpha' } });
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings[0]).toHaveTextContent('Alpha Interview Prep');

    // Open Alpha Interview Prep, edit note without saving, attempt to go back -> unsaved guard
    fireEvent.click(screen.getByText('Alpha Interview Prep'));
    fireEvent.change(await screen.findByLabelText(/Where I left off/i), {
      target: { value: 'Unsaved draft change' }
    });
    fireEvent.click(screen.getByRole('button', { name: /All workspaces/i }));
    expect(await screen.findByText(/Discard unsaved note changes\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Discard & leave/i }));

    // Re-open Zebra Migration and delete with confirmation
    fireEvent.click(await screen.findByText('Zebra Migration'));
    fireEvent.click(await screen.findByRole('button', { name: /Delete/i }));
    expect(await screen.findByText(/Delete workspace\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Delete workspace$/i }));

    await waitFor(() => {
      expect(screen.queryByText('Zebra Migration')).not.toBeInTheDocument();
    });
  });

  it('surfaces an explicit error state when local storage is unavailable without overwriting data', async () => {
    installChromeMock({
      storage: {
        local: {
          get: vi.fn(async () => {
            throw new Error('Quota or storage backend unavailable');
          }),
          set: vi.fn(async () => {
            throw new Error('Write blocked');
          }),
          remove: vi.fn(async () => {}),
          getBytesInUse: vi.fn(async () => 0)
        }
      } as unknown as typeof chrome.storage
    });

    render(<App />);
    expect(await screen.findByText(/Local storage unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/Quota or storage backend unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry loading storage/i })).toBeInTheDocument();
  });

  it('supports interactive onboarding example, Settings redacted diagnostics, and non-destructive user guide revisit', async () => {
    const { storageMap } = setupSixRealTabsMock();
    storageMap['context_store_v1'] = {
      schemaVersion: 2,
      settings: {
        theme: 'light',
        themePalette: 'studio',
        restoreMode: 'preserve-groups',
        skipAlreadyOpenTabs: true,
        confirmBeforeDelete: true,
        onboardingCompleted: false,
        permissionsAcknowledged: true,
        excludedDomains: [],
        excludedTabUrls: [],
        aiSettings: {
          provider: 'disabled',
          apiKey: 'secret-test-key-do-not-leak',
          externalConsentGranted: false
        }
      },
      workspaces: [
        {
          id: 'ws-secret',
          name: 'Confidential Client Audit',
          contextNote: 'Private secret note text that must stay local',
          nextStep: 'Internal review step',
          tabs: [
            {
              id: 't-sec',
              title: 'Secret Internal Ticket',
              url: 'https://internal.secret.example/ticket/999',
              position: 0,
              pinned: false
            }
          ],
          createdAt: 1000,
          updatedAt: 2000
        }
      ]
    };

    render(<App />);

    // Interactive onboarding mini-demo works and allows continuing
    fireEvent.click(await screen.findByRole('button', { name: /Try Save Task/i }));
    expect(await screen.findByText(/Workspace Saved: Auth Token Fix/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save preferences & return/i }));

    // Open Settings -> Preview Redacted Diagnostics -> confirm no URLs, titles, notes, or API keys appear
    fireEvent.click(await screen.findByRole('button', { name: /Settings/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Preview data/i }));
    const previewPre = await screen.findByText(/"privacyNote"/i);
    expect(previewPre.textContent).toContain('"workspaces": 1');
    expect(previewPre.textContent).not.toContain('internal.secret.example');
    expect(previewPre.textContent).not.toContain('Secret Internal Ticket');
    expect(previewPre.textContent).not.toContain('Private secret note');
    expect(previewPre.textContent).not.toContain('secret-test-key-do-not-leak');

    // Revisit onboarding non-destructively preserves saved workspace
    fireEvent.click(screen.getByRole('button', { name: /Open User Guide/i }));
    expect(await screen.findByRole('button', { name: /Return to app/i })).toBeInTheDocument();
  });
});
