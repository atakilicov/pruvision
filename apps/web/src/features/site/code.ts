/** Sample codes, as the device repeats them: the first eight bytes of a check's code. */
export const CODES = ['4be1 07d9 c35a 68f2', 'd026 9ac4 71ee 3b85', '7c2e 91f0 a83b 5d14'] as const;

const HEX = '0123456789abcdef';

function noise(i: number, tick: number): number {
  const n = Math.imul((i + 1) * 374761393 + tick * 668265263, 1274126177);
  return ((n ^ (n >>> 15)) >>> 0) % 16;
}

/** `code` appearing from the left: what is not resolved yet (0..1) shows other digits. */
export function resolveCode(code: string, resolved: number): string {
  const known = Math.floor(resolved * code.length);
  const tick = Math.floor(resolved * 60);
  return [...code]
    .map((digit, i) => (digit === ' ' || i < known || resolved >= 1 ? digit : HEX[noise(i, tick)]))
    .join('');
}
