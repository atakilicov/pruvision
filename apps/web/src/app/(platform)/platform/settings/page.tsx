import type { Metadata } from 'next';
import { InlineForm } from '@/components/ui/form-dialog';
import { Card, PageHeader } from '@/components/ui/primitives';
import { saveSettings } from '@/features/platform/actions';
import { platformSettings } from '@/features/platform/queries';

export const metadata: Metadata = { title: 'Platform settings' };

/** UC-19 step 4 */
export default async function PlatformSettingsPage() {
  const settings = await platformSettings();
  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Platform-wide values. Changes are recorded in the platform audit log."
      />
      <Card>
        <InlineForm
          action={saveSettings}
          submitLabel="Save"
          fields={[
            {
              name: 'supportEmail',
              label: 'Support e-mail',
              type: 'email',
              defaultValue: settings.supportEmail ?? '',
            },
            {
              name: 'maintenanceNotice',
              label: 'Maintenance notice',
              type: 'textarea',
              defaultValue: settings.maintenanceNotice ?? '',
              hint: 'Shown on the sign-in screens while set.',
            },
            {
              name: 'minMobileAppVersion',
              label: 'Oldest supported mobile app',
              defaultValue: settings.minMobileAppVersion ?? '',
              hint: 'Older apps ask the user to update, e.g. 1.4.0.',
            },
            {
              name: 'firmwareLinkMinutes',
              label: 'Firmware download link validity (minutes)',
              type: 'number',
              defaultValue: settings.firmwareLinkMinutes,
            },
          ]}
        />
      </Card>
    </>
  );
}
