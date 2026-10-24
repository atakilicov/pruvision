'use client';

import { Button, FormError, selectClass, Table } from '@/components/ui/primitives';
import { useFormAction } from '@/components/ui/use-form-action';
import type { ActionState } from '@/lib/forms/action-state';
import { FIELD_LABELS } from './labels';

/** W05 step 2: each column of the file → a PRUVISION field, or ignored. */
export function MappingForm({
  columns,
  mapping,
  fields,
  sample,
  action,
}: {
  columns: string[];
  mapping: Record<string, string | null>;
  fields: { key: string; required: boolean }[];
  sample?: Record<string, string>[];
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
}) {
  const { state, pending, onSubmit } = useFormAction<ActionState>(action, {});
  return (
    <form onSubmit={onSubmit}>
      {state.error && <FormError>{state.error}</FormError>}
      <Table
        head={
          sample ? ['Column in file', 'Example', 'PRUVISION field'] : ['Column in file', 'PRUVISION field']
        }
      >
        {columns.map((column, i) => (
          <tr key={column}>
            <td>
              <label htmlFor={`col-${i}`}>{column}</label>
            </td>
            {sample && <td>{sample.find((row) => row[column])?.[column] ?? ''}</td>}
            <td>
              <select
                id={`col-${i}`}
                name={`col-${i}`}
                className={selectClass}
                defaultValue={mapping[column] ?? ''}
              >
                <option value="">Ignore this column</option>
                {fields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {FIELD_LABELS[f.key] ?? f.key}
                    {f.required ? ' (required)' : ''}
                  </option>
                ))}
              </select>
            </td>
          </tr>
        ))}
      </Table>
      <div style={{ marginTop: 14 }}>
        <Button type="submit" disabled={pending}>
          {pending ? 'Checking…' : 'Continue'}
        </Button>
      </div>
    </form>
  );
}
