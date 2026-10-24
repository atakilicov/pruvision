import { redirect } from 'next/navigation';
import { Sidebar } from '@/components/shell/sidebar';
import styles from '@/components/shell/shell.module.css';
import { getCurrentUser } from '@/lib/session/current-user';

/** The platform console (P01–P03) needs a platform-scoped session (AD-09). */
export default async function PlatformLayout({ children }: LayoutProps<'/'>) {
  const user = await getCurrentUser();
  if (user.institution || user.platformRoles.length === 0) redirect('/dashboard');
  return (
    <div className={styles.shell}>
      <Sidebar user={user} scope="platform" />
      <main className={styles.main}>{children}</main>
    </div>
  );
}
