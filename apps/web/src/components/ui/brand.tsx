import styles from './brand.module.css';

/** Width ÷ height of brand/pruvision-lockup.svg (its viewBox is 511.8 × 100). */
const LOCKUP_RATIO = 511.8 / 100;

interface BrandProps {
  /** Height in px; the width follows from the artwork. */
  height: number;
  /** The text next to the logo already says PRUVISION: keep the logo away from screen readers. */
  decorative?: boolean;
  className?: string;
}

/** The PRUVISION mark, drawn in the current text colour. */
export function BrandMark(props: BrandProps) {
  return <Logo kind="mark" ratio={1} {...props} />;
}

/** The mark and the wordmark side by side, drawn in the current text colour. */
export function BrandLockup(props: BrandProps) {
  return <Logo kind="lockup" ratio={LOCKUP_RATIO} {...props} />;
}

function Logo({
  kind,
  ratio,
  height,
  decorative,
  className,
}: BrandProps & { kind: 'mark' | 'lockup'; ratio: number }) {
  return (
    <span
      className={[styles.logo, styles[kind], className].filter(Boolean).join(' ')}
      style={{ width: height * ratio, height }}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': 'PRUVISION' })}
    />
  );
}
