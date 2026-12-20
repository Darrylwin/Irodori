import { join } from 'node:path';
import { roomKeys } from '../../src/infra/redis/room-keys.js';
import { loadPuzzles } from '../../src/modules/puzzles/puzzle-loader.js';
import { seedPuzzles } from '../../src/modules/puzzles/puzzle-seed.js';
import {
  startTestDatabase,
  type TestDatabase,
} from '../integration/helpers/postgres.js';
import { bearer, http } from '../integration/helpers/rooms-api.js';
import {
  connectClient,
  openRoom,
  startRealtimeApp,
  type RealtimeApp,
  type TestClient,
} from './helpers/realtime.js';

// The presence refresh of the gateway runs every 500 ms in this file.
process.env['PRESENCE_REFRESH_MS'] = '500';

const CONTENT_DIR = join(import.meta.dirname, '..', '..', 'content', 'puzzles');

let db: TestDatabase;
let realtime: RealtimeApp;
let puzzleId = '';
const clients: TestClient[] = [];

const redis = () => realtime.testApp.redis;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

beforeAll(async () => {
  db = await startTestDatabase();
  realtime = await startRealtimeApp(db.url);
});

afterAll(async () => {
  await realtime.testApp.close();
  await db.stop();
});

beforeEach(async () => {
  const { prisma } = realtime.testApp;
  await prisma.$executeRaw`TRUNCATE TABLE users, puzzles CASCADE`;
  await redis().flushdb();
  await seedPuzzles(prisma, await loadPuzzles(CONTENT_DIR));
  puzzleId = (
    await prisma.puzzle.findFirstOrThrow({
      where: { slug: 'disque-test' },
      select: { id: true },
    })
  ).id;
});

afterEach(() => {
  for (const client of clients.splice(0)) client.close();
});

describe('a room that closes while players are connected', () => {
  it('leaves no presence key without expiry', async () => {
    const { roomId, host } = await openRoom(realtime.testApp.app, puzzleId, 0);
    const client = await connectClient(realtime.port, host.user.token);
    clients.push(client);
    await client.joinOk(roomId);

    await http(realtime.testApp.app)
      .post(`/v1/rooms/${roomId}/end`)
      .set('Authorization', bearer(host.user))
      .expect(204);
    await vi.waitFor(async () => {
      expect(await redis().sismember('rooms:active', roomId)).toBe(0);
    });

    client.close();
    // Several presence refreshes happen meanwhile.
    await sleep(1_200);

    const keys = roomKeys(roomId);
    for (const key of [keys.presence, keys.absent]) {
      // -2: the key does not exist, a positive number: it expires. Never -1.
      expect(await redis().ttl(key)).not.toBe(-1);
    }
  });
});
