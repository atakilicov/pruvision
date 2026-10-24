import styles from './shell.module.css';

/** While a page streams in: a title and a window, breathing softly (motionless with Reduce Motion). */
export function PageLoading() {
  return (
    <div className={styles.loading} role="status">
      <span className="visually-hidden">Loading…</span>
      <span className={styles.loadingTitle} aria-hidden="true" />
      <span className={styles.loadingWindow} aria-hidden="true" />
    </div>
  );
}
