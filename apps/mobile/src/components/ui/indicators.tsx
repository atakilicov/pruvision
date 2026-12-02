import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useColors, type Tone } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Badge({ label, tone = 'gray' }: { label: string; tone?: Tone }) {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: `${c[tone]}26` }]}>
      <Text style={[styles.badgeText, { color: tone === 'green' ? c.greenText : c[tone] }]}>{label}</Text>
    </View>
  );
}

/** A white symbol on a coloured rounded square, as in iOS Settings. */
export function TileIcon({ name, tone }: { name: IconName; tone: Tone }) {
  const c = useColors();
  return (
    <View style={[styles.tile, { backgroundColor: c[tone] }]}>
      <Ionicons name={name} size={17} color="#fff" />
    </View>
  );
}

export function LivePill({ label = 'Live', small }: { label?: string; small?: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.live, { backgroundColor: `${c.green}26` }, small && { paddingVertical: 2 }]}>
      <View style={[styles.liveDot, { backgroundColor: c.green, shadowColor: c.green }]} />
      <Text style={[styles.liveText, { color: c.greenText }, small && { fontSize: 11 }]}>{label}</Text>
    </View>
  );
}

export type WindowState = 'ok' | 'live' | 'next' | 'miss' | 'sending';

/** Verification windows as a row of segments (ui/build.py `windows`). */
export function WindowDots({ states, compact }: { states: WindowState[]; compact?: boolean }) {
  const c = useColors();
  const color: Record<WindowState, string> = {
    ok: c.green,
    live: c.blue,
    sending: c.orange,
    next: c.fill,
    miss: c.fill,
  };
  return (
    <View style={[styles.dots, compact && { gap: 3 }]} accessibilityLabel={describeWindows(states)}>
      {states.map((s, i) => (
        <View
          key={i}
          style={[
            compact ? styles.dotCompact : styles.dot,
            { backgroundColor: color[s] },
            s === 'miss' && { borderWidth: 1, borderColor: c.tertiary, backgroundColor: 'transparent' },
          ]}
        />
      ))}
    </View>
  );
}

function describeWindows(states: WindowState[]) {
  const ok = states.filter((s) => s === 'ok').length;
  return `${ok} of ${states.length} windows recorded`;
}

/** Attendance ratio ring (S05). */
export function Ring({ ratio, warn, size = 76 }: { ratio: number | null; warn?: boolean; size?: number }) {
  const c = useColors();
  const stroke = 7;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const value = ratio ?? 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.fill} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={warn ? c.orange : c.green}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${length * value} ${length}`}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <Text style={{ color: c.label, fontWeight: '600', fontSize: 17 }}>
        {ratio === null ? '—' : `${Math.round(value * 100)}%`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  tile: { width: 29, height: 29, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, shadowOpacity: 0.5, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
  liveText: { fontSize: 12, fontWeight: '600' },
  dots: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  dot: { flex: 1, height: 6, borderRadius: 3 },
  dotCompact: { width: 9, height: 9, borderRadius: 5 },
});
