/** What a Server Action returns to its form (WD-07). */
export interface ActionState<Field extends string = string> {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Partial<Record<Field, string>>;
}

export function text(form: FormData, name: string): string {
  return String(form.get(name) ?? '').trim();
}

export function int(form: FormData, name: string): number | undefined {
  const value = text(form, name);
  if (value === '') return undefined;
  const n = Number(value);
  return Number.isInteger(n) ? n : Number.NaN;
}
