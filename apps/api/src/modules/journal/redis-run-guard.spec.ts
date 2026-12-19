import { parseRunId } from './redis-run-guard.js';

describe('parseRunId', () => {
  it('reads the run id of INFO server, with Unix and Windows line ends', () => {
    const id = 'a'.repeat(40);
    expect(
      parseRunId(
        `# Server\r\nredis_version:7.4.0\r\nrun_id:${id}\r\ntcp_port:6379\r\n`,
      ),
    ).toBe(id);
    expect(parseRunId(`# Server\nrun_id:${id}\nuptime_in_seconds:3\n`)).toBe(
      id,
    );
  });

  it('refuses a text without run id', () => {
    expect(() => parseRunId('# Server\nredis_version:7.4.0\n')).toThrow(
      /run_id/,
    );
  });
});
