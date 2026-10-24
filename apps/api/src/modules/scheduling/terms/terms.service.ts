import { Injectable } from '@nestjs/common';
import type {
  CalendarException,
  Term,
} from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/errors/domain-error.js';
import { isUniqueViolation } from '../../../shared/prisma/prisma-errors.js';
import { TenantContext } from '../../../shared/tenancy/tenant-context.js';
import {
  formatDateOnly,
  parseDateOnly,
} from '../../../shared/time/date-only.js';
import { TermsRepository } from './terms.repository.js';

export interface TermInput {
  name: string;
  startsOn: string;
  endsOn: string;
}

/** Academic terms and their days without classes (UC-12). */
@Injectable()
export class TermsService {
  constructor(
    private readonly terms: TermsRepository,
    private readonly tenant: TenantContext,
  ) {}

  list(): Promise<Term[]> {
    return this.terms.list(this.tenant.institutionId);
  }

  async get(id: string): Promise<Term> {
    const term = await this.terms.findById(this.tenant.institutionId, id);
    if (!term)
      throw DomainError.notFound('TERM_NOT_FOUND', 'Term not found', { id });
    return term;
  }

  async create(input: TermInput): Promise<Term> {
    try {
      return await this.terms.create(
        this.tenant.institutionId,
        toTermData(input),
      );
    } catch (error) {
      throw nameTakenOr(error, input.name);
    }
  }

  async update(id: string, input: Partial<TermInput>): Promise<Term> {
    const term = await this.get(id);
    const merged = {
      name: input.name ?? term.name,
      startsOn: input.startsOn ?? formatDateOnly(term.startsOn),
      endsOn: input.endsOn ?? formatDateOnly(term.endsOn),
    };
    try {
      return await this.terms.update(
        this.tenant.institutionId,
        id,
        toTermData(merged),
      );
    } catch (error) {
      throw nameTakenOr(error, merged.name);
    }
  }

  async listExceptions(termId: string): Promise<CalendarException[]> {
    await this.get(termId);
    return this.terms.listExceptions(this.tenant.institutionId, termId);
  }

  async addException(
    termId: string,
    input: { date: string; reason: string },
  ): Promise<CalendarException> {
    const term = await this.get(termId);
    const date = parseDateOnly(input.date);
    if (date < term.startsOn || date > term.endsOn) {
      throw DomainError.invalid(
        'DATE_OUTSIDE_TERM',
        'The date is not inside the term',
        {
          date: input.date,
        },
      );
    }
    try {
      return await this.terms.createException(
        this.tenant.institutionId,
        termId,
        {
          date,
          reason: input.reason,
        },
      );
    } catch (error) {
      throw isUniqueViolation(error)
        ? DomainError.conflict(
            'DATE_ALREADY_EXCLUDED',
            'This date is already a day without classes',
          )
        : error;
    }
  }

  async removeException(termId: string, date: string): Promise<void> {
    await this.get(termId);
    if (
      !(await this.terms.deleteException(
        this.tenant.institutionId,
        termId,
        parseDateOnly(date),
      ))
    ) {
      throw DomainError.notFound(
        'CALENDAR_EXCEPTION_NOT_FOUND',
        'No exception on this date',
        { date },
      );
    }
  }
}

function toTermData(input: TermInput) {
  const startsOn = parseDateOnly(input.startsOn);
  const endsOn = parseDateOnly(input.endsOn);
  if (endsOn <= startsOn) {
    throw DomainError.invalid(
      'TERM_DATES_INVALID',
      'The term must end after it starts',
    );
  }
  return { name: input.name, startsOn, endsOn };
}

function nameTakenOr(error: unknown, name: string): unknown {
  return isUniqueViolation(error)
    ? DomainError.conflict(
        'TERM_NAME_TAKEN',
        'A term with this name already exists',
        { name },
      )
    : error;
}
