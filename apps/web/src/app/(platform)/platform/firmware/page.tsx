import type { Metadata } from 'next';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import { Bar, Card, EmptyState, Muted, PageHeader, Status, Table } from '@/components/ui/primitives';
import { DEVICE_STATES } from '@/features/devices/state';
import { startRollout, uploadRelease } from '@/features/platform/actions';
import { firmware } from '@/features/platform/queries';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Firmware & fleet' };

/** P03 / UC-18 steps 3–4, 4a (NFR-R5). */
export default async function FirmwarePage() {
  const { releases, devices } = await firmware();
  const now = new Date();
  return (
    <>
      <PageHeader
        title="Firmware & fleet"
        subtitle="Signed firmware goes to a pilot group first. A device that fails to boot the new image rolls back by itself and is reported here."
        actions={
          <FormDialog
            trigger="Upload release"
            triggerIcon="upload"
            title="Upload a firmware release"
            intro="The SHA-256 is checked against the image. Devices verify the signature with their built-in key before installing."
            submitLabel="Upload"
            action={uploadRelease}
            fields={[
              { name: 'version', label: 'Version', placeholder: '1.2.0' },
              { name: 'image', label: 'Image', type: 'file', accept: '.bin' },
              { name: 'sha256', label: 'SHA-256', placeholder: '64 hex characters' },
              { name: 'signature', label: 'Signature (base64)', type: 'textarea' },
              { name: 'notes', label: 'Release notes', type: 'textarea', hint: 'Optional.' },
            ]}
          />
        }
      />
      <Card title="Releases">
        {releases.length === 0 ? (
          <EmptyState title="No releases yet" />
        ) : (
          <Table head={['Version', 'Uploaded', 'Roll-out', 'Rolled back', '']}>
            {releases.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.version}</b>
                  {r.notes && (
                    <>
                      <br />
                      <Muted>{r.notes}</Muted>
                    </>
                  )}
                </td>
                <td>
                  <Muted>{formatSince(r.createdAt, now)}</Muted>
                </td>
                <td style={{ minWidth: 200 }}>
                  {r.progress.total === 0 ? (
                    <Muted>not rolled out</Muted>
                  ) : (
                    <Bar
                      label=""
                      value={r.progress.succeeded / r.progress.total}
                      text={`${r.progress.succeeded} / ${r.progress.total}`}
                      tone="green"
                    />
                  )}
                </td>
                <td>{r.progress.failed || <Muted>0</Muted>}</td>
                <td>
                  {r.rolloutIds.map((id, i) => (
                    <Link key={id} href={`/platform/firmware/rollouts/${id}`} style={{ marginRight: 8 }}>
                      Roll-out {i + 1}
                    </Link>
                  ))}
                </td>
              </tr>
            ))}
          </Table>
        )}
        {releases.length > 0 && devices.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <FormDialog
              trigger="Start a roll-out"
              triggerIcon="cpu"
              triggerVariant="secondary"
              title="Start a roll-out"
              intro="Choose a small pilot group first. The devices download the image within the link’s validity and report back."
              submitLabel="Offer the update"
              action={startRollout}
              fields={[
                {
                  name: 'releaseId',
                  label: 'Release',
                  type: 'select',
                  options: releases.map((r) => ({ value: r.id, label: r.version })),
                },
                {
                  name: 'deviceIds',
                  label: 'Pilot group',
                  type: 'checkboxes',
                  options: devices.map((d) => ({
                    value: d.id,
                    label: `${d.serialNumber} · ${d.institutionName} · ${d.firmwareVersion ?? 'unknown'}`,
                  })),
                },
              ]}
            />
          </div>
        )}
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Fleet">
        {devices.length === 0 ? (
          <EmptyState title="No devices registered" />
        ) : (
          <Table head={['Device', 'Institution', 'State', 'Firmware', 'Last contact']}>
            {devices.map((d) => {
              const state = DEVICE_STATES[d.state] ?? { label: d.state, tone: 'gray' as const };
              return (
                <tr key={d.id}>
                  <td>{d.serialNumber}</td>
                  <td>{d.institutionName}</td>
                  <td>
                    <Status tone={d.online || state.tone === 'red' ? state.tone : 'gray'}>
                      {d.online ? state.label : 'Not reporting'}
                    </Status>
                  </td>
                  <td>{d.firmwareVersion ?? <Muted>—</Muted>}</td>
                  <td>
                    <Muted>{formatSince(d.lastSeenAt, now)}</Muted>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
