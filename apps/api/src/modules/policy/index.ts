// Public API of the policy module.
export { PolicyModule } from './policy.module.js';
export {
  PolicyCatalog,
  type CoursePolicyView,
  type InstitutionPolicyView,
  type PolicySnapshot,
  type PolicySource,
} from './policy-catalog.js';
export type { PolicyRules, InstructorLimits } from './domain/policy-rules.js';
export { PolicyRulesDto } from './dto/policy-rules.dto.js';
export {
  CoursePolicyResponse,
  PolicyVersionResponse,
} from './dto/policy.response.js';
export * from './events.js';
