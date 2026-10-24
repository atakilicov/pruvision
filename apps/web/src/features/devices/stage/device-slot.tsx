'use client';

import Link from 'next/link';
import { use, useId, useLayoutEffect, useRef, type RefObject } from 'react';
import type { DisplayScreen } from '../display/faces';
import styles from './device-slot.module.css';
import { StageContext, type SlotVariant } from './slots';

/**
 * A place for the device. `hero` is a figure the device fills (drag to turn it);
 * `page` and `corner` are links to the fleet, named after its state. `screen`
 * replaces the fleet screen while this slot holds the device.
 */
export function DeviceSlot({
  variant,
  screen,
  className,
}: {
  variant: SlotVariant;
  screen?: DisplayScreen;
  className?: string;
}) {
  const stage = use(StageContext);
  const id = useId();
  const element = useRef<HTMLElement>(null);
  const slots = stage?.slots;
  useLayoutEffect(() => {
    if (slots && element.current) slots.set(id, { element: element.current, variant, screen });
  }, [slots, id, variant, screen]);
  useLayoutEffect(() => () => slots?.delete(id), [slots, id]);
  if (!stage) return null;

  const classes = [styles.slot, styles[variant], className].filter(Boolean).join(' ');
  if (variant === 'hero') {
    // Named by what its display shows, e.g. "Display: pairing code K7Q2-M9XD".
    return (
      <figure ref={element} data-device-slot={variant} className={classes} aria-labelledby={`${id}-screen`}>
        <figcaption id={`${id}-screen`} className="visually-hidden">
          {(screen ?? stage.screen).text}
        </figcaption>
      </figure>
    );
  }
  return (
    <Link
      ref={element as RefObject<HTMLAnchorElement>}
      href={stage.link.href}
      aria-label={stage.link.label}
      data-device-slot={variant}
      className={classes}
    />
  );
}
