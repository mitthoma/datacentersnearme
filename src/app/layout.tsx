import type { Metadata, Viewport } from 'next';
import { Doto, Instrument_Sans } from 'next/font/google';
import './globals.css';

const dots = Doto({ subsets: ['latin'], display: 'swap', variable: '--font-dots' });
const sans = Instrument_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });

const NAME = 'Data Centers Near Me';
const DESCRIPTION = 'See every mapped data center near a U.S. address, then compare its county with others on jobs, pay, housing costs, electricity prices, outages, drought, air quality and more. Open data, with a source on every number.';
const REPO = 'https://github.com/mitthoma/datacentersnearme';

export const metadata: Metadata = {
  title: { default: NAME, template: `%s | ${NAME}` },
  description: DESCRIPTION,
  openGraph: { type: 'website', siteName: NAME, title: NAME, description: DESCRIPTION },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#08080a' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${dots.variable} ${sans.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="top">
          <span className="brand">
            <span className="brand-mark" aria-hidden="true" />
            {NAME}
          </span>
          <nav aria-label="Primary">
            <a href="#groups">With and without</a>
            <a href="#compare">Compare a county</a>
            <a href="#sources">Sources</a>
            <a href="#notes">What this is</a>
            <a href={REPO}>Code and data</a>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <p>
            Built by <a href="https://mitchell-codes.com">Mitchell Thomas</a>. Map data ©{' '}
            <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Open Database License.
            County figures from U.S. government sources, <a href="#sources">each listed with a link</a>.
          </p>
          <p>
            Something wrong or missing? <a href={`${REPO}/issues/new`}>Open an issue</a>, or{' '}
            <a href="https://www.openstreetmap.org/fixthemap">fix it on the map itself</a>.
          </p>
        </footer>
      </body>
    </html>
  );
}
