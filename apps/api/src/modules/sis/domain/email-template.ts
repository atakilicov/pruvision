import { DomainError } from '../../../shared/errors/domain-error.js';

const PLACEHOLDER = '{studentNo}';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** EduMetrics has no student e-mail: the connection's template builds one from the number. */
export function studentEmail(template: string, studentNo: string): string {
  return template.replace(PLACEHOLDER, studentNo.trim()).toLowerCase();
}

export function assertEmailTemplate(template: string): void {
  const parts = template.split(PLACEHOLDER);
  if (parts.length !== 2 || !EMAIL.test(studentEmail(template, '12345'))) {
    throw DomainError.invalid(
      'SIS_EMAIL_TEMPLATE_INVALID',
      `The template must contain ${PLACEHOLDER} once and form an e-mail address, e.g. ${PLACEHOLDER}@ogr.example.edu.tr`,
    );
  }
}

export function isEmail(value: string): boolean {
  return EMAIL.test(value);
}
