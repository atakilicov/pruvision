// Operator command: connects an institution to EduMetrics from the server, so
// that the API key never passes through a browser. It checks the key against
// EduMetrics first and saves nothing if the check fails. The key is read from
// standard input.
//
//   echo "$KEY" | node --env-file=<api env> dist/modules/sis/cli/connect.js \
//     --institution demo --base-url https://edumetrics.example.edu.tr \
//     --email-template '{studentNo}@ogr.example.edu.tr' \
//     --term '2026:Fall=2026-27 Güz' --enable
//
// Without --enable the connection is saved switched off, as in the panel. With
// it, the running API starts the first synchronisation at its next check
// (SIS_SYNC_MS). It reads the institution and term tables directly, because
// there is no signed-in administrator to ask the other modules for.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../generated/prisma/client.js';
import { SecretBox } from '../../../shared/crypto/secret-box.js';
import { PG_SESSION_OPTIONS } from '../../../shared/prisma/pg-session.js';
import { SisClient, type SisTermList } from '../client/sis-client.js';
import { apiKeyPrefix, isApiKey } from '../domain/api-key.js';
import { normaliseBaseUrl } from '../domain/base-url.js';
import { assertEmailTemplate } from '../domain/email-template.js';

export interface ConnectOptions {
  /** Slug of the institution. */
  institution: string;
  baseUrl: string;
  apiKey: string;
  studentEmailTemplate: string;
  /** SIS terms to take sections from, each with the name of the PRUVISION term. */
  terms: { year: number; semester: string; termName: string }[];
  enabled: boolean;
  /** Development only: allow http:// and local addresses. */
  allowInsecure: boolean;
}

export interface ConnectResult {
  institutionId: string;
  baseUrl: string;
  sis: SisTermList;
  linked: { year: number; semester: string; termName: string }[];
}

/** A mistake in the input, reported without a stack trace. */
export class ConnectError extends Error {}

export async function connectInstitution(
  prisma: PrismaClient,
  secretBox: SecretBox,
  client: SisClient,
  options: ConnectOptions,
  now = new Date(),
): Promise<ConnectResult> {
  const institution = await prisma.institution.findUnique({
    where: { slug: options.institution },
  });
  if (!institution) {
    throw new ConnectError(
      `No institution has the slug "${options.institution}"`,
    );
  }
  const institutionId = institution.id;
  const baseUrl = normaliseBaseUrl(options.baseUrl, options.allowInsecure);
  const studentEmailTemplate = options.studentEmailTemplate.trim();
  assertEmailTemplate(studentEmailTemplate);
  if (!isApiKey(options.apiKey)) {
    throw new ConnectError(
      'The key must be the emk_… value printed by the SIS',
    );
  }

  const sis = await client.terms({ baseUrl, apiKey: options.apiKey });
  const terms = await prisma.term.findMany({ where: { institutionId } });
  const links = options.terms.map((wanted) => {
    const term = terms.find((t) => t.name === wanted.termName);
    if (!term) {
      throw new ConnectError(
        `The institution has no term "${wanted.termName}" (it has: ${terms.map((t) => t.name).join(', ') || 'none'})`,
      );
    }
    if (
      !sis.terms.some(
        (t) => t.year === wanted.year && t.semester === wanted.semester,
      )
    ) {
      throw new ConnectError(
        `The SIS has no term ${wanted.year} ${wanted.semester}`,
      );
    }
    return { ...wanted, termId: term.id };
  });

  await prisma.$transaction(async (tx) => {
    const data = { baseUrl, studentEmailTemplate, enabled: options.enabled };
    const key = {
      apiKey: secretBox.seal(Buffer.from(options.apiKey, 'utf8')),
      apiKeyPrefix: apiKeyPrefix(options.apiKey),
      lastCheckedAt: now,
      lastError: null,
    };
    await tx.sisConnection.upsert({
      where: { institutionId },
      create: { institutionId, ...data, ...key },
      update: { ...data, ...key },
    });
    for (const link of links) {
      const existing = await tx.sisTermLink.findFirst({
        where: {
          institutionId,
          OR: [
            { termId: link.termId },
            { sisYear: link.year, sisSemester: link.semester },
          ],
        },
      });
      if (!existing) {
        await tx.sisTermLink.create({
          data: {
            institutionId,
            termId: link.termId,
            sisYear: link.year,
            sisSemester: link.semester,
          },
        });
      } else if (
        existing.termId !== link.termId ||
        existing.sisYear !== link.year ||
        existing.sisSemester !== link.semester
      ) {
        throw new ConnectError(
          `"${link.termName}" or ${link.year} ${link.semester} is already linked to another term; change it in the panel`,
        );
      }
    }
    await tx.auditEntry.create({
      data: {
        institutionId,
        actorType: 'SYSTEM',
        action: 'SIS_CONNECTION_CHANGED',
        entityType: 'SisConnection',
        entityId: institutionId,
        data: {
          ...data,
          apiKeyChanged: true,
          source: 'CLI',
          links: links.map(({ year, semester, termId }) => ({
            year,
            semester,
            termId,
          })),
        },
      },
    });
  });

  return {
    institutionId,
    baseUrl,
    sis,
    linked: links.map(({ year, semester, termName }) => ({
      year,
      semester,
      termName,
    })),
  };
}

