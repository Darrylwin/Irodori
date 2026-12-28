import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { apiDocsText } from '@/i18n/dictionaries/api-docs';
import { hasLocale } from '@/i18n/locales';
import { sourceUrl } from '@/lib/links';
import { readEndpoints } from '@/lib/openapi';
import contract from '../../../../../../contracts/openapi.json';

type Props = PageProps<'/[lang]/api-docs'>;

const endpoints = readEndpoints(contract);
const tags = [...new Set(endpoints.map((endpoint) => endpoint.tag))];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return hasLocale(lang)
    ? { title: `${apiDocsText[lang].title} · Irodori` }
    : {};
}

function Code({ children }: { children: string }) {
  return (
    <pre
      tabIndex={0}
      className="mt-1 overflow-x-auto rounded-control bg-empty-cell p-3 text-sm"
    >
      <code>{children}</code>
    </pre>
  );
}

export default async function ApiDocs({ params }: Props) {
  const { lang } = await params;
  if (!hasLocale(lang)) {
    notFound();
  }
  const text = apiDocsText[lang];
  return (
    <div className="py-10">
      <h1 className="mb-4 font-display text-4xl font-bold">{text.title}</h1>
      <p className="max-w-2xl">{text.intro}</p>
      <a
        href={sourceUrl('contracts/openapi.json')}
        className="inline-flex min-h-11 items-center text-link underline"
      >
        {text.source}
      </a>

      {tags.map((tag) => (
        <section key={tag} className="mt-10">
          <h2 className="mb-3 font-display text-2xl font-bold">{tag}</h2>
          {endpoints
            .filter((endpoint) => endpoint.tag === tag)
            .map((endpoint) => (
              <details
                key={`${endpoint.method} ${endpoint.path}`}
                className="mb-2 rounded-card border border-border bg-surface p-4"
              >
                <summary className="cursor-pointer break-all">
                  <strong className="mr-2">{endpoint.method}</strong>
                  <code className="mr-3">{endpoint.path}</code>
                  <span className="text-muted">{endpoint.summary}</span>
                </summary>
                <p className="mt-3 text-sm">{text.auth[endpoint.auth]}</p>

                {endpoint.parameters.length > 0 ? (
                  <>
                    <h3 className="mt-3 font-semibold">{text.parameters}</h3>
                    <ul className="text-sm">
                      {endpoint.parameters.map((parameter) => (
                        <li key={parameter.name}>
                          <code>{parameter.name}</code> ({parameter.place}
                          {parameter.required ? `, ${text.required}` : ''})
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}

                {endpoint.body ? (
                  <>
                    <h3 className="mt-3 font-semibold">{text.body}</h3>
                    <Code>{endpoint.body}</Code>
                  </>
                ) : null}

                <h3 className="mt-3 font-semibold">{text.responses}</h3>
                <ul className="text-sm">
                  {endpoint.responses.map((response) => (
                    <li key={response.status} className="mt-2">
                      <strong>{response.status}</strong> {response.description}
                      {response.shape ? <Code>{response.shape}</Code> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
        </section>
      ))}
    </div>
  );
}
