import type { Metadata } from 'next';
import { BrandLockup } from '@/components/ui/brand';
import styles from '@/features/auth/auth.module.css';
import { SignInForm } from '@/features/auth/sign-in-form';
import { DeviceSlot } from '@/features/devices/stage/device-slot';

export const metadata: Metadata = { title: 'Sign in' };

/** W01: the Physical Master starting up, the sign-in window beside it. */
export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { expired } = await searchParams;
  return (
    <main className={styles.screen}>
      <DeviceSlot variant="hero" className={styles.device} />
      <div className={styles.panel}>
        <BrandLockup height={20} className={styles.lockup} />
        <h1 className={styles.title}>Sign in</h1>
        <p className={styles.subtitle}>Attendance administration for your institution.</p>
        <SignInForm notice={expired ? 'Your session has ended. Sign in again.' : undefined} />
      </div>
    </main>
  );
}