/** `2026:Fall=2026-27 Güz` → the SIS term and the PRUVISION term's name. */
export function parseTermLink(value: string): ConnectOptions['terms'][number] {
  const match = /^(\d{4}):([^=]+)=(.+)$/.exec(value.trim());
  if (!match) {
    throw new ConnectError(
      `--term must look like 2026:Fall=<PRUVISION term name>, got "${value}"`,
    );
  }
  return {
    year: Number(match[1]),
    semester: match[2].trim(),
    termName: match[3].trim(),
  };
}

async function readStdin(): Promise<string> {
  let text = '';
  for await (const chunk of process.stdin) text += String(chunk);
  return text.trim();
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      institution: { type: 'string' },
      'base-url': { type: 'string' },
      'email-template': { type: 'string' },
      term: { type: 'string', multiple: true },
      enable: { type: 'boolean', default: false },
    },
  });
  const required = (name: 'institution' | 'base-url' | 'email-template') => {
    const value = values[name];
    if (!value) throw new ConnectError(`--${name} is required`);
    return value;
  };
  const env = (name: string) => {
    const value = process.env[name];
    if (!value) throw new ConnectError(`${name} is not set`);
    return value;
  };
  const options: ConnectOptions = {
    institution: required('institution'),
    baseUrl: required('base-url'),
    studentEmailTemplate: required('email-template'),
    terms: (values.term ?? []).map(parseTermLink),
    enabled: values.enable,
    allowInsecure: process.env.NODE_ENV !== 'production',
    apiKey: await readStdin(),
  };
  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: env('DATABASE_URL'),
      options: PG_SESSION_OPTIONS,
    }),
  });
  try {
    const result = await connectInstitution(
      prisma,
      new SecretBox(Buffer.from(env('DATA_ENCRYPTION_KEY'), 'base64')),
      new SisClient(),
      options,
    );
    const { sis } = result;
    console.log(`Connected to ${result.baseUrl}`);
    console.log(
      `The SIS lists ${sis.terms.length} term(s)` +
        (sis.active
          ? `; active: ${sis.active.year} ${sis.active.semester}`
          : ''),
    );
    for (const link of result.linked) {
      console.log(`Linked ${link.year} ${link.semester} → ${link.termName}`);
    }
    console.log(
      options.enabled
        ? 'Switched on: the API starts the first synchronisation at its next check.'
        : 'Saved switched off: nothing is synchronised or sent until it is switched on.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await main();
  } catch (error) {
    // SisError, DomainError and ConnectError all carry a message meant for the operator.
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
