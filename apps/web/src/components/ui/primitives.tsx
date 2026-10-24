import {
  cloneElement,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import { Icon, type IconName } from './icon';
import styles from './ui.module.css';

type Tone = 'blue' | 'indigo' | 'gray' | 'green' | 'orange' | 'red';

export function Button({
  variant = 'primary',
  wide,
  icon,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'destructive';
  wide?: boolean;
  icon?: IconName;
}) {
  const classes = [styles.button, styles[variant], wide && styles.wide, className].filter(Boolean).join(' ');
  return (
    <button className={classes} {...props}>
      {icon && <Icon name={icon} size={15} />}
      {children}
    </button>
  );
}

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`${styles.badge} ${styles[`badge-${tone}`]}`}>{children}</span>;
}

export function Status({ tone, children }: { tone: Exclude<Tone, 'indigo'>; children: ReactNode }) {
  return (
    <span className={styles.status}>
      <span className={`${styles.dot} ${styles[`dot-${tone}`]}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Tile({
  icon,
  tone,
}: {
  icon: IconName;
  tone: 'blue' | 'red' | 'orange' | 'green' | 'indigo';
}) {
  return (
    <span className={`${styles.tile} ${styles[`tile-${tone}`]}`} aria-hidden="true">
      <Icon name={icon} size={17} />
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <div>
        <h1>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {actions}
      <DeviceSlot variant="page" className={styles['header-device']} />
    </header>
  );
}

export function Kpis({ children }: { children: ReactNode }) {
  return <div className={styles.kpis}>{children}</div>;
}

export function Kpi({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className={styles.kpi}>
      <span className={styles['kpi-label']}>{label}</span>
      <span className={styles['kpi-value']}>{value}</span>
      {note && <span className={styles['kpi-note']}>{note}</span>}
    </div>
  );
}

export function Card({
  title,
  children,
  wide,
}: {
  title?: string;
  children: ReactNode;
  /** Spans every column of a Grid. */
  wide?: boolean;
}) {
  // A titled card is a named region, so assistive technology (and tests) can find it.
  const titleId = title && `card-${title.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <section
      className={wide ? `${styles.card} ${styles['span-all']}` : styles.card}
      aria-labelledby={titleId || undefined}
    >
      {title && (
        <h2 id={titleId} className={styles['card-title']}>
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className={styles['table-wrap']}>
      <table className={styles.table}>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className={styles.muted}>{children}</span>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <strong>{title}</strong>
      {children}
    </div>
  );
}

/** Tabs that are links (filters kept in the URL). */
export function Segmented({ items }: { items: { label: string; href: string; active: boolean }[] }) {
  return (
    <nav className={styles.segmented}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={styles.segment}
          aria-current={item.active ? 'page' : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * A labelled input. The label points at the input; hint and error are linked
 * with aria-describedby, so they are announced but not part of the name.
 */
export function Field({
  label,
  name,
  hint,
  error,
  children,
}: {
  label: string;
  /** Used to build the input's id. */
  name: string;
  hint?: string;
  error?: string;
  children: ReactElement<InputHTMLAttributes<HTMLInputElement>>;
}) {
  const id = `field-${name}`;
  const note = error ?? hint;
  return (
    <div className={styles.field}>
      <label className={styles['field-label']} htmlFor={id}>
        {label}
      </label>
      {cloneElement(children, {
        id,
        'aria-describedby': note ? `${id}-note` : undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {note && (
        <p id={`${id}-note`} className={error ? styles['field-error'] : styles['field-hint']}>
          {note}
        </p>
      )}
    </div>
  );
}

/** A group of checkboxes or radios under one caption. */
export function FieldSet({
  legend,
  error,
  children,
}: {
  legend: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className={`${styles.field} ${styles.fieldset}`}>
      <legend className={styles['field-label']}>{legend}</legend>
      {children}
      {error && <p className={styles['field-error']}>{error}</p>}
    </fieldset>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p className={styles['form-error']} role="alert">
      {children}
    </p>
  );
}

export const inputClass = styles.input;

/** Cards side by side, one column on narrow screens. */
export function Grid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

/** Label–value rows inside a card. */
export function Rows({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className={styles.rows}>
      {items.map(([label, value], i) => (
        <div key={i} className={styles.row}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Progress through a fixed sequence (W05/W06 import). */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className={styles.steps} aria-label="Progress">
      {steps.map((step, i) => (
        <li
          key={step}
          data-state={i < current ? 'done' : undefined}
          aria-current={i === current ? 'step' : undefined}
        >
          {step}
        </li>
      ))}
    </ol>
  );
}

/** A labelled horizontal bar for a share between 0 and 1. */
export function Bar({
  label,
  value,
  text,
  tone,
}: {
  label: ReactNode;
  value: number;
  text: string;
  tone?: 'orange' | 'green';
}) {
  const width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
  return (
    <div className={styles.bar}>
      <span>{label}</span>
      <span className={styles['bar-track']} role="presentation">
        <span className={styles['bar-fill']} data-tone={tone} style={{ width }} />
      </span>
      <b>{text}</b>
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className={styles.toolbar}>{children}</div>;
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles.back}>
      ‹ {children}
    </Link>
  );
}

export function Note({ tone, children }: { tone?: 'blue'; children: ReactNode }) {
  return (
    <p className={styles.note} data-tone={tone}>
      {children}
    </p>
  );
}

export const selectClass = `${styles.input} ${styles.select}`;
export const monoClass = styles.mono;
export const linkClass = styles.link;
export const inlineErrorClass = styles['inline-error'];

/** A link that looks like a secondary button, for navigation and downloads among actions. */
export function ButtonLink({
  href,
  icon,
  children,
  download,
  variant = 'secondary',
}: {
  href: string;
  icon?: IconName;
  children: ReactNode;
  /** Plain <a> for file downloads (route handlers), not client navigation. */
  download?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const className = `${styles.button} ${styles[variant]}`;
  const body = (
    <>
      {icon && <Icon name={icon} size={15} />}
      {children}
    </>
  );
  return download ? (
    <a href={href} className={className}>
      {body}
    </a>
  ) : (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
}

/** Table row that opens `href` when clicked anywhere; `title` is the row's visible link. */
export function LinkRow({ href, title, children }: { href: string; title: ReactNode; children: ReactNode }) {
  return (
    <tr className={styles['row-link']}>
      <td>
        <Link href={href} className={styles.stretch}>
          {title}
        </Link>
      </td>
      {children}
      <td className={styles['chevron-cell']} aria-hidden="true">
        <Icon name="chevronRight" size={14} />
      </td>
    </tr>
  );
}
