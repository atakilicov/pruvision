import type { Room } from '../../../generated/prisma/client.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import type { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import type { Clock } from '../../../shared/time/clock.js';
import type { RoomsRepository } from './rooms.repository.js';
import { RoomsService } from './rooms.service.js';

const INSTITUTION = '0193a5f0-0000-7000-8000-000000000001';
const NOW = new Date('2026-11-12T09:00:00Z');

function room(overrides: Partial<Room> = {}): Room {
  return {
    id: '0193a5f0-0000-7000-8000-0000000000aa',
    institutionId: INSTITUTION,
    name: 'B-204',
    building: 'B',
    capacity: 60,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function setup() {
  const repository = {
    findPage: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    archive: vi.fn(),
  };
  const tenant = { institutionId: INSTITUTION } as TenantContext;
  const clock: Clock = { now: () => NOW };
  const service = new RoomsService(
    repository as unknown as RoomsRepository,
    tenant,
    clock,
  );
  return { service, repository };
}

const uniqueViolation = new Prisma.PrismaClientKnownRequestError('Unique', {
  code: 'P2002',
  clientVersion: 'test',
});

describe('RoomsService', () => {
  it('scopes every read to the caller institution', async () => {
    const { service, repository } = setup();
    repository.findById.mockResolvedValue(room());

    await service.get('id-1');

    expect(repository.findById).toHaveBeenCalledWith(INSTITUTION, 'id-1');
  });

  it('builds a page with a next cursor when more rows exist', async () => {
    const { service, repository } = setup();
    const rows = [room({ id: 'a' }), room({ id: 'b' }), room({ id: 'c' })];
    repository.findPage.mockResolvedValue(rows);

    const page = await service.list({ limit: 2 });

    expect(page.items.map((r) => r.id)).toEqual(['a', 'b']);
    expect(page.nextCursor).toBe('b');
  });

  it('reports ROOM_NOT_FOUND for unknown rooms', async () => {
    const { service, repository } = setup();
    repository.findById.mockResolvedValue(null);

    await expect(service.get('missing')).rejects.toMatchObject({
      kind: 'NOT_FOUND',
      code: 'ROOM_NOT_FOUND',
    });
  });

  it('turns a unique violation into ROOM_NAME_TAKEN', async () => {
    const { service, repository } = setup();
    repository.create.mockRejectedValue(uniqueViolation);

    const error = await service.create({ name: 'B-204' }).catch((e) => e);

    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ kind: 'CONFLICT', code: 'ROOM_NAME_TAKEN' });
  });

  it('archives with the clock time instead of deleting', async () => {
    const { service, repository } = setup();
    repository.findById.mockResolvedValue(room());

    await service.archive('id-1');

    expect(repository.archive).toHaveBeenCalledWith(INSTITUTION, 'id-1', NOW);
  });
});
