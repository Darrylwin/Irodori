import type { Dictionary } from '@/i18n/dictionaries';
import { Section } from './section';
import { Shot } from './shot';

type Props = {
  text: Dictionary['story'];
  screens: Dictionary['screens'];
};

const moments = [
  { key: 'invite', shot: 'invite' },
  { key: 'color', shot: 'game' },
  { key: 'reveal', shot: 'result' },
] as const;

export function ProductStory({ text, screens }: Props) {
  return (
    <>
      <Section id="play" title={text.title}>
        <ol className="grid gap-16">
          {moments.map(({ key, shot }, index) => (
            <li key={key} className="grid items-center gap-8 md:grid-cols-2">
              <div className={index % 2 === 1 ? 'md:order-2' : ''}>
                <h3 className="mb-3 font-display text-3xl font-bold">
                  {text[key].title}
                </h3>
                <p className="max-w-md text-lg">{text[key].body}</p>
              </div>
              <Shot name={shot} text={screens} />
            </li>
          ))}
        </ol>
      </Section>

      <Section id="more" title={text.moreTitle}>
        <div className="grid items-start gap-8 md:grid-cols-3">
          <article>
            <h3 className="mb-2 font-display text-xl font-bold">
              {text.pick.title}
            </h3>
            <p className="mb-5">{text.pick.body}</p>
            <Shot name="puzzles" text={screens} />
          </article>
          <article className="rounded-sheet bg-empty-cell p-6">
            <h3 className="mb-2 font-display text-xl font-bold">
              {text.bot.title}
            </h3>
            <p>{text.bot.body}</p>
          </article>
          <article>
            <h3 className="mb-2 font-display text-xl font-bold">
              {text.replay.title}
            </h3>
            <p className="mb-5">{text.replay.body}</p>
            <Shot name="timelapse" text={screens} />
          </article>
        </div>
      </Section>
    </>
  );
}
