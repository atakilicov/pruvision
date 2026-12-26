import type { Metadata } from 'next';
import styles from '@/components/shell/shell.module.css';
import { ButtonLink } from '@/components/ui/primitives';

export const metadata: Metadata = { title: 'Not found' };

/** An address that is not a page of the panel. */
export default function NotFound() {
  return (
    <main className={styles.notice}>
      <h1>Page not found</h1>
      <p>The address is wrong, or the page has moved.</p>
      <ButtonLink href="/dashboard">Back to the panel</ButtonLink>
    </main>
  );
}
