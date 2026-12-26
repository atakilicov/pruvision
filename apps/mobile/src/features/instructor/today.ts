// The instructor's "today" (I01).

import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { startOfDay } from '@/lib/format';

/**
 * 00:00 of today. Checked every half minute and when the app comes back to
 * the foreground (timers do not run in the background), so a screen that
 * stays mounted overnight moves on to the new day.
 */
export function useToday(): Date {
  const [day, setDay] = useState(() => startOfDay(new Date()).getTime());
  useEffect(() => {
    // The same number on the same day, so this re-renders only at midnight.
    const check = () => setDay(startOfDay(new Date()).getTime());
    const timer = setInterval(check, 30_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return useMemo(() => new Date(day), [day]);
}
