'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Icon } from '../ui/icon';
import type { Section } from './sections';
import styles from './shell.module.css';

/**
 * The floating dock (visionOS ornament / macOS Dock): one button per section that
 * widens to show its label on hover and focus. The label is always the link's name; the unread
 * count is its description.
 */
export function Dock({ sections, unread }: { sections: Section[]; unread: number }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // As a tab bar on narrow screens the dock scrolls sideways: keep the current section in view.
  useEffect(() => {
    const bar = nav.current;
    const current = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar || !current || bar.scrollWidth <= bar.clientWidth) return;
    bar.scrollTo({ left: current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2 });
  }, [pathname]);
  return (
    <nav ref={nav} aria-label="Sections" className={styles.dock}>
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
                <Icon name={icon} size={24} />
                <span className={styles.dockLabel}>
                  <span>{label}</span>
                </span>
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
