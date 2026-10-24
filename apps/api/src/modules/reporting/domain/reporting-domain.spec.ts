import { describe, expect, it } from 'vitest';
import { addCounts, isBelowThreshold, tally } from './attendance-tally.js';
import { toCsv } from '../../../shared/csv/csv.js';

describe('tally', () => {
  it('counts only decided records in the ratio', () => {
    expect(
      tally({
        VERIFIED: 6,
        MANUALLY_APPROVED: 1,
        REJECTED: 3,
        REVIEW_REQUIRED: 2,
        PENDING: 1,
      }),
    ).toEqual({ attended: 7, absent: 3, open: 3, ratio: 0.7 });
  });

  it('has no ratio while nothing is decided', () => {
    expect(tally({ REVIEW_REQUIRED: 4 }).ratio).toBeNull();
    expect(tally({}).ratio).toBeNull();
  });

  it('flags ratios below the threshold only', () => {
    expect(isBelowThreshold(0.69, 0.7)).toBe(true);
    expect(isBelowThreshold(0.7, 0.7)).toBe(false);
    expect(isBelowThreshold(null, 0.7)).toBe(false);
  });

  it('adds counts', () => {
    expect(addCounts({ VERIFIED: 1 }, { VERIFIED: 2, REJECTED: 1 })).toEqual({
      VERIFIED: 3,
      REJECTED: 1,
    });
  });
});

describe('toCsv', () => {
  it('starts with a BOM, quotes when needed and ends lines with CRLF', () => {
    expect(
      toCsv([
        ['Ad', 'Not'],
        ['Çağrı Şen', 'a "b", c'],
        ['x', null],
        [1, 0.5],
      ]),
    ).toBe('﻿Ad,Not\r\nÇağrı Şen,"a ""b"", c"\r\nx,\r\n1,0.5\r\n');
  });

  it('defuses formula cells', () => {
    expect(toCsv([['=HYPERLINK("x")', '-1', '@a']])).toBe(
      `﻿"'=HYPERLINK(""x"")",'-1,'@a\r\n`,
    );
  });
});

describe('localDay', () => {
  it('uses the institution time zone', async () => {
    const { localDay } = await import('./local-day.js');
    // 22:30 UTC on 23 Oct is already 24 Oct in Istanbul (UTC+3).
    expect(
      localDay(new Date('2026-10-23T22:30:00Z'), 'Europe/Istanbul'),
    ).toEqual({
      date: '2026-10-24',
      from: new Date('2026-10-23T21:00:00Z'),
      to: new Date('2026-10-24T21:00:00Z'),
    });
  });
});
