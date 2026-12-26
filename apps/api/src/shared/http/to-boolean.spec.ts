import { plainToInstance } from 'class-transformer';
import { describe, expect, it } from 'vitest';
import { ToBoolean } from './to-boolean.js';

class Query {
  @ToBoolean()
  flag?: unknown;
}
const read = (flag: unknown) => plainToInstance(Query, { flag }).flag;

describe('ToBoolean', () => {
  it('reads the word, so "false" is false', () => {
    expect(read('false')).toBe(false);
    expect(read('0')).toBe(false);
    expect(read('true')).toBe(true);
    expect(read('1')).toBe(true);
    expect(read(true)).toBe(true);
  });

  it('leaves anything else for the validator to reject', () => {
    expect(read('maybe')).toBe('maybe');
    expect(read(undefined)).toBeUndefined();
  });
});
