'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { Icon } from '../ui/icon';
import type { Command } from './sections';
import styles from './shell.module.css';

const noop = () => () => {};

/**
 * Sections, then actions; within each, best matches first: the label starts with the
 * query, then one of its words does, then the label or a keyword contains it.
 */
function search(commands: Command[], query: string): Command[] {
  const q = query.trim().toLocaleLowerCase('en');
  if (!q) return commands;
  const score = (c: Command) => {
    const label = c.label.toLocaleLowerCase('en');
    if (label.startsWith(q)) return 3;
    if (label.split(/[\s&]+/).some((word) => word.startsWith(q))) return 2;
    if (`${label} ${c.keywords ?? ''}`.includes(q)) return 1;
    return 0;
  };
  const group = (c: Command) => (c.group === 'Go to' ? 0 : 1);
  return commands
    .map((c) => ({ c, s: score(c) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => group(a.c) - group(b.c) || b.s - a.s)
    .map((r) => r.c);
}

/**
 * ⌘K (Ctrl+K): go to a section or start a frequent action. A native modal dialog
 * (focus stays inside, Esc closes, focus returns to where it was) holding a
 * combobox over a list box.
 */
export function CommandPalette({ commands }: { commands: Command[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const id = useId();
  const results = useMemo(() => search(commands, query), [commands, query]);
  const isMac = useSyncExternalStore(
    noop,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => true,
  );

  const open = () => {
    if (dialog.current?.open) return;
    setQuery('');
    setCurrent(0);
    dialog.current?.showModal();
    input.current?.focus();
  };

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else open();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const run = (command: Command | undefined) => {
    if (!command) return;
    dialog.current?.close();
    router.push(command.href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setCurrent((i) => (results.length ? (i + step + results.length) % results.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(results[current]);
    }
  };

  return (
    <>
      <button type="button" className={styles.searchButton} onClick={open} aria-keyshortcuts="Meta+K Control+K">
        <Icon name="search" size={16} />
        <span className={styles.searchLabel}>Search</span>
        <kbd className={styles.kbd} aria-hidden="true">
          {isMac ? '⌘K' : 'Ctrl K'}
        </kbd>
      </button>
      <dialog
        ref={dialog}
        className={styles.palette}
        aria-label="Command palette"
        onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      >
        <div className={styles.paletteField}>
          <Icon name="search" size={18} />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-results`}
            aria-activedescendant={results[current] ? `${id}-${current}` : undefined}
            aria-autocomplete="list"
            aria-label="Go to or do"
            placeholder="Go to a section or start an action"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCurrent(0);
            }}
            onKeyDown={onKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className={styles.kbd}>esc</kbd>
        </div>
        <ul id={`${id}-results`} role="listbox" aria-label="Results" className={styles.paletteResults}>
          {results.length === 0 && <li className={styles.paletteEmpty}>Nothing matches “{query}”.</li>}
          {results.map((command, i) => {
            const header = i === 0 || results[i - 1].group !== command.group ? command.group : null;
            return [
              header && (
                <li key={`${header}-header`} role="presentation" className={styles.paletteGroup}>
                  {header}
                </li>
              ),
              <li
                key={command.href + command.label}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === current}
                className={styles.paletteOption}
                onMouseMove={() => setCurrent(i)}
                onClick={() => run(command)}
              >
                <span>{command.label}</span>
                <Icon name="chevronRight" size={14} />
              </li>,
            ];
          })}
        </ul>
      </dialog>
    </>
  );
}
