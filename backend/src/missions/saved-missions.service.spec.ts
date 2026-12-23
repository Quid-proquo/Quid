/* eslint-disable @typescript-eslint/require-await -- async test doubles mirror Prisma's promise API */
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class {},
}));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DEADLINE_REMINDER_LEAD_MS,
  SavedMissionsService,
  parseMissionDeadline,
} from './saved-missions.service';

type Row = {
  id: string;
  address: string;
  missionId: string;
  reminderSentAt: Date | null;
  createdAt: Date;
};
type MissionRow = {
  id: string;
  title: string;
  status: string;
  expiresAt: string | null;
  rewardAmount: string;
  rewardToken: string;
};

/** Minimal in-memory Prisma double covering the calls the service makes. */
function makePrisma(missions: MissionRow[]) {
  const saved: Row[] = [];
  let seq = 0;
  const withMission = (row: Row) => ({
    ...row,
    mission: missions.find((m) => m.id === row.missionId)!,
  });
  return {
    saved,
    mission: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          missions.find((m) => m.id === where.id) ?? null,
      ),
    },
    user: { upsert: jest.fn(async () => ({})) },
    savedMission: {
      upsert: jest.fn(
        async ({
          where,
        }: {
          where: { address_missionId: { address: string; missionId: string } };
        }) => {
          const key = where.address_missionId;
          let row = saved.find(
            (r) => r.address === key.address && r.missionId === key.missionId,
          );
          if (!row) {
            row = {
              id: `s${++seq}`,
              ...key,
              reminderSentAt: null,
              createdAt: new Date(1_000 + seq),
            };
            saved.push(row);
          }
          return row;
        },
      ),
      deleteMany: jest.fn(
        async ({
          where,
        }: {
          where: { address: string; missionId: string };
        }) => {
          const before = saved.length;
          for (let i = saved.length - 1; i >= 0; i--) {
            if (
              saved[i].address === where.address &&
              saved[i].missionId === where.missionId
            )
              saved.splice(i, 1);
          }
          return { count: before - saved.length };
        },
      ),
      findMany: jest.fn(
        async ({
          where,
        }: {
          where: {
            address?: string;
            reminderSentAt?: null;
            mission?: { status: { in: string[] } };
          };
        }) => {
          let rows = saved.map(withMission);
          if (where.address)
            rows = rows
              .filter((r) => r.address === where.address)
              .sort((a, b) => +b.createdAt - +a.createdAt);
          if (where.reminderSentAt === null)
            rows = rows.filter((r) => r.reminderSentAt === null);
          if (where.mission) {
            rows = rows.filter(
              (r) =>
                r.mission.expiresAt !== null &&
                where.mission!.status.in.includes(r.mission.status),
            );
          }
          return rows;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { reminderSentAt: Date };
        }) => {
          const row = saved.find((r) => r.id === where.id)!;
          row.reminderSentAt = data.reminderSentAt;
          return row;
        },
      ),
    },
  };
}

const HUNTER = 'GHUNTER';
const NOW = new Date('2026-12-20T12:00:00.000Z');
const seconds = (date: Date) => String(Math.floor(date.getTime() / 1000));
const mission = (
  id: string,
  deadline: Date | null,
  status = 'OPEN',
): MissionRow => ({
  id,
  title: `Mission ${id}`,
  status,
  expiresAt: deadline ? seconds(deadline) : null,
  rewardAmount: '100',
  rewardToken: 'USDC',
});

function setup(missions: MissionRow[], start = NOW) {
  const prisma = makePrisma(missions);
  const notifications = { notifyMissionDeadline: jest.fn(async () => 'n1') };
  let now = start;
  const clock = () => now;
  const service = new SavedMissionsService(
    prisma as never,
    notifications as never,
    clock,
  );
  return {
    prisma,
    notifications,
    service,
    advance: (ms: number) => (now = new Date(now.getTime() + ms)),
  };
}

