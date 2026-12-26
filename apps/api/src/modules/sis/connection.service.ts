import { Transactional } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment.js';
import type {
  SisConnection,
  SisSyncRun,
  SisTermLink,
} from '../../generated/prisma/client.js';
import { SecretBox } from '../../shared/crypto/secret-box.js';
import { DomainError } from '../../shared/errors/domain-error.js';
import { TenantContext } from '../../shared/tenancy/tenant-context.js';
import { Clock } from '../../shared/time/clock.js';
import { AuditLog } from '../audit/index.js';
import { CatalogSync } from '../scheduling/index.js';
import { SisError, type SisTermList } from './client/sis-client.js';
import { Connections, notConfigured } from './connections.js';
import { apiKeyPrefix, isApiKey } from './domain/api-key.js';
import { normaliseBaseUrl } from './domain/base-url.js';
import { assertEmailTemplate } from './domain/email-template.js';
import { PushRepository } from './repositories/push.repository.js';
import { SisRepository } from './repositories/sis.repository.js';

export interface ConnectionInput {
  baseUrl: string;
  /** Omitted to keep the stored key; required when the address changes. */
  apiKey?: string;
  studentEmailTemplate: string;
  syncHourLocal?: number;
  enabled?: boolean;
  inviteNewMembers?: boolean;
}

export interface ConnectionView {
  connection: SisConnection | null;
  pushes: { pending: number; failed: number; delivered: number };
  lastRun: SisSyncRun | null;
}

export interface TermLinkInput {
  year: number;
  semester: string;
  termId: string;
}

export interface TermsView {
  /** Null when the SIS answered; otherwise the error code. */
  error: string | null;
  active: { year: number; semester: string } | null;
  items: {
    year: number;
    semester: string;
    /** Null when the SIS could not be asked or no longer lists the term. */
    sectionCount: number | null;
    termId: string | null;
    termName: string | null;
  }[];
}

