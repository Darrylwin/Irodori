import type { Metadata } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';
import { notFound } from 'next/navigation';
import { SiteHeader } from '@/components/site-header';
import { dictionaries } from '@/i18n/dictionaries';
import { hasLocale, locales } from '@/i18n/locales';
import '../globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
});

// Set by Vercel. Sharing images need absolute addresses.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const metadataBase = new URL(
  host ? `https://${host}` : 'http://localhost:3001',
);

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: LayoutProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return {
    ...dictionaries[lang].meta,
    metadataBase,
    openGraph: { type: 'website', siteName: 'Irodori', locale: lang },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<'/[lang]'>) {
  const { lang } = await params;
  if (!hasLocale(lang)) {
    notFound();
  }
  const { header } = dictionaries[lang];
  return (
    <html lang={lang} className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="font-sans antialiased">
        <a
          href="#content"
          className="sr-only rounded-control bg-surface px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        >
          {header.skipToContent}
        </a>
        <SiteHeader locale={lang} text={header} />
        <main id="content" className="mx-auto w-full max-w-6xl px-4 sm:px-8">
          {children}
        </main>
      </body>
    </html>
  );
}
