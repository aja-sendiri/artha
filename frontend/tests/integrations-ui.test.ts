import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntegrationCard } from '@/features/settings/components/integrations/integration-card';
import {
  INTEGRATIONS_CATALOG,
  integrationConnectorParser,
  matchesIntegrationSearch,
} from '@/features/settings/components/integrations/integrations-catalog';

describe('integrations catalog and card UI', () => {
  test('matches integrations by name, provider, category, and keywords', () => {
    const gmail = INTEGRATIONS_CATALOG.find((item) => item.id === 'gmail')!;
    const workspace = INTEGRATIONS_CATALOG.find((item) => item.id === 'google-workspace')!;

    expect(matchesIntegrationSearch(gmail, '')).toBe(true);
    expect(matchesIntegrationSearch(gmail, 'inbox')).toBe(true);
    expect(matchesIntegrationSearch(gmail, 'sheets')).toBe(false);
    expect(matchesIntegrationSearch(workspace, 'spreadsheet')).toBe(true);
    expect(matchesIntegrationSearch(workspace, 'docs')).toBe(true);
  });

  test('validates ?connector= URL param strictly', () => {
    expect(integrationConnectorParser.parse('gmail')).toBe('gmail');
    expect(integrationConnectorParser.parse('google-workspace')).toBe('google-workspace');
    expect(integrationConnectorParser.parse('unknown')).toBeNull();
  });

  test('renders compact IntegrationCard with brand image and concise status badge', () => {
    const gmail = INTEGRATIONS_CATALOG.find((item) => item.id === 'gmail')!;
    const html = renderToStaticMarkup(
      createElement(IntegrationCard, {
        item: gmail,
        state: 'connected',
        subtitle: 'toko@example.com',
        onSelect: () => {},
      }),
    );
    expect(html).toContain('Gmail');
    expect(html).toContain('Terhubung');
    expect(html).toContain('toko@example.com');
    expect(html).toContain('<img');
    expect(html).not.toContain('Sync otomatis');
    expect(html).not.toContain('Kotak Masuk Tersinkron');
  });

  test('validates Google OAuth auth URL strictly to https://accounts.google.com origin', async () => {
    const { isGoogleWorkspaceAuthUrlResponse } = await import(
      '@/features/settings/api/google-workspace-api'
    );
    expect(
      isGoogleWorkspaceAuthUrlResponse({
        url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc',
      }),
    ).toBe(true);
    expect(isGoogleWorkspaceAuthUrlResponse({ url: 'javascript:alert(1)' })).toBe(false);
    expect(isGoogleWorkspaceAuthUrlResponse({ url: 'http://accounts.google.com/o/oauth2/v2/auth' })).toBe(false);
    expect(isGoogleWorkspaceAuthUrlResponse({ url: 'https://evil.example.com/o/oauth2' })).toBe(false);
  });

  test('disables Supabase detectSessionInUrl on both Gmail and Google Workspace OAuth callbacks', async () => {
    const { shouldDetectSessionInUrl } = await import('@/lib/supabase');
    expect(shouldDetectSessionInUrl('/auth/callback')).toBe(true);
    expect(shouldDetectSessionInUrl('/settings')).toBe(true);
    expect(shouldDetectSessionInUrl('/settings/gmail')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/gmail/')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/integrations/google')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/integrations/google/')).toBe(false);
  });
});
