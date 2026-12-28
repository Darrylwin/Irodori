import type { ReactNode } from 'react';

type Props = { id: string; title: string; children: ReactNode };

export function Section({ id, title, children }: Props) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      id={id}
      className="border-t border-border py-14"
    >
      <h2 id={`${id}-title`} className="mb-8 font-display text-3xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}
