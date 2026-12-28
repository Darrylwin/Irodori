import type { Dictionary } from '@/i18n/dictionaries';
import { Section } from './section';

export function Limits({ text }: { text: Dictionary['limits'] }) {
  return (
    <Section id="limits" title={text.title}>
      <ul className="grid list-[square] gap-x-10 gap-y-2 pl-5 md:grid-cols-2">
        {text.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}
