import Link from 'next/link';
import { BrandLockup } from '@/components/ui/brand';
import styles from './site.module.css';

export function Nav() {
  return (
    <nav className={`${styles.glass} ${styles.nav}`} aria-label="PRUVISION">
      <a href="#top" className={styles.navBrand}><BrandLockup height={20} /></a>
      <a href="#device">Device</a>
      <a href="#how">How it works</a>
      <a href="#panel">Panel</a>
      <Link href="/sign-in" prefetch={false} className={styles.navSignIn}>Sign in</Link>
    </nav>
  );
}
