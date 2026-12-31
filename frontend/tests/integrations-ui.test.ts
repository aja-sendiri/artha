import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntegrationCard } from '@/features/settings/components/integrations/integration-card';
import {
  GOOGLE_WORKSPACE_PRODUCTS,
  INTEGRATIONS_CATALOG,
  integrationConnectorParser,
  matchesIntegrationSearch,
  resolveLegacyIntegrationConnector,
} from '@/features/settings/components/integrations/integrations-catalog';

describe('integrations catalog and card UI', () => {
  test('keeps one Google Workspace card with three clickable product sub-items and splits Telegram/Webhook', () => {
    const ids = INTEGRATIONS_CATALOG.map((item) => item.id);
    expect(ids).toEqual([
      'gmail',
      'google-workspace',
      'google-calendar',
      'telegram',
      'webhook',
    ]);
    expect(GOOGLE_WORKSPACE_PRODUCTS.map((p) => p.id)).toEqual(['drive', 'sheets', 'docs']);
    expect(
      INTEGRATIONS_CATALOG.find((item) => item.id === 'google-calendar')?.availability,
    ).toBe('available');
    expect(INTEGRATIONS_CATALOG.find((item) => item.id === 'telegram')?.availability).toBe(
      'available',
    );
    expect(INTEGRATIONS_CATALOG.find((item) => item.id === 'webhook')?.availability).toBe(
      'coming_soon',
    );
  });

  test('matches integrations by name, provider, category, and keywords', () => {
    const gmail = INTEGRATIONS_CATALOG.find((item) => item.id === 'gmail')!;
    const workspace = INTEGRATIONS_CATALOG.find((item) => item.id === 'google-workspace')!;
    const calendar = INTEGRATIONS_CATALOG.find((item) => item.id === 'google-calendar')!;
    const telegram = INTEGRATIONS_CATALOG.find((item) => item.id === 'telegram')!;

    expect(matchesIntegrationSearch(gmail, '')).toBe(true);
    expect(matchesIntegrationSearch(gmail, 'inbox')).toBe(true);
    expect(matchesIntegrationSearch(gmail, 'sheets')).toBe(false);
    expect(matchesIntegrationSearch(workspace, 'spreadsheet')).toBe(true);
    expect(matchesIntegrationSearch(workspace, 'docs')).toBe(true);
    expect(matchesIntegrationSearch(calendar, 'jadwal')).toBe(true);
    expect(matchesIntegrationSearch(telegram, 'bot')).toBe(true);
  });

  test('validates ?connector= URL param strictly and aliases legacy webhook-telegram', () => {
    expect(integrationConnectorParser.parse('gmail')).toBe('gmail');
    expect(integrationConnectorParser.parse('google-workspace')).toBe('google-workspace');
    expect(integrationConnectorParser.parse('google-calendar')).toBe('google-calendar');
    expect(integrationConnectorParser.parse('telegram')).toBe('telegram');
    expect(integrationConnectorParser.parse('webhook')).toBe('webhook');
    expect(integrationConnectorParser.parse('unknown')).toBeNull();
    expect(resolveLegacyIntegrationConnector('webhook-telegram')).toBe('telegram');
    expect(resolveLegacyIntegrationConnector('google-calendar')).toBe('google-calendar');
    expect(resolveLegacyIntegrationConnector('invalid')).toBeNull();
  });

  test('renders compact IntegrationCard with brand image and error badge only when needed', () => {
    const gmail = INTEGRATIONS_CATALOG.find((item) => item.id === 'gmail')!;
    const connectedHtml = renderToStaticMarkup(
      createElement(IntegrationCard, {
        item: gmail,
        state: 'connected',
        subtitle: 'toko@example.com',
        onSelect: () => {},
      }),
    );
    expect(connectedHtml).toContain('Gmail');
    expect(connectedHtml).not.toContain('Terhubung');
    expect(connectedHtml).toContain('toko@example.com');
    expect(connectedHtml).toContain('<img');
    expect(connectedHtml).not.toContain('Sync otomatis');
    expect(connectedHtml).not.toContain('Kotak Masuk Tersinkron');

    const errorHtml = renderToStaticMarkup(
      createElement(IntegrationCard, {
        item: gmail,
        state: 'needs_reconnect',
        subtitle: 'toko@example.com',
        onSelect: () => {},
      }),
    );
    expect(errorHtml).toContain('Perlu hubungkan ulang');

    const telegram = INTEGRATIONS_CATALOG.find((item) => item.id === 'telegram')!;
    const telegramHtml = renderToStaticMarkup(
      createElement(IntegrationCard, {
        item: telegram,
        state: 'disconnected',
        onSelect: () => {},
      }),
    );
    expect(telegramHtml).toContain('Telegram Bot');
    expect(telegramHtml).toContain('<img');
  });

  test('validates Google OAuth and Telegram deep link URLs strictly', async () => {
    const { isGoogleWorkspaceAuthUrlResponse } = await import(
      '@/features/settings/api/google-workspace-api'
    );
    const { isGoogleCalendarAuthUrlResponse } = await import(
      '@/features/settings/api/google-calendar-api'
    );
    const { isTelegramDeepLinkUrl } = await import('@/features/settings/api/telegram-api');

    expect(
      isGoogleWorkspaceAuthUrlResponse({
        url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc',
      }),
    ).toBe(true);
    expect(isGoogleWorkspaceAuthUrlResponse({ url: 'javascript:alert(1)' })).toBe(false);
    expect(isGoogleCalendarAuthUrlResponse({ url: 'https://accounts.google.com/o/oauth2/v2/auth' })).toBe(true);
    expect(isGoogleCalendarAuthUrlResponse({ url: 'https://evil.example.com/auth' })).toBe(false);
    expect(isTelegramDeepLinkUrl('https://t.me/ArthaBot?start=abc_123-XYZ')).toBe(true);
    expect(isTelegramDeepLinkUrl('https://t.me/ArthaBot')).toBe(false);
    expect(isTelegramDeepLinkUrl('https://evil.example.com/ArthaBot?start=abc')).toBe(false);
  });

  test('disables Supabase detectSessionInUrl on Gmail, Workspace, and Calendar OAuth callbacks', async () => {
    const { shouldDetectSessionInUrl } = await import('@/lib/supabase');
    expect(shouldDetectSessionInUrl('/auth/callback')).toBe(true);
    expect(shouldDetectSessionInUrl('/settings')).toBe(true);
    expect(shouldDetectSessionInUrl('/settings/gmail')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/gmail/')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/integrations/google')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/integrations/google/')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/integrations/google-calendar')).toBe(false);
    expect(shouldDetectSessionInUrl('/settings/integrations/google-calendar/')).toBe(false);
  });
});
