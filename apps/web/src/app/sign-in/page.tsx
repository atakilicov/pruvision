import type { Metadata } from 'next';
import { BrandMark } from '@/components/ui/brand';
import styles from '@/features/auth/auth.module.css';
import { SignInForm } from '@/features/auth/sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

/** W01 */
export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { expired } = await searchParams;
  return (
    <main className={styles.screen}>
      <div className={styles.panel}>
        <BrandMark height={48} decorative className={styles.mark} />
        <h1 className={styles.title}>Sign in to PRUVISION</h1>
        <p className={styles.subtitle}>Administration</p>
        <SignInForm notice={expired ? 'Your session has ended. Sign in again.' : undefined} />
      </div>
    </main>
  );
}
