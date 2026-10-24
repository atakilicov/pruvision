import { redirect } from 'next/navigation';
import { Sidebar } from '@/components/shell/sidebar';
import styles from '@/components/shell/shell.module.css';
import { Button } from '@/components/ui/primitives';
import { signOut } from '@/features/auth/actions';
import { getCurrentUser, isInstitutionAdmin } from '@/lib/session/current-user';

/** Every page of the panel needs an Institution Admin of the selected institution. */
export default async function PanelLayout({ children }: LayoutProps<'/'>) {
  const user = await getCurrentUser();
  if (!user.institution && user.platformRoles.length > 0) redirect('/platform');
  if (!isInstitutionAdmin(user)) {
    return (
      <main className={styles.notice}>
        <h1>This panel is for Institution Admins</h1>
        <p>Instructors and students use the PRUVISION mobile app.</p>
        <form action={signOut}>
          <Button variant="secondary" type="submit">
            Sign out
          </Button>
        </form>
      </main>
    );
  }
  return (
    <div className={styles.shell}>
      <Sidebar user={user} scope="institution" />
      <main className={styles.main}>{children}</main>
    </div>
  );
}
