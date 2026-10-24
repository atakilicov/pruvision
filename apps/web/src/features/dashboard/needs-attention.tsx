import Link from 'next/link';
import { Icon } from '@/components/ui/icon';
import { Card, Tile } from '@/components/ui/primitives';
import styles from './dashboard.module.css';
import type { Attention } from './queries';

/** Each item links to the place where it is solved (W02). */
export function NeedsAttention({ items, devicesTotal }: { items: Attention[]; devicesTotal: number }) {
  return (
    <Card title="Needs attention">
      {items.length === 0 ? (
        <p className={styles.clear}>
          <Tile icon="check" tone="green" />
          {devicesTotal === 0
            ? 'Nothing needs you right now. No Physical Masters are registered yet.'
            : 'Nothing needs you right now. All Physical Masters are reporting.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className={styles.row}>
                <Tile icon={item.icon} tone={item.tone} />
                <div className={styles.text}>
                  <b>{item.title}</b>
                  <span>{item.text}</span>
                </div>
                <Icon name="chevronRight" size={15} className={styles.chevron} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
