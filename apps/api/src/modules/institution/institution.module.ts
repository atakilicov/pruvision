import { Module } from '@nestjs/common';
import { InstitutionAdministration } from './institution-administration.js';
import { InstitutionDirectory } from './institution-directory.js';
import { InstitutionsRepository } from './institutions.repository.js';
import { InstitutionController } from './institution.controller.js';
import { InstitutionService } from './institution.service.js';

/** Tenants and institution settings (UC-17, UC-19). */
@Module({
  controllers: [InstitutionController],
  providers: [
    InstitutionDirectory,
    InstitutionAdministration,
    InstitutionService,
    InstitutionsRepository,
  ],
  exports: [InstitutionDirectory, InstitutionAdministration],
})
export class InstitutionModule {}
