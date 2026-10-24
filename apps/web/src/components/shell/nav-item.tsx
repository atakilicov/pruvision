'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '../ui/icon';
import styles from './shell.module.css';

export function NavItem({
  href,
  icon,
  label,
  count,
  exact,
}: {
  href: string;
  icon: IconName;
  label: string;
  /** A badge, e.g. unread notifications. */
  count?: number;
  /** Active only on this path, not below it (e.g. the platform overview). */
  exact?: boolean;
}) {
  const pathname = usePathname();
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`));
  return (
    <Link href={href} className={styles.item} aria-current={active ? 'page' : undefined}>
      <Icon name={icon} size={17} />
      {label}
      {count ? (
        <span className={styles.count} aria-label={`${count} unread`}>
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
