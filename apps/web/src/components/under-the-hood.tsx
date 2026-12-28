import type { Dictionary } from '@/i18n/dictionaries';
import { sourceUrl } from '@/lib/links';
import { Section } from './section';

const sources = {
  authority: ['apps/api/src/infra/redis/scripts/paint.lua'],
  journal: [
    'apps/api/src/modules/engine/replay.ts',
    'apps/api/prisma/constraints.sql',
  ],
  resume: [
    'apps/api/src/modules/realtime/play.gateway.ts',
    'apps/mobile/lib/features/game/domain/game_reducer.dart',
  ],
  tests: [
    'apps/api/test/integration/room-engine.properties.spec.ts',
    'apps/api/test/e2e/realtime.e2e-spec.ts',
  ],
} as const;

const topics = ['authority', 'journal', 'resume', 'tests'] as const;

function Cells({ items }: { items: readonly string[] }) {
  return (
    <ol className="flex flex-wrap gap-1">
      {items.map((item) => (
        <li
          key={item}
          className="min-w-12 bg-empty-cell px-2 py-2 text-center text-sm font-semibold"
        >
          {item}
        </li>
      ))}
    </ol>
  );
}

export function UnderTheHood({ text }: { text: Dictionary['hood'] }) {
  return (
    <Section id="hood" title={text.title}>
      <figure className="mb-10">
        <div className="grid gap-3 md:grid-cols-3">
          {text.architecture.map((node) => (
            <div
              key={node.name}
              className="rounded-card border border-border bg-surface p-4"
            >
              <p className="font-display font-bold">{node.name}</p>
              <p className="text-sm text-muted">{node.role}</p>
            </div>
          ))}
        </div>
        <figcaption className="mt-3 text-sm text-muted">
          {text.architectureCaption}
        </figcaption>
      </figure>

      <div className="grid gap-10 md:grid-cols-2">
        {topics.map((topic) => (
          <article key={topic}>
            <h3 className="mb-2 font-display text-xl font-bold">
              {text[topic].title}
            </h3>
            <p className="mb-3">{text[topic].body}</p>
            {topic === 'journal' ? <Cells items={text.journalCells} /> : null}
            {topic === 'resume' ? (
              <dl className="grid gap-3">
                {text.resumeCases.map((item) => (
                  <div key={item.when}>
                    <dt className="mb-1 text-sm font-semibold">{item.when}</dt>
                    <dd>
                      <Cells items={item.cells} />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <ul className="mt-3 text-sm">
              {sources[topic].map((path) => (
                <li key={path}>
                  <a
                    href={sourceUrl(path)}
                    className="inline-block break-all py-1 text-link underline"
                  >
                    {path}
                  </a>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </Section>
  );
}
