import type { Dictionary } from '@/i18n/dictionaries';
import { Section } from './section';

export function HowToPlay({ text }: { text: Dictionary['play'] }) {
  return (
    <Section id="play" title={text.title}>
      <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {text.steps.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center bg-empty-cell font-display font-bold"
            >
              {index + 1}
            </span>
            <div>
              <h3 className="font-semibold">{step.title}</h3>
              <p className="text-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
