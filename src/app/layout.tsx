import type { Metadata, Viewport } from 'next';
import { Doto, Instrument_Sans } from 'next/font/google';
import './globals.css';

const dots = Doto({ subsets: ['latin'], display: 'swap', variable: '--font-dots' });
const sans = Instrument_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });

const NAME = 'Data Centers Near Me';
const DESCRIPTION = 'Type a U.S. address and see every mapped data center around it: who runs it and how big it is. Built on open map data, with the gaps stated.';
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
            <a href="#notes">What this is</a>
            <a href={REPO}>Code and data</a>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <p>
            Built by <a href="https://mitchell-codes.com">Mitchell Thomas</a>. Map data ©{' '}
            <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, Open Database License.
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
