import { Global, Module } from '@nestjs/common';
import { Database } from './database.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [PrismaService, Database],
  exports: [PrismaService, Database],
})
export class PrismaModule {}
