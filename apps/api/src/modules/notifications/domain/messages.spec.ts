import { formatWhen, render } from './messages.js';

describe('notification texts', () => {
  it('renders in the recipient language', () => {
    const notice = {
      type: 'REVIEW_DECIDED',
      course: 'COMP4902',
      when: '9 Nov, 09:00',
      approved: true,
      reason: 'Phone battery empty',
    } as const;
    expect(render(notice, 'EN')).toEqual({
      title: 'Attendance approved',
      body: 'COMP4902, 9 Nov, 09:00. Reason: Phone battery empty',
    });
    expect(render(notice, 'TR').title).toBe('Yoklamanız onaylandı');
  });

  it('uses singular and plural for review counts', () => {
    expect(
      render(
        { type: 'REVIEW_REQUIRED', course: 'X', when: 'y', count: 1 },
        'EN',
      ).title,
    ).toBe('1 record needs your review');
    expect(
      render(
        { type: 'REVIEW_REQUIRED', course: 'X', when: 'y', count: 3 },
        'EN',
      ).title,
    ).toBe('3 records need your review');
  });

  it('formats times in the institution time zone', () => {
    const date = new Date('2026-11-09T06:00:00Z');
    expect(formatWhen(date, 'Europe/Istanbul', 'EN')).toMatch(/9 Nov.*09:00/);
    expect(formatWhen(date, 'Europe/Istanbul', 'TR')).toMatch(/9 Kas.*09:00/);
  });
});
