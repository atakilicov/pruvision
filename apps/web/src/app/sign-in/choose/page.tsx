import type { Schema } from '@pruvision/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BrandLockup } from '@/components/ui/brand';
import { Icon } from '@/components/ui/icon';
import { Tile } from '@/components/ui/primitives';
import { chooseContext } from '@/features/auth/actions';
import styles from '@/features/auth/auth.module.css';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import { SELECTION_COOKIE } from '@/lib/session/tokens';

export const metadata: Metadata = { title: 'Choose institution' };

const ROLE_NAMES = {
  INSTITUTION_ADMIN: 'Institution Admin',
  INSTRUCTOR: 'Instructor',
  STUDENT: 'Student',
} as const;

/** UC-01 step 3 (M03 on the web). */
export default async function ChooseContextPage() {
  const pending = (await cookies()).get(SELECTION_COOKIE)?.value;
  if (!pending) redirect('/sign-in');
  const { contexts } = JSON.parse(pending) as { contexts: Schema<'LoginContextResponse'>[] };

  return (
    <main className={styles.screen}>
      <DeviceSlot variant="hero" className={styles.device} />
      <div className={styles.panel}>
        <BrandLockup height={20} className={styles.lockup} />
        <h1 className={styles.title}>Choose where to work</h1>
        <p className={styles.subtitle}>Your account belongs to more than one institution.</p>
        <div className={styles.choices}>
          {contexts.map((context) => (
            <form key={context.institutionId ?? 'platform'} action={chooseContext}>
              <input type="hidden" name="scope" value={context.scope} />
              {context.institutionId && (
                <input type="hidden" name="institutionId" value={context.institutionId} />
              )}
              <button type="submit" className={styles.choice}>
                <Tile
                  icon={context.scope === 'PLATFORM' ? 'cpu' : 'building'}
                  tone={context.scope === 'PLATFORM' ? 'indigo' : 'blue'}
                />
                <div className={styles.choiceText}>
                  <b>{context.institutionName ?? 'PRUVISION platform'}</b>
                  <span className={styles.choiceRoles}>
                    {context.scope === 'PLATFORM'
                      ? 'Platform administration'
                      : context.roles.map((role) => ROLE_NAMES[role]).join(', ')}
                  </span>
                </div>
                <Icon name="chevronRight" size={15} />
              </button>
            </form>
          ))}
        </div>
        <Link href="/sign-in" className={styles.back}>
          Use another account
        </Link>
      </div>
    </main>
  );
}
