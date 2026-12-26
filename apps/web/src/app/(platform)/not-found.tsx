import type { Metadata } from 'next';
import { ButtonLink, PageHeader } from '@/components/ui/primitives';

export const metadata: Metadata = { title: 'Not found' };

/** A link to something that was deleted, or a mistyped address. */
export default function PlatformNotFound() {
  return (
    <>
      <PageHeader title="Not found" subtitle="This item does not exist any more, or the address is wrong." />
      <ButtonLink href="/platform">Back to the platform console</ButtonLink>
    </>
  );
}
