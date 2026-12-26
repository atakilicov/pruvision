import { Injectable } from '@nestjs/common';
import { apiUrl } from '../domain/base-url.js';
import { parseSectionKey } from '../domain/section-key.js';
import type { AttendanceSnapshot } from '../domain/snapshot.js';

const TIMEOUT_MS = 10_000;
const MAX_PAGES = 400;
const USER_AGENT = 'PRUVISION-SIS/1';

export interface SisCredentials {
  baseUrl: string;
  apiKey: string;
}

export interface SisTerm {
  year: number;
  semester: string;
  sectionCount: number;
}

export interface SisTermList {
  active: { year: number; semester: string } | null;
  terms: SisTerm[];
}

export interface SisSection {
  key: string;
  courseCode: string;
  sectionId: number;
  nameEN: string | null;
  nameTR: string | null;
  deptCode: string | null;
  instructor: { email: string; fullName: string } | null;
  students: {
    studentNo: string;
    fullName: string;
    status: 'ACTIVE' | 'GRADUATE' | 'DROPPED';
  }[];
}

/**
 * How a failed call is treated (sis-integration §3): `AUTH` stops everything
 * until the connection is changed, `REJECTED` is permanent for that request,
 * `RETRYABLE` is tried again later.
 */
export type SisErrorKind = 'AUTH' | 'REJECTED' | 'RETRYABLE';

export class SisError extends Error {
  constructor(
    readonly kind: SisErrorKind,
    /** The SIS error code, or one of ours: TIMEOUT, NETWORK_ERROR, BAD_RESPONSE, CATALOG_CHANGED, HTTP_nnn. */
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'SisError';
  }
}

/** HTTP client of the EduMetrics integration API (sis-integration §3–§5). */
@Injectable()
export class SisClient {
  async terms(credentials: SisCredentials): Promise<SisTermList> {
    const body = await this.request(credentials, 'GET', '/terms');
    const terms = asArray(body.terms).map((item) => {
      const term = asObject(item);
      return {
        year: asInt(term.year),
        semester: asString(term.semester),
        sectionCount: asInt(term.sectionCount),
      };
    });
    const active =
      body.active && typeof body.active === 'object'
        ? {
            year: asInt(asObject(body.active).year),
            semester: asString(asObject(body.active).semester),
          }
        : null;
    return { active, terms };
  }

  /** Every section of the term, all pages. Fails rather than return a partial list. */
  async sections(
    credentials: SisCredentials,
    year: number,
    semester: string,
  ): Promise<SisSection[]> {
    const sections = new Map<string, SisSection>();
    let total = 0;
    let page: number | null = 1;
    for (let read = 0; page !== null; read++) {
      if (read >= MAX_PAGES) throw badResponse('Too many pages');
      const body = await this.request(
        credentials,
        'GET',
        `/terms/${year}/${encodeURIComponent(semester)}/sections?page=${page}`,
      );
      for (const item of asArray(body.items)) {
        const section = toSection(asObject(item));
        sections.set(section.key, section);
      }
      total = asInt(body.total);
      page = body.nextPage === null ? null : asInt(body.nextPage);
    }
    // Pages are cut by offset: a section added or removed in the SIS while
    // they are read shifts the rest, and one could be skipped.
    if (sections.size !== total) {
      throw new SisError(
        'RETRYABLE',
        'CATALOG_CHANGED',
        'The section list changed while it was read',
      );
    }
    return [...sections.values()];
  }

  async putSession(
    credentials: SisCredentials,
    sessionId: string,
    snapshot: AttendanceSnapshot,
  ): Promise<'APPLIED' | 'STALE'> {
    const body = await this.request(
      credentials,
      'PUT',
      `/attendance/sessions/${sessionId}`,
      snapshot,
    );
    if (body.result !== 'APPLIED' && body.result !== 'STALE') {
      throw badResponse('Unexpected result');
    }
    return body.result;
  }

  private async request(
    { baseUrl, apiKey }: SisCredentials,
    method: 'GET' | 'PUT',
    path: string,
    json?: unknown,
  ): Promise<Record<string, unknown>> {
    let response: Response;
    let text: string;
    try {
      const init: RequestInit = {
        method,
        headers: {
          'X-Api-Key': apiKey,
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(json !== undefined && { 'Content-Type': 'application/json' }),
        },
        // The key must not follow a redirect to another host.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      };
      if (json !== undefined) init.body = JSON.stringify(json);
      response = await fetch(apiUrl(baseUrl, path), init);
      text = await response.text();
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new SisError(
        'RETRYABLE',
        timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        timedOut ? 'The SIS did not answer in time' : 'The SIS is unreachable',
      );
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    const object =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : undefined;
    if (!response.ok) {
      const code =
        typeof object?.code === 'string' &&
        /^[A-Z][A-Z0-9_]{0,39}$/.test(object.code)
          ? object.code
          : `HTTP_${response.status}`;
      const message =
        typeof object?.message === 'string'
          ? object.message.slice(0, 300)
          : `The SIS answered ${response.status}`;
      throw new SisError(kindOf(response.status), code, message);
    }
    if (!object || object.success !== true)
      throw badResponse('Not a success body');
    return object;
  }
}

function kindOf(status: number): SisErrorKind {
  if (status === 401 || status === 403) return 'AUTH';
  if (status === 429 || status >= 500) return 'RETRYABLE';
  return 'REJECTED';
}

function toSection(item: Record<string, unknown>): SisSection {
  const key = asString(item.key);
  const ref = parseSectionKey(key);
  const courseCode = asString(item.courseCode);
  const sectionId = asInt(item.sectionId);
  if (!ref || ref.courseCode !== courseCode || ref.sectionId !== sectionId) {
    throw badResponse(
      `Section key ${key.slice(0, 80)} does not match its fields`,
    );
  }
  const instructor =
    item.instructor && typeof item.instructor === 'object'
      ? asObject(item.instructor)
      : null;
  return {
    key,
    courseCode,
    sectionId,
    nameEN: optionalString(item.nameEN),
    nameTR: optionalString(item.nameTR),
    deptCode: optionalString(item.deptCode),
    instructor: instructor && {
      email: asString(instructor.email),
      fullName: asString(instructor.fullName),
    },
    students: asArray(item.students).map((entry) => {
      const student = asObject(entry);
      const status = asString(student.status);
      if (
        status !== 'ACTIVE' &&
        status !== 'GRADUATE' &&
        status !== 'DROPPED'
      ) {
        throw badResponse('Unknown student status');
      }
      return {
        studentNo: asString(student.studentNo),
        fullName: asString(student.fullName),
        status,
      };
    }),
  };
}

function badResponse(detail: string): SisError {
  return new SisError(
    'RETRYABLE',
    'BAD_RESPONSE',
    `The SIS sent an unexpected answer: ${detail}`,
  );
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badResponse('Expected an object');
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw badResponse('Expected a list');
  return value;
}

function asString(value: unknown): string {
  if (typeof value !== 'string') throw badResponse('Expected text');
  return value;
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function asInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw badResponse('Expected a whole number');
  }
  return value;
}
