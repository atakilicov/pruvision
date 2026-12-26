import { appendFileSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

export interface StubSection {
  courseCode: string;
  sectionId: number;
  nameEN?: string;
  nameTR?: string;
  deptCode?: string;
  instructor?: { email: string; fullName: string } | null;
  students: {
    studentNo: string;
    fullName: string;
    status?: 'ACTIVE' | 'GRADUATE' | 'DROPPED';
  }[];
}

interface StoredSession {
  revision: number;
  body: Record<string, any>;
}

/**
 * A stand-in for the EduMetrics integration API (sdd/sis-integration.md §3–§5):
 * same paths, key check, paging, revision rule and section check.
 */
export class SisStub {
  readonly apiKey = `emk_${'t'.repeat(43)}`;
  year = 2026;
  semester = 'Fall';
  sections: StubSection[] = [];
  pageSize = 2;
  /** Answers the next attendance request with this status instead of handling it. */
  failAttendanceWith: number | null = null;
  /** Answers every catalogue request with this status. */
  failCatalogWith: number | null = null;
  readonly sessions = new Map<string, StoredSession>();
  /** Every attendance request body, in order. */
  readonly received: { sessionId: string; body: Record<string, any> }[] = [];
  requests = 0;

  private server?: Server;

  get baseUrl(): string {
    const { port } = this.server!.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  key(section: Pick<StubSection, 'courseCode' | 'sectionId'>): string {
    return `${section.courseCode}|${this.semester}|${this.year}|${section.sectionId}`;
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) =>
      this.server!.listen(0, '127.0.0.1', resolve),
    );
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }

  private async handle(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    this.requests++;
    const url = new URL(req.url ?? '/', 'http://stub');
    const path = url.pathname.replace('/api/integration/v1', '');
    const fail = (status: number, code: string) =>
      send(res, status, { success: false, code, message: code });
    if (req.headers['x-api-key'] !== this.apiKey) {
      return fail(401, 'API_KEY_INVALID');
    }
    if (req.method === 'GET') {
      if (this.failCatalogWith) return fail(this.failCatalogWith, 'ERROR');
      if (path === '/terms') {
        return send(res, 200, {
          success: true,
          active: { year: this.year, semester: this.semester },
          terms: [
            {
              year: this.year,
              semester: this.semester,
              sectionCount: this.sections.length,
            },
          ],
        });
      }
      const match = path.match(/^\/terms\/(\d+)\/([^/]+)\/sections$/);
      if (match) {
        if (
          Number(match[1]) !== this.year ||
          decodeURIComponent(match[2]) !== this.semester
        ) {
          return fail(404, 'TERM_NOT_FOUND');
        }
        const page = Number(url.searchParams.get('page') ?? '1');
        const sorted = [...this.sections].sort(
          (a, b) =>
            a.courseCode.localeCompare(b.courseCode) ||
            a.sectionId - b.sectionId,
        );
        const start = (page - 1) * this.pageSize;
        return send(res, 200, {
          success: true,
          page,
          nextPage: start + this.pageSize < sorted.length ? page + 1 : null,
          total: sorted.length,
          items: sorted.slice(start, start + this.pageSize).map((s) => ({
            key: this.key(s),
            courseCode: s.courseCode,
            sectionId: s.sectionId,
            nameEN: s.nameEN ?? null,
            nameTR: s.nameTR ?? null,
            deptCode: s.deptCode ?? null,
            instructor: s.instructor ? { id: 1, ...s.instructor } : null,
            students: s.students.map((st) => ({
              status: 'ACTIVE',
              ...st,
            })),
          })),
        });
      }
    }
    const session = path.match(/^\/attendance\/sessions\/([0-9a-f-]{36})$/);
    if (session && (req.method === 'PUT' || req.method === 'POST')) {
      if (this.failAttendanceWith) {
        const status = this.failAttendanceWith;
        this.failAttendanceWith = null;
        return fail(status, status === 422 ? 'PAYLOAD_INVALID' : 'ERROR');
      }
      const raw = await read(req);
      const body = JSON.parse(raw) as Record<string, any>;
      this.received.push({ sessionId: session[1], body });
      // SIS_STUB_DUMP=<file>: keeps every body as sent, one per line, so the
      // real EduMetrics validator can be run over them (AttendancePayload::parse).
      if (process.env.SIS_STUB_DUMP) {
        appendFileSync(process.env.SIS_STUB_DUMP, `${raw}\n`);
      }
      const known = new Set(this.sections.map((s) => this.key(s)));
      if ((body.sectionKeys as string[]).some((key) => !known.has(key))) {
        return fail(422, 'SECTION_NOT_FOUND');
      }
      const stored = this.sessions.get(session[1]);
      if (stored && stored.revision >= body.revision) {
        return send(res, 200, { success: true, result: 'STALE' });
      }
      this.sessions.set(session[1], { revision: body.revision, body });
      return send(res, 200, { success: true, result: 'APPLIED' });
    }
    return fail(404, 'NOT_FOUND');
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function read(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
