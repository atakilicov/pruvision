'use client';

import styles from '@/components/shell/shell.module.css';
import { Button } from '@/components/ui/primitives';

/**
 * Failures outside a page, e.g. the panel's layout could not read the signed-in
 * user because the service is restarting. Pages have their own error.tsx.
 */
export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main className={styles.notice}>
      <h1>PRUVISION could not be loaded</h1>
      <p>
        The service did not answer as expected. Try again in a moment. If it keeps happening, send this
        reference to support: {error.digest ?? 'unavailable'}.
      </p>
      <Button variant="secondary" onClick={() => retry()}>
        Try again
      </Button>
    </main>
  );
}
