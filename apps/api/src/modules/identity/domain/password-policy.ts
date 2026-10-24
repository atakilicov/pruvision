import { DomainError } from '../../../shared/errors/domain-error.js';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordProblem =
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'MISSING_LETTER'
  | 'MISSING_DIGIT'
  | 'CONTAINS_EMAIL_NAME';

/** Reasons why a password is not acceptable; empty when it is. */
export function passwordProblems(
  password: string,
  email: string,
): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) problems.push('TOO_SHORT');
  if (password.length > PASSWORD_MAX_LENGTH) problems.push('TOO_LONG');
  if (!/\p{L}/u.test(password)) problems.push('MISSING_LETTER');
  if (!/\d/.test(password)) problems.push('MISSING_DIGIT');
  const name = email.split('@')[0].toLowerCase();
  if (name.length >= 3 && password.toLowerCase().includes(name)) {
    problems.push('CONTAINS_EMAIL_NAME');
  }
  return problems;
}

export function assertAcceptablePassword(
  password: string,
  email: string,
): void {
  const problems = passwordProblems(password, email);
  if (problems.length > 0) {
    throw DomainError.invalid(
      'PASSWORD_TOO_WEAK',
      'The password does not meet the policy',
      {
        problems,
        minLength: PASSWORD_MIN_LENGTH,
      },
    );
  }
}
