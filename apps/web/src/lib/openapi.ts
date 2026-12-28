export type Auth = 'none' | 'optional' | 'required';

export type Endpoint = {
  method: string;
  path: string;
  tag: string;
  summary: string;
  auth: Auth;
  parameters: { name: string; place: string; required: boolean }[];
  body: string | null;
  responses: { status: string; description: string; shape: string | null }[];
};

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  return typeof value === 'object' && value !== null ? (value as Json) : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** A JSON schema written the way TypeScript would write the type. */
export function describeSchema(schema: unknown, indent = ''): string {
  const { type, properties, required, items, _additionalProperties, ...rest } =
    record(schema);
  if (Array.isArray(rest.enum)) {
    return rest.enum.map((value) => JSON.stringify(value)).join(' | ');
  }
  if (Array.isArray(type)) {
    return type
      .map((one) =>
        describeSchema({ type: one, properties, required, items }, indent),
      )
      .join(' | ');
  }
  if (type === 'array') {
    const item = describeSchema(items, indent);
    return item.includes(' | ') && !item.startsWith('{')
      ? `(${item})[]`
      : `${item}[]`;
  }
  if (type === 'object') {
    if (properties === undefined) return 'Record<string, unknown>';
    const inner = `${indent}  `;
    const needed = list(required);
    const lines = Object.entries(record(properties)).map(
      ([name, value]) =>
        `${inner}${name}${needed.includes(name) ? '' : '?'}: ${describeSchema(value, inner)};`,
    );
    return `{\n${lines.join('\n')}\n${indent}}`;
  }
  return str(type) || 'unknown';
}

function jsonShape(holder: unknown): string | null {
  const content = record(record(holder).content);
  const media = record(content['application/json']);
  return media.schema === undefined ? null : describeSchema(media.schema);
}

function authOf(security: unknown): Auth {
  const options = list(security);
  if (options.length === 0) return 'none';
  return options.some((option) => Object.keys(record(option)).length === 0)
    ? 'optional'
    : 'required';
}

export function readEndpoints(document: unknown): Endpoint[] {
  return Object.entries(record(record(document).paths)).flatMap(
    ([path, operations]) =>
      Object.entries(record(operations)).map(([method, value]) => {
        const operation = record(value);
        return {
          method: method.toUpperCase(),
          path,
          tag: str(list(operation.tags)[0]),
          summary: str(operation.summary),
          auth: authOf(operation.security),
          parameters: list(operation.parameters).map((entry) => {
            const parameter = record(entry);
            return {
              name: str(parameter.name),
              place: str(parameter.in),
              required: parameter.required === true,
            };
          }),
          body: jsonShape(operation.requestBody),
          responses: Object.entries(record(operation.responses)).map(
            ([status, response]) => ({
              status,
              description: str(record(response).description),
              // Errors share one shape: their description lists the codes.
              shape: status.startsWith('2') ? jsonShape(response) : null,
            }),
          ),
        };
      }),
  );
}
