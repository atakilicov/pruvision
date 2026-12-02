// A week as in Calendar (S02): the selected day's number in a filled circle,
// today's in blue, a dot under days that have classes.

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/components/ui';
import { longDay, sameDay, weekday } from '@/lib/format';

export function DayStrip({
  days,
  selected,
  onSelect,
  counts,
}: {
  days: Date[];
  selected: number;
  onSelect: (index: number) => void;
  /** Classes on each day. */
  counts: number[];
}) {
  const c = useColors();
  return (
    <View style={styles.strip} accessibilityRole="tablist">
      {days.map((d, i) => {
        const on = i === selected;
        const today = sameDay(d, new Date());
        return (
          <Pressable
            key={d.toISOString()}
            style={styles.cell}
            onPress={() => onSelect(i)}
            hitSlop={4}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${longDay(d)}, ${counts[i] ?? 0} ${counts[i] === 1 ? 'class' : 'classes'}`}
          >
            <Text style={[styles.name, { color: c.secondary }]}>{weekday(d, 'short').slice(0, 1)}</Text>
            <View style={[styles.circle, on && { backgroundColor: today ? c.blue : c.label }]}>
              <Text
                style={[
                  styles.num,
                  { color: on ? c.background : today ? c.blue : c.label },
                  (on || today) && { fontWeight: '600' },
                ]}
              >
                {d.getDate()}
              </Text>
            </View>
            <View style={[styles.dot, { backgroundColor: (counts[i] ?? 0) > 0 ? c.gray : 'transparent' }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', marginHorizontal: 12, marginTop: 12 },
  cell: { flex: 1, alignItems: 'center', gap: 4 },
  name: { fontSize: 11, fontWeight: '600' },
  circle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  num: { fontSize: 19, fontVariant: ['tabular-nums'] },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
