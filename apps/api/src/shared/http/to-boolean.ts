import { Transform } from 'class-transformer';

/**
 * A boolean query parameter. `@Type(() => Boolean)` turns every non-empty
 * string into true, `"false"` included; this reads the word. Anything else is
 * left as it is, so `@IsBoolean()` rejects it.
 */
export function ToBoolean(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    if (value === true || value === 'true' || value === '1') return true;
    if (value === false || value === 'false' || value === '0') return false;
    return value;
  });
}
