import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Logo } from '@/components/logo';
import { inviteText } from '@/i18n/dictionaries/invite';
import { negotiateLocale } from '@/i18n/locales';
import { appInviteLink } from '@/lib/invite';

const buttonClass =
  'inline-flex min-h-13 items-center justify-center rounded-control px-6 font-semibold';

async function visitorLocale() {
  return negotiateLocale((await headers()).get('accept-language'));
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: `${inviteText[await visitorLocale()].title} · Irodori`,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function Invite({ params }: PageProps<'/i/[token]'>) {
  // The token only goes into the link: never shown, logged or sent elsewhere.
  const link = appInviteLink((await params).token);
  const locale = await visitorLocale();
  const text = inviteText[locale];
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-4 text-center">
      <Logo className="mx-auto size-24" />
      <h1 className="font-display text-3xl font-bold">{text.title}</h1>
      <p>{link ? text.body : text.invalid}</p>
      {link ? (
        <a href={link} className={`${buttonClass} bg-accent text-on-accent`}>
          {text.open}
        </a>
      ) : null}
      <a
        href={`/${locale}#download`}
        className={`${buttonClass} border border-field-border`}
      >
        {text.download}
      </a>
    </main>
  );
}
