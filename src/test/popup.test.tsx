import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PopupApp } from '../popup/PopupApp';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  cleanup();
  clearChromeMock();
});

describe('Context extension popup', () => {
  it('shows suggested group, quick-saves, and resumes a saved workspace from popup', async () => {
    const { mockChrome, storageMap } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => [
          {
            id: 1,
            focused: true,
            tabs: [
              { id: 11, index: 0, title: 'Acme Robotics Careers', url: 'https://acmerobotics.example/careers', pinned: false, active: true },
              { id: 12, index: 1, title: 'Acme Robotics SWE Intern', url: 'https://boards.greenhouse.io/acmerobotics/jobs/1', pinned: false, active: false }
            ]
          }
        ]),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        create: vi.fn(async () => ({ id: 88, tabs: [{ id: 801 }] })),
        update: vi.fn(async () => ({}))
      } as unknown as typeof chrome.windows
    });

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
          id: 'ws-existing',
          name: 'Auth Debug',
          contextNote: 'Checked token refresh flow',
          nextStep: 'Inspect cookie SameSite flag',
          tabs: [
            { id: 't1', title: 'MDN Cookies', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Cookies', position: 0, pinned: false }
          ],
          createdAt: 1000,
          updatedAt: 2000
        }
      ]
    };

    render(<PopupApp />);

    expect(await screen.findByText(/Suggested group · 2 tabs/i)).toBeInTheDocument();
    expect(screen.getByText(/Auth Debug/i)).toBeInTheDocument();
    expect(screen.getByText(/Next: Inspect cookie SameSite flag/i)).toBeInTheDocument();

    // Resume existing workspace directly from popup
    fireEvent.click(screen.getByRole('button', { name: /Resume/i }));
    await waitFor(() => {
      expect(mockChrome.windows.create).toHaveBeenCalledTimes(1);
    });
  });
});