/** The institution's connection to its SIS and the terms taken from it (api-design §6.10). */
@Injectable()
export class ConnectionService {
  constructor(
    private readonly repository: SisRepository,
    private readonly pushes: PushRepository,
    private readonly connections: Connections,
    private readonly catalog: CatalogSync,
    private readonly secretBox: SecretBox,
    private readonly audit: AuditLog,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async get(): Promise<ConnectionView> {
    const institutionId = this.tenant.institutionId;
    const [connection, counts, runs] = await Promise.all([
      this.repository.findConnection(institutionId),
      this.pushes.countsByStatus(institutionId),
      this.repository.listRuns(institutionId, 1),
    ]);
    return {
      connection,
      pushes: {
        pending: counts.PENDING ?? 0,
        failed: counts.FAILED ?? 0,
        delivered: counts.DELIVERED ?? 0,
      },
      lastRun: runs[0] ?? null,
    };
  }

  @Transactional()
  async save(input: ConnectionInput): Promise<ConnectionView> {
    const institutionId = this.tenant.institutionId;
    const existing = await this.repository.findConnection(institutionId);
    const baseUrl = normaliseBaseUrl(
      input.baseUrl,
      this.config.get('NODE_ENV', { infer: true }) !== 'production',
    );
    assertEmailTemplate(input.studentEmailTemplate.trim());
    // The stored key is never sent to an address it was not entered for.
    if (!input.apiKey && (!existing || existing.baseUrl !== baseUrl)) {
      throw DomainError.invalid(
        'SIS_API_KEY_REQUIRED',
        'Enter the API key for this address',
      );
    }
    if (input.apiKey && !isApiKey(input.apiKey)) {
      throw DomainError.invalid(
        'SIS_API_KEY_INVALID',
        'The key must be the emk_… value printed by the SIS',
      );
    }
    const data = {
      baseUrl,
      studentEmailTemplate: input.studentEmailTemplate.trim(),
      syncHourLocal: input.syncHourLocal ?? existing?.syncHourLocal ?? 4,
      enabled: input.enabled ?? existing?.enabled ?? false,
      inviteNewMembers:
        input.inviteNewMembers ?? existing?.inviteNewMembers ?? false,
    };
    await this.repository.saveConnection(
      institutionId,
      data,
      input.apiKey
        ? {
            apiKey: this.secretBox.seal(Buffer.from(input.apiKey, 'utf8')),
            apiKeyPrefix: apiKeyPrefix(input.apiKey),
          }
        : undefined,
    );
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action: 'SIS_CONNECTION_CHANGED',
      entityType: 'SisConnection',
      entityId: institutionId,
      data: { ...data, apiKeyChanged: Boolean(input.apiKey) },
    });
    return this.get();
  }

  /** Asks the SIS for its terms; the outcome is stored on the connection. */
  async test(): Promise<
    { error: string | null; message: string | null } & Partial<SisTermList>
  > {
    const connection = await this.require();
    try {
      const list = await this.connections.call(
        connection,
        (client, credentials) => client.terms(credentials),
      );
      await this.repository.noteCheck(
        connection.institutionId,
        this.clock.now(),
        null,
      );
      return { error: null, message: null, ...list };
    } catch (error) {
      if (!(error instanceof SisError)) throw error;
      return { error: error.code, message: error.message };
    }
  }

  async terms(): Promise<TermsView> {
    const institutionId = this.tenant.institutionId;
    const connection = await this.require();
    const [links, terms] = await Promise.all([
      this.repository.termLinks(institutionId),
      this.catalog.listTerms(institutionId),
    ]);
    const termNames = new Map(terms.map((t) => [t.id, t.name]));
    let list: SisTermList | null = null;
    let error: string | null = null;
    try {
      list = await this.connections.call(connection, (client, credentials) =>
        client.terms(credentials),
      );
    } catch (caught) {
      if (!(caught instanceof SisError)) throw caught;
      error = caught.code;
    }
    const linkOf = (year: number, semester: string) =>
      links.find((l) => l.sisYear === year && l.sisSemester === semester);
    const items: TermsView['items'] = (list?.terms ?? []).map((term) => {
      const link = linkOf(term.year, term.semester);
      return {
        ...term,
        termId: link?.termId ?? null,
        termName: (link && termNames.get(link.termId)) ?? null,
      };
    });
    for (const link of links) {
      if (
        items.some(
          (i) => i.year === link.sisYear && i.semester === link.sisSemester,
        )
      )
        continue;
      items.push({
        year: link.sisYear,
        semester: link.sisSemester,
        sectionCount: null,
        termId: link.termId,
        termName: termNames.get(link.termId) ?? null,
      });
    }
    return { error, active: list?.active ?? null, items };
  }

  /** Replaces the set of linked terms. Unlinking a term stops its sync and its pushes. */
  @Transactional()
  async setTermLinks(inputs: TermLinkInput[]): Promise<SisTermLink[]> {
    const institutionId = this.tenant.institutionId;
    await this.require();
    const termIds = new Set(
      (await this.catalog.listTerms(institutionId)).map((t) => t.id),
    );
    const seenTerms = new Set<string>();
    const seenSis = new Set<string>();
    for (const input of inputs) {
      const sis = `${input.year}|${input.semester}`;
      if (!termIds.has(input.termId)) {
        throw DomainError.invalid('TERM_NOT_FOUND', 'The term does not exist', {
          termId: input.termId,
        });
      }
      if (seenTerms.has(input.termId) || seenSis.has(sis)) {
        throw DomainError.invalid(
          'SIS_TERM_LINK_DUPLICATE',
          'A term can be linked to one SIS term only, and the other way round',
        );
      }
      seenTerms.add(input.termId);
      seenSis.add(sis);
    }
    const existing = await this.repository.termLinks(institutionId);
    const same = (link: SisTermLink, input: TermLinkInput) =>
      link.termId === input.termId &&
      link.sisYear === input.year &&
      link.sisSemester === input.semester;
    for (const link of existing) {
      if (!inputs.some((input) => same(link, input))) {
        await this.repository.deleteTermLink(institutionId, link.id);
      }
    }
    for (const input of inputs) {
      if (!existing.some((link) => same(link, input))) {
        await this.repository.createTermLink({
          institutionId,
          termId: input.termId,
          sisYear: input.year,
          sisSemester: input.semester,
        });
      }
    }
    await this.audit.record({
      institutionId,
      actor: { type: 'USER', userId: this.tenant.user.userId },
      action: 'SIS_TERM_LINKS_CHANGED',
      entityType: 'SisConnection',
      entityId: institutionId,
      data: { links: inputs.map((i) => ({ ...i })) },
    });
    return this.repository.termLinks(institutionId);
  }

  private async require(): Promise<SisConnection> {
    const connection = await this.repository.findConnection(
      this.tenant.institutionId,
    );
    if (!connection) throw notConfigured();
    return connection;
  }
}
