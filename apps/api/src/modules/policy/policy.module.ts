import { Module } from '@nestjs/common';
import { DefaultPolicyService } from './default-policy.service.js';
import { PoliciesController } from './policies.controller.js';
import { PolicyCatalog } from './policy-catalog.js';
import { PolicyRepository } from './policy.repository.js';

/** Attendance policy versions and snapshots (UC-08, UC-16, NFR-M1). */
@Module({
  controllers: [PoliciesController],
  providers: [PolicyCatalog, DefaultPolicyService, PolicyRepository],
  exports: [PolicyCatalog],
})
export class PolicyModule {}
