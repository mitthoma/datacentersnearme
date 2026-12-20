// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import RootLayout, { metadata, viewport } from './layout';

vi.mock('next/font/google', () => ({
  Doto: () => ({ variable: 'font-dots' }),
  Instrument_Sans: () => ({ variable: 'font-sans' }),
}));

function page() {
  const html = renderToStaticMarkup(
    <RootLayout>
      <p>content</p>
    </RootLayout>,
  );
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('the layout', () => {
  test('names the site, describes it, and sets the dark theme colour', () => {
    expect(metadata.title).toEqual({ default: 'Data Centers Near Me', template: '%s | Data Centers Near Me' });
    expect(metadata.description).toMatch(/^See every mapped data center near a U\.S\. address/);
    expect(metadata.openGraph).toMatchObject({ type: 'website', siteName: 'Data Centers Near Me', title: 'Data Centers Near Me' });
    expect(viewport).toEqual({ width: 'device-width', initialScale: 1, themeColor: '#08080a' });
  });

  test('is in English and carries both fonts', () => {
    const doc = page();
    expect(doc.documentElement.lang).toBe('en');
    expect(doc.documentElement.className).toBe('font-dots font-sans');
  });

  test('the first link skips to the content, which is the main landmark', () => {
    const doc = page();
    const first = doc.body.querySelector('a');
    expect(first?.textContent).toBe('Skip to content');
    expect(first?.getAttribute('href')).toBe('#main');
    expect(doc.querySelector('main#main')?.textContent).toBe('content');
  });

  test('the navigation jumps to each part of the page and to the code', () => {
    const nav = page().querySelector('nav[aria-label="Primary"]')!;
    expect([...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['With and without', '#story'],
      ['One county', '#compare'],
      ['Sources', '#sources'],
      ['Code and data', 'https://github.com/mitthoma/datacentersnearme'],
    ]);
  });

  test('the footer credits the map and says where to report a mistake', () => {
    const links = [...page().querySelectorAll('footer a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual([
      'https://mitchell-codes.com',
      'https://www.openstreetmap.org/copyright',
      '#sources',
      'https://github.com/mitthoma/datacentersnearme/issues/new',
      'https://www.openstreetmap.org/fixthemap',
    ]);
  });
});
