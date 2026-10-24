import type { Metadata } from 'next';
import { Card, Muted, PageHeader, Table } from '@/components/ui/primitives';
import { savePolicy } from '@/features/policies/actions';
import { PolicyForm } from '@/features/policies/policy-form';
import { loadPolicy } from '@/features/policies/queries';

export const metadata: Metadata = { title: 'Policies' };

/** W09 / UC-16 */
export default async function PoliciesPage() {
  const { policy, versions } = await loadPolicy();
  return (
    <>
      <PageHeader
        title="Policies"
        subtitle={
          policy.source === 'SYSTEM'
            ? 'Defaults for courses without their own policy. These are PRUVISION’s starting values until you save.'
            : `Defaults for courses without their own policy · version ${policy.version}`
        }
      />
      <PolicyForm policy={policy} action={savePolicy} />
      {versions.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <Card title="History">
            <Table head={['Version', 'Windows', 'Required', 'Tolerance', 'Threshold', 'Saved']}>
              {versions.map((v) => (
                <tr key={v.version}>
                  <td>{v.version}</td>
                  <td>{v.rules.windowCount}</td>
                  <td>{v.rules.requiredCount}</td>
                  <td>{v.rules.toleranceMinutes} min</td>
                  <td>
                    {v.minAttendanceRatio === null ? (
                      <Muted>—</Muted>
                    ) : (
                      `${Math.round(v.minAttendanceRatio * 100)}%`
                    )}
                  </td>
                  <td>
                    <Muted>
                      {new Date(v.createdAt).toLocaleString('en-GB', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </Muted>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}
    </>
  );
}
