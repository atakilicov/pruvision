'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { IconName } from './icon';
import { Button } from './primitives';
import styles from './ui.module.css';

/**
 * A button that opens a native modal dialog (focus trap and Esc come with
 * <dialog>). The content mounts only while open, so a form starts empty each time.
 */
export function Modal({
  trigger,
  triggerIcon,
  triggerVariant = 'primary',
  title,
  intro,
  children,
}: {
  trigger: string;
  triggerIcon?: IconName;
  triggerVariant?: 'primary' | 'secondary' | 'destructive';
  title: string;
  intro?: string;
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = `${title.replace(/\W+/g, '-').toLowerCase()}-title`;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <>
      <Button icon={triggerIcon} variant={triggerVariant} onClick={() => setOpen(true)}>
        {trigger}
      </Button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onClose={() => setOpen(false)}>
        <h2 id={titleId}>{title}</h2>
        {intro && <p className={styles['dialog-intro']}>{intro}</p>}
        {open && children(() => setOpen(false))}
      </dialog>
    </>
  );
}

export const dialogActionsClass = styles['dialog-actions'];
export const checksClass = styles.checks;
export const checkClass = styles.check;
export const toastClass = styles.toast;
export const dialogClass = styles.dialog;
export const dialogIntroClass = styles['dialog-intro'];
