import type { Dictionary } from '@/i18n/dictionaries';
import { releasesUrl } from '@/lib/links';
import { Section } from './section';

export function Download({ text }: { text: Dictionary['download'] }) {
  return (
    <Section id="download" title={text.title}>
      <p className="mb-4 max-w-xl">{text.body}</p>
      <a
        href={releasesUrl}
        className="inline-flex min-h-13 items-center rounded-control bg-accent px-6 font-semibold text-on-accent"
      >
        {text.button}
      </a>
      <p className="mt-4 text-sm text-muted">{text.license}</p>
    </Section>
  );
}
