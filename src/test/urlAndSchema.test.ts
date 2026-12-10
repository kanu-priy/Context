import { describe, expect, it } from 'vitest';
import {
  extractDomain,
  normalizeUrlForComparison,
  validateSafeUrl
} from '../utils/url';
import {
  buildExportEnvelope,
  createEmptyStore,
  migrateAndValidateStore,
  parseImportPayload
} from '../storage/schema';
import {
  addWorkspaceToStore,
  createWorkspaceRecord,
  updateWorkspaceInStore
} from '../workspace/workspaceService';

describe('URL safety & normalization', () => {
  it('blocks unsafe URL schemes and malformed URLs', () => {
    expect(validateSafeUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateSafeUrl('data:text/html,<script>alert(1)</script>').valid).toBe(false);
    expect(validateSafeUrl('chrome://settings').valid).toBe(false);
    expect(validateSafeUrl('not a url').valid).toBe(false);
    expect(validateSafeUrl('').valid).toBe(false);
  });

  it('accepts valid http/https URLs and strips tracking parameters when comparing duplicates', () => {
    const valid = validateSafeUrl('https://example.com/jobs/swe?id=42');
    expect(valid.valid).toBe(true);
    expect(extractDomain('https://www.example.com/jobs')).toBe('example.com');

    const a = normalizeUrlForComparison('https://oauth.net/2/pkce/?utm_source=newsletter&ref_src=x');
    const b = normalizeUrlForComparison('https://oauth.net/2/pkce');
    expect(a).toBe(b);
  });
});

describe('Schema migration, validation & export/import', () => {
  it('migrates malformed store safely and generates stable UUIDs', () => {
    const migrated = migrateAndValidateStore({
      workspaces: [
        { name: '', tabs: [] },
        {
          id: 'ws-1',
          name: 'Valid Workspace',
          contextNote: 'Checked API docs',
          nextStep: 'Write tests',
          tabs: [
            { url: 'https://example.com/b', title: 'B', position: 1, pinned: false },
            { url: 'https://example.com/a', title: 'A', position: 0, pinned: true }
          ]
        }
      ],
      settings: { theme: 'dark', onboardingCompleted: true }
    });

    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.workspaces).toHaveLength(1);
    expect(migrated.workspaces[0].tabs[0].title).toBe('A');
    expect(migrated.workspaces[0].tabs[0].pinned).toBe(true);
    expect(migrated.settings.theme).toBe('dark');
    expect(migrated.settings.onboardingCompleted).toBe(true);
    expect(migrated.groupCorrections.lockedGroups).toEqual([]);
  });

  it('round-trips workspace data through export and import', () => {
    const empty = createEmptyStore();
    const ws = createWorkspaceRecord({
      name: 'Internship Search',
      contextNote: 'Read job description',
      nextStep: 'Upload resume',
      tabs: [
        { title: 'Careers', url: 'https://acme.example/careers', pinned: true },
        { title: 'Job', url: 'https://acme.example/job', pinned: false }
      ]
    });
    const populated = addWorkspaceToStore(empty, ws);
    const updated = updateWorkspaceInStore(populated, ws.id, {
      nextStep: 'Submit form by Friday'
    });

    const json = JSON.stringify(buildExportEnvelope(updated));
    const parsed = parseImportPayload(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workspaces).toHaveLength(1);
      expect(parsed.workspaces[0].name).toBe('Internship Search');
      expect(parsed.workspaces[0].nextStep).toBe('Submit form by Friday');
      expect(parsed.workspaces[0].tabs).toHaveLength(2);
    }
  });

  it('rejects invalid import payloads cleanly', () => {
    expect(parseImportPayload('{not json').ok).toBe(false);
    expect(parseImportPayload('{"hello":"world"}').ok).toBe(false);
  });
});
