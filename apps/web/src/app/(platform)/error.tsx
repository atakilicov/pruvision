'use client';

import { Button, PageHeader } from '@/components/ui/primitives';

/** Failures the page could not handle; the API's traceId helps support find the request. */
export default function PanelError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  /** Fetches the page again (`reset` would only re-render the failed result). */
  retry: () => void;
}) {
  return (
    <>
      <PageHeader
        title="This page could not be loaded"
        subtitle="The PRUVISION service did not answer as expected."
      />
      <p style={{ color: 'var(--label-2)', marginBottom: 16 }}>
        Try again. If it keeps happening, send this reference to support: {error.digest ?? 'unavailable'}.
      </p>
      <Button variant="secondary" onClick={() => retry()}>
        Try again
      </Button>
    </>
  );
}
