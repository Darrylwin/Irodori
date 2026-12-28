import { describe, expect, it } from 'vitest';
import contract from '../../../../contracts/openapi.json';
import { describeSchema, readEndpoints } from './openapi';

describe('describeSchema', () => {
  it('writes objects, optional fields and unions', () => {
    const schema = {
      type: 'object',
      properties: {
        id: { type: 'string' },
        tags: { type: 'array', items: { type: ['string', 'null'] } },
      },
      required: ['id'],
    };
    expect(describeSchema(schema)).toBe(
      '{\n  id: string;\n  tags?: (string | null)[];\n}',
    );
  });
});

describe('readEndpoints', () => {
  const endpoints = readEndpoints(contract);

  function find(method: string, path: string) {
    return endpoints.find((e) => e.method === method && e.path === path);
  }

  it('reads the authentication of each route', () => {
    expect(find('POST', '/v1/auth/guest')?.auth).toBe('none');
    expect(find('POST', '/v1/auth/register')?.auth).toBe('optional');
    expect(find('GET', '/v1/me')?.auth).toBe('required');
  });

  it('keeps the shape of successes only', () => {
    const responses = find('POST', '/v1/auth/guest')?.responses ?? [];
    expect(responses.find((r) => r.status === '201')?.shape).toContain('user');
    expect(responses.find((r) => r.status === '400')?.shape).toBeNull();
  });
});
