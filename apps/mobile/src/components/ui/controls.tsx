import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { IconName } from './indicators';
import { useColors } from './theme';

type Kind = 'primary' | 'tinted' | 'plain' | 'destructive' | 'tintedRed' | 'glass';

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  busy,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: Kind;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  style?: object;
}) {
  const c = useColors();
  const look: Record<Kind, { bg: string; fg: string }> = {
    primary: { bg: c.blue, fg: '#fff' },
    tinted: { bg: `${c.blue}1F`, fg: c.blue },
    plain: { bg: 'transparent', fg: c.blue },
    destructive: { bg: c.red, fg: '#fff' },
    tintedRed: { bg: `${c.red}1F`, fg: c.red },
    glass: { bg: 'rgba(255,255,255,0.14)', fg: '#fff' },
  };
  const { bg, fg } = look[kind];
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: off ? 0.45 : pressed ? 0.7 : 1 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[styles.title, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  suffix?: string;
}) {
  const c = useColors();
  const step = (d: number) => onChange(Math.min(max, Math.max(min, value + d)));
  return (
    <View style={styles.stepper}>
      <Text style={[styles.stepValue, { color: c.label }]}>
        {value}
        {suffix ? ` ${suffix}` : ''}
      </Text>
      <View style={[styles.stepBox, { backgroundColor: c.fill }]}>
        <Pressable
          onPress={() => step(-1)}
          disabled={value <= min}
          accessibilityLabel="Decrease"
          style={[styles.stepButton, value <= min && { opacity: 0.3 }]}
        >
          <Ionicons name="remove" size={18} color={c.label} />
        </Pressable>
        <View style={[styles.stepDivider, { backgroundColor: c.separator }]} />
        <Pressable
          onPress={() => step(1)}
          disabled={value >= max}
          accessibilityLabel="Increase"
          style={[styles.stepButton, value >= max && { opacity: 0.3 }]}
        >
          <Ionicons name="add" size={18} color={c.label} />
        </Pressable>
      </View>
    </View>
  );
}

export function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.segments, { backgroundColor: c.fill }]} accessibilityRole="tablist">
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Pressable
            key={item.value}
            onPress={() => onChange(item.value)}
            disabled={item.disabled}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: item.disabled }}
            style={[styles.segment, on && { backgroundColor: c.elevated }, item.disabled && { opacity: 0.4 }]}
          >
            <Text style={[styles.segmentText, { color: c.label }, on && { fontWeight: '600' }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  content: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 17, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepValue: { fontSize: 17, minWidth: 24, textAlign: 'right' },
  stepBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 8 },
  stepButton: { paddingHorizontal: 12, paddingVertical: 6 },
  stepDivider: { width: StyleSheet.hairlineWidth, height: 18 },
  segments: { flexDirection: 'row', borderRadius: 9, padding: 2 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 7 },
  segmentText: { fontSize: 13 },
});
