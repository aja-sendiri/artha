import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ErrorBoundary } from '@/components/custom/error-boundary';

describe('ErrorBoundary', () => {
  test('renders children when there is no error', () => {
    const html = renderToStaticMarkup(
      createElement(ErrorBoundary, null, createElement('span', null, 'Konten aman')),
    );
    expect(html).toContain('Konten aman');
    expect(html).not.toContain('role="alert"');
  });

  test('switches to Bahasa Indonesia alert fallback using semantic tokens on error', () => {
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true });

    const boundary = new ErrorBoundary({
      children: createElement('span', null, 'Tidak tampil'),
      fallbackTitle: 'Judul khusus gangguan',
      fallbackDescription: 'Deskripsi gangguan uji.',
    });
    boundary.state = { hasError: true };

    const html = renderToStaticMarkup(createElement('div', null, boundary.render()));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Judul khusus gangguan');
    expect(html).toContain('Deskripsi gangguan uji.');
    expect(html).toContain('Muat ulang halaman');
    expect(html).toContain('bg-destructive-soft');
    expect(html).toContain('text-destructive-soft-foreground');
  });
});
