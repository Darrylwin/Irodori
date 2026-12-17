import request from 'supertest';
import { startTestDatabase, type TestDatabase } from './helpers/postgres.js';
import { startTestApp, type TestApp } from './helpers/app.js';

let db: TestDatabase;
let testApp: TestApp;

beforeAll(async () => {
  db = await startTestDatabase();
  testApp = await startTestApp(db.url, { rateLimit: true });
});

afterAll(async () => {
  await testApp.close();
  await db.stop();
});

describe('REST rate limiting', () => {
  it('limits guest creation to 10 per minute and per IP, with Retry-After', async () => {
    const send = () =>
      request(testApp.app.getHttpServer())
        .post('/v1/auth/guest')
        .send({ displayName: 'Alice' });

    for (let i = 0; i < 10; i++) {
      await send().expect(201);
    }
    const blocked = await send().expect(429);
    expect(blocked.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('never throttles the health endpoints', async () => {
    for (let i = 0; i < 130; i++) {
      await request(testApp.app.getHttpServer()).get('/health').expect(200);
    }
  });
});
