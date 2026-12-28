import Image from 'next/image';
import type { Dictionary } from '@/i18n/dictionaries';
import { screenshotNames, screenshots } from '@/lib/screenshots';
import { Section } from './section';

export function ScreenshotList({ text }: { text: Dictionary['screens'] }) {
  return (
    <Section id="screens" title={text.title}>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {screenshotNames.map((name) => {
          const image = screenshots[name];
          return (
            <li key={name}>
              <figure>
                {image ? (
                  <Image
                    src={image}
                    alt={text.names[name]}
                    sizes="(min-width: 768px) 33vw, 50vw"
                    className="h-auto w-full rounded-card border border-border"
                  />
                ) : (
                  <div className="grid aspect-[9/19] place-items-center rounded-card border-2 border-dashed border-field-border p-4 text-center text-muted">
                    {text.pending}
                  </div>
                )}
                <figcaption className="mt-2 text-sm">
                  {text.names[name]}
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
