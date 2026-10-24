'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import { toProblem } from '@/lib/api/problem';

export interface InviteState {
  ok?: boolean;
  message?: string;
  fieldErrors?: Partial<Record<'fullName' | 'email' | 'roles' | 'memberNumber', string>>;
  error?: string;
}

const ROLES = ['STUDENT', 'INSTRUCTOR', 'INSTITUTION_ADMIN'] as const;
type Role = (typeof ROLES)[number];

/** UC-11 step 3: invite a person, or add an existing account to this institution (4b). */
export async function inviteUser(_state: InviteState, form: FormData): Promise<InviteState> {
  const fullName = String(form.get('fullName') ?? '').trim();
  const email = String(form.get('email') ?? '').trim();
  const memberNumber = String(form.get('memberNumber') ?? '').trim();
  const roles = form.getAll('roles').filter((r): r is Role => ROLES.includes(r as Role));

  const fieldErrors: InviteState['fieldErrors'] = {};
  if (!fullName) fieldErrors.fullName = 'Enter the person’s name.';
  if (!email.includes('@')) fieldErrors.email = 'Enter an e-mail address.';
  if (roles.length === 0) fieldErrors.roles = 'Choose at least one role.';
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const client = await api();
  const result = await client.POST('/api/v1/users/invitations', {
    body: { fullName, email, roles, ...(memberNumber && { memberNumber }) },
  });
  if (!result.data) {
    const problem = toProblem(result.error, result.response.status);
    switch (problem.code) {
      case 'ALREADY_MEMBER':
        return { fieldErrors: { email: 'This person is already a member of the institution.' } };
      case 'MEMBER_NUMBER_TAKEN':
        return { fieldErrors: { memberNumber: 'Another member already has this number.' } };
      case 'VALIDATION_FAILED':
        return { error: 'Check the highlighted values and try again.' };
      default:
        return { error: 'The invitation could not be sent. Try again.' };
    }
  }

  revalidatePath('/users');
  return {
    ok: true,
    message:
      result.data.status === 'INVITED'
        ? `Invitation sent to ${result.data.email}.`
        : `${result.data.fullName} already had an account and was added to the institution.`,
  };
}
