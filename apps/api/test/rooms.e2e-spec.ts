import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './support/test-app.js';

describe('Rooms API (e2e)', () => {
  let app: INestApplication;
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let adminA: string;
  let adminB: string;
  let studentA: string;
  let platformAdmin: string;
  const institutionA = randomUUID();
  const institutionB = randomUUID();

  beforeAll(async () => {
    testApp = await createTestApp();
    app = testApp.app;
    adminA = await testApp.token({
      sub: randomUUID(),
      tid: institutionA,
      roles: ['INSTITUTION_ADMIN'],
    });
    adminB = await testApp.token({
      sub: randomUUID(),
      tid: institutionB,
      roles: ['INSTITUTION_ADMIN'],
    });
    studentA = await testApp.token({
      sub: randomUUID(),
      tid: institutionA,
      roles: ['STUDENT'],
    });
    platformAdmin = await testApp.token({
      sub: randomUUID(),
      prole: ['SUPERADMIN'],
    });
  });

  afterAll(async () => {
    await testApp.prisma.room.deleteMany({
      where: { institutionId: { in: [institutionA, institutionB] } },
    });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('rejects requests without a token as problem details', async () => {
    const res = await http().get('/api/v1/rooms').expect(401);

    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(res.body.traceId).toBe(res.headers['x-trace-id']);
  });

  it('lets an institution admin create, read, update and list rooms', async () => {
    const created = await http()
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${adminA}`)
      .send({ name: 'B-204', building: 'B', capacity: 60 })
      .expect(201);

    await http()
      .patch(`/api/v1/rooms/${created.body.id}`)
      .set('Authorization', `Bearer ${adminA}`)
      .send({ capacity: 64 })
      .expect(200)
      .expect((res) => expect(res.body.capacity).toBe(64));

    const list = await http()
      .get('/api/v1/rooms?q=b-2')
      .set('Authorization', `Bearer ${adminA}`)
      .expect(200);
    expect(list.body.items.map((r: { name: string }) => r.name)).toEqual([
      'B-204',
    ]);
    expect(list.body.nextCursor).toBeNull();
  });

  it('rejects a duplicate room name with ROOM_NAME_TAKEN', async () => {
    const res = await http()
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${adminA}`)
      .send({ name: 'B-204' })
      .expect(409);

    expect(res.body.code).toBe('ROOM_NAME_TAKEN');
  });

  it('isolates tenants: another institution cannot see the room (NFR-S4)', async () => {
    const own = await http()
      .get('/api/v1/rooms')
      .set('Authorization', `Bearer ${adminA}`)
      .expect(200);
    const roomId = own.body.items[0].id;

    await http()
      .get(`/api/v1/rooms/${roomId}`)
      .set('Authorization', `Bearer ${adminB}`)
      .expect(404);
    await http()
      .patch(`/api/v1/rooms/${roomId}`)
      .set('Authorization', `Bearer ${adminB}`)
      .send({ capacity: 1 })
      .expect(404);
    const otherList = await http()
      .get('/api/v1/rooms')
      .set('Authorization', `Bearer ${adminB}`)
      .expect(200);
    expect(otherList.body.items).toEqual([]);
  });

  it('enforces roles and tenant scope', async () => {
    const student = await http()
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${studentA}`)
      .send({ name: 'A-110' })
      .expect(403);
    expect(student.body.code).toBe('INSUFFICIENT_ROLE');

    const platform = await http()
      .get('/api/v1/rooms')
      .set('Authorization', `Bearer ${platformAdmin}`)
      .expect(403);
    expect(platform.body.code).toBe('TENANT_REQUIRED');
  });

  it('returns field errors for invalid input', async () => {
    const res = await http()
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${adminA}`)
      .send({ name: '', capacity: 0, extra: true })
      .expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');
    const fields = res.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(
      expect.arrayContaining(['name', 'capacity', 'extra']),
    );
  });

  it('archives a room so it disappears from the list', async () => {
    const created = await http()
      .post('/api/v1/rooms')
      .set('Authorization', `Bearer ${adminA}`)
      .send({ name: 'C-301' })
      .expect(201);

    await http()
      .delete(`/api/v1/rooms/${created.body.id}`)
      .set('Authorization', `Bearer ${adminA}`)
      .expect(204);
    await http()
      .get(`/api/v1/rooms/${created.body.id}`)
      .set('Authorization', `Bearer ${adminA}`)
      .expect(404);
  });

  it('serves health checks without the API prefix or a token', async () => {
    await http().get('/health/live').expect(200, { status: 'ok' });
    await http().get('/health/ready').expect(200, { status: 'ok' });
  });
});
