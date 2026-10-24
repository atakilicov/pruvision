'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from '../ui/icon';
import type { Section } from './sections';
import styles from './shell.module.css';

/**
 * The floating dock (visionOS ornament / macOS Dock): one button per section, its
 * label shown on hover and focus. The label is always the link's name; the unread
 * count is its description.
 */
export function Dock({ sections, unread }: { sections: Section[]; unread: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Sections" className={styles.dock}>
      <ul className={styles.dockItems}>
        {sections.map(({ href, icon, label, exact }) => {
          const active = pathname === href || (!exact && pathname.startsWith(`${href}/`));
          const count = href === '/notifications' ? unread : 0;
          return (
            <li key={href}>
              <Link
                href={href}
                className={styles.dockItem}
                aria-current={active ? 'page' : undefined}
                aria-describedby={count ? 'dock-unread' : undefined}
              >
                <Icon name={icon} size={22} />
                <span className={styles.dockLabel}>{label}</span>
                {count > 0 && (
                  <span className={styles.badge} aria-hidden="true">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {unread > 0 && (
        <span id="dock-unread" hidden>
          {unread} unread
        </span>
      )}
    </nav>
  );
}
