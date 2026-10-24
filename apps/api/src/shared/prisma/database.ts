import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/**
 * Database access for repositories. Inside a service method marked with
 * `@Transactional()` this is the open transaction; otherwise the shared client.
 */
@Injectable()
export class Database {
  constructor(
    private readonly host: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
  ) {}

  get client() {
    return this.host.tx;
  }
}