describe('parseMissionDeadline', () => {
  it('reads seconds and milliseconds and rejects junk', () => {
    expect(parseMissionDeadline('1766232000')?.toISOString()).toBe(
      '2025-12-20T12:00:00.000Z',
    );
    expect(parseMissionDeadline('1766232000000')?.toISOString()).toBe(
      '2025-12-20T12:00:00.000Z',
    );
    expect(parseMissionDeadline(null)).toBeNull();
    expect(parseMissionDeadline('soon')).toBeNull();
    expect(parseMissionDeadline('0')).toBeNull();
  });
});

describe('SavedMissionsService save / unsave / list', () => {
  it('saves idempotently and lists newest first', async () => {
    const deadline = new Date(NOW.getTime() + 3 * DEADLINE_REMINDER_LEAD_MS);
    const { service, prisma } = setup([
      mission('m1', deadline),
      mission('m2', null),
    ]);

    await service.save(HUNTER, 'm1');
    await service.save(HUNTER, 'm1');
    await service.save(HUNTER, 'm2');
    expect(prisma.saved).toHaveLength(2);

    const list = await service.list(HUNTER);
    expect(list.map((r) => r.missionId)).toEqual(['m2', 'm1']);
    expect(list[1].mission.deadline).toBe(
      new Date(Number(seconds(deadline)) * 1000).toISOString(),
    );
    expect(list[0].mission.deadline).toBeNull();
  });

  it('unsaves idempotently and never touches another wallet', async () => {
    const { service, prisma } = setup([mission('m1', null)]);
    await service.save(HUNTER, 'm1');
    await service.save('GOTHER', 'm1');
    await service.unsave(HUNTER, 'm1');
    await service.unsave(HUNTER, 'm1');
    expect(prisma.saved.map((r) => r.address)).toEqual(['GOTHER']);
    expect(await service.list(HUNTER)).toEqual([]);
  });

  it('rejects unknown missions and malformed ids', async () => {
    const { service } = setup([]);
    await expect(service.save(HUNTER, 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.save(HUNTER, '../etc')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.unsave(HUNTER, 'x'.repeat(65))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('SavedMissionsService deadline reminder (fake clock)', () => {
  const HOUR = 60 * 60 * 1000;

  it('fires once when the deadline is within 24 hours', async () => {
    const deadline = new Date(NOW.getTime() + 30 * HOUR);
    const { service, notifications, advance } = setup([
      mission('m1', deadline),
    ]);
    await service.save(HUNTER, 'm1');

    // 30h out: too early.
    expect(await service.sendDueReminders()).toBe(0);
    expect(notifications.notifyMissionDeadline).not.toHaveBeenCalled();

    // 6h later the deadline is 24h away: due.
    advance(6 * HOUR);
    expect(await service.sendDueReminders()).toBe(1);
    expect(notifications.notifyMissionDeadline).toHaveBeenCalledWith({
      recipientAddress: HUNTER,
      missionId: 'm1',
      missionTitle: 'Mission m1',
      deadline: new Date(Number(seconds(deadline)) * 1000),
    });

    // Later ticks do not repeat it.
    advance(HOUR);
    expect(await service.sendDueReminders()).toBe(0);
    expect(notifications.notifyMissionDeadline).toHaveBeenCalledTimes(1);
  });

  it('skips past deadlines, closed missions and missions without a deadline', async () => {
    const { service, notifications } = setup([
      mission('past', new Date(NOW.getTime() - HOUR)),
      mission('closed', new Date(NOW.getTime() + HOUR), 'COMPLETED'),
      mission('none', null),
    ]);
    for (const id of ['past', 'closed', 'none']) await service.save(HUNTER, id);
    expect(await service.sendDueReminders()).toBe(0);
    expect(notifications.notifyMissionDeadline).not.toHaveBeenCalled();
  });

  it('retries on a later tick when queueing the notification failed', async () => {
    const { service, notifications } = setup([
      mission('m1', new Date(NOW.getTime() + HOUR)),
    ]);
    await service.save(HUNTER, 'm1');
    notifications.notifyMissionDeadline.mockResolvedValueOnce(null);
    expect(await service.sendDueReminders()).toBe(0);
    expect(await service.sendDueReminders()).toBe(1);
  });
});
