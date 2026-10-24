import { planOccurrences } from './occurrence-planner.js';

const monday0900 = {
  id: 's1',
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '09:50',
};

describe('planOccurrences (UC-12)', () => {
  it('creates one session per matching weekday and skips holidays', () => {
    const plan = planOccurrences(
      {
        startsOn: '2026-10-19',
        endsOn: '2026-11-08',
        exceptions: ['2026-10-26'],
        timeZone: 'Europe/Istanbul',
      },
      [
        monday0900,
        { id: 's2', dayOfWeek: 3, startTime: '13:00', endTime: '14:50' },
      ],
    );

    expect(plan.skippedHolidays).toBe(1);
    expect(
      plan.occurrences.map((o) => [o.slotId, o.startsAt.toISOString()]),
    ).toEqual([
      ['s1', '2026-10-19T06:00:00.000Z'],
      ['s2', '2026-10-21T10:00:00.000Z'],
      ['s2', '2026-10-28T10:00:00.000Z'],
      ['s1', '2026-11-02T06:00:00.000Z'],
      ['s2', '2026-11-04T10:00:00.000Z'],
    ]);
  });

  it('keeps the local time across a daylight-saving change', () => {
    // Berlin leaves summer time on 25 Oct 2026.
    const plan = planOccurrences(
      {
        startsOn: '2026-10-19',
        endsOn: '2026-10-26',
        exceptions: [],
        timeZone: 'Europe/Berlin',
      },
      [monday0900],
    );

    expect(plan.occurrences.map((o) => o.startsAt.toISOString())).toEqual([
      '2026-10-19T07:00:00.000Z',
      '2026-10-26T08:00:00.000Z',
    ]);
  });
});
