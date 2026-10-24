import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { DATE_ONLY_PATTERN } from '../time/date-only.js';

/** Validates a `YYYY-MM-DD` route parameter. */
@Injectable()
export class ParseDateOnlyPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!DATE_ONLY_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Expected a date in YYYY-MM-DD format',
      });
    }
    return value;
  }
}
