'use client';

import { createContext } from 'react';
import type { DisplayScreen } from '../display/faces';
import type { Anchor } from './stage-motion';

// Shared by the slots (small, in every page's bundle) and the stage (the heavy part).

export type SlotVariant = 'hero' | 'page' | 'corner';

export const VARIANTS: Record<SlotVariant, { rank: number; fit: 'frame' | 'device'; anchor: Anchor; lively: boolean }> = {
  /** The page's centrepiece: the whole picture, device and floor, turns by hand. */
  hero: { rank: 3, fit: 'frame', anchor: 'flow', lively: true },
  /** Next to the page title on narrow screens: the device fills the slot. */
  page: { rank: 2, fit: 'device', anchor: 'flow', lively: false },
  /** In the top ornaments. */
  corner: { rank: 1, fit: 'device', anchor: 'fixed', lively: false },
};

export interface SlotEntry {
  element: HTMLElement;
  variant: SlotVariant;
  screen?: DisplayScreen;
}

export class Slots {
  private readonly entries = new Map<string, SlotEntry>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  set(id: string, entry: SlotEntry) {
    this.entries.set(id, entry);
    this.emit();
  }

  delete(id: string) {
    if (this.entries.delete(id)) this.emit();
  }

  /** The visible slot that matters most (CSS hides the others, e.g. per screen width). */
  active(): SlotEntry | null {
    let best: SlotEntry | null = null;
    for (const entry of this.entries.values()) {
      if (!entry.element.isConnected || entry.element.getClientRects().length === 0) continue;
      if (!best || VARIANTS[entry.variant].rank > VARIANTS[best.variant].rank) best = entry;
    }
    return best;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  snapshot = () => this.version;

  private emit() {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}

export interface Stage {
  slots: Slots;
  /** What the display shows where a slot brings nothing of its own (the fleet). */
  screen: DisplayScreen;
  /** Where the small device leads, and its accessible name (the fleet's state). */
  link: { href: string; label: string };
}

export const StageContext = createContext<Stage | null>(null);
