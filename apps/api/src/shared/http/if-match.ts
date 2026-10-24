import {
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Optimistic concurrency (api-design §5): the version the client last saw,
 * from `If-Match: "3"`. Undefined when the header is absent.
 */
export const IfMatchVersion = createParamDecorator(
  (_data: unknown, context: ExecutionContext): number | undefined => {
    const header = context
      .switchToHttp()
      .getRequest<Request>()
      .header('if-match');
    if (header === undefined) return undefined;
    const match = /^(?:W\/)?"?(\d+)"?$/.exec(header.trim());
    if (!match) {
      throw new BadRequestException({
        code: 'INVALID_IF_MATCH',
        message: 'If-Match must be a version number, e.g. "3"',
      });
    }
    return Number(match[1]);
  },
);
