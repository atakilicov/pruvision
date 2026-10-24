import Link from 'next/link';
import { DAY_NAMES } from './tabs';
import styles from './courses.module.css';

export interface GridSlot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  title: string;
  subtitle?: string;
  href?: string;
  masterType: 'PHYSICAL' | 'MOBILE';
}

/** A week as columns of days (W04). Weekend columns appear only when used. */
export function TimetableGrid({ slots }: { slots: GridSlot[] }) {
  const days = [1, 2, 3, 4, 5, ...[6, 7].filter((d) => slots.some((s) => s.dayOfWeek === d))];
  return (
    <div
      className={styles.week}
      style={{ gridTemplateColumns: `repeat(${days.length}, minmax(110px, 1fr))` }}
    >
      {days.map((day) => (
        <section key={day} className={styles.day} aria-label={DAY_NAMES[day]}>
          <h3>{DAY_NAMES[day]}</h3>
          {slots
            .filter((s) => s.dayOfWeek === day)
            .sort((a, b) => a.startTime.localeCompare(b.startTime))
            .map((s) => {
              const body = (
                <>
                  <span className={styles.time}>
                    {s.startTime}–{s.endTime}
                  </span>
                  <b>{s.title}</b>
                  {s.subtitle && <span>{s.subtitle}</span>}
                </>
              );
              return s.href ? (
                <Link key={s.id} href={s.href} className={styles.slot} data-mode={s.masterType}>
                  {body}
                </Link>
              ) : (
                <div key={s.id} className={styles.slot} data-mode={s.masterType}>
                  {body}
                </div>
              );
            })}
        </section>
      ))}
    </div>
  );
}
