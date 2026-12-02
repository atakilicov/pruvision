import { Ionicons } from '@expo/vector-icons';
import type { UseQueryResult } from '@tanstack/react-query';
import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { use, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { describeError } from '@/lib/api/problem';
import { initials } from '@/lib/format';

import { Button } from './controls';
import type { IconName } from './indicators';
import { radius, useColors } from './theme';

/**
 * Scrolling screen under the native header. A tab's first screen passes its
 * `title`, drawn large under the bar (the bar itself shows the lockup). Inside
 * the tabs the content ends above the floating tab bar.
 */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  title,
  subtitle,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  title?: string;
  subtitle?: string;
}) {
  const c = useColors();
  const tabBar = use(BottomTabBarHeightContext) ?? 0;
  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, tabBar > 0 && { paddingBottom: tabBar + 24 }]}
      scrollIndicatorInsets={tabBar > 0 ? { bottom: tabBar } : undefined}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
    >
      {title ? (
        <Text style={[styles.largeTitle, { color: c.label }]} accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      {subtitle ? <Text style={[styles.subtitle, { color: c.secondary }]}>{subtitle}</Text> : null}
      {children}
    </ScrollView>
  );
}

/** Title block for detail screens (ui/build.py `det-h`). */
export function DetailHeader({ overline, title, meta }: { overline?: string; title: string; meta?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.detail}>
      {overline ? <Text style={[styles.overline, { color: c.secondary }]}>{overline}</Text> : null}
      <Text style={[styles.detailTitle, { color: c.label }]} accessibilityRole="header">
        {title}
      </Text>
      {meta ? <View style={styles.meta}>{meta}</View> : null}
    </View>
  );
}

export function Card({ children, onPress, label }: { children: ReactNode; onPress?: () => void; label?: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.85 : 1 }]}
    >
      {children}
    </Pressable>
  );
}

export function Hint({ icon, text, tone }: { icon: IconName; text: string; tone?: 'orange' | 'red' }) {
  const c = useColors();
  const color = tone ? c[tone] : c.secondary;
  return (
    <View style={styles.hint}>
      <Ionicons name={icon} size={14} color={color} />
      <Text style={[styles.hintText, { color }]}>{text}</Text>
    </View>
  );
}

export function Note({ icon = 'information-circle-outline', text }: { icon?: IconName; text: string }) {
  const c = useColors();
  return (
    <View style={[styles.note, { backgroundColor: c.surface }]}>
      <Ionicons name={icon} size={16} color={c.blue} />
      <Text style={[styles.noteText, { color: c.secondary }]}>{text}</Text>
    </View>
  );
}

export function EmptyState({ icon, title, message }: { icon: IconName; title: string; message?: string }) {
  const c = useColors();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={c.tertiary} />
      <Text style={[styles.emptyTitle, { color: c.label }]}>{title}</Text>
      {message ? <Text style={[styles.emptyText, { color: c.secondary }]}>{message}</Text> : null}
    </View>
  );
}

/** Loading and error states of a query; renders `children` with the data. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const c = useColors();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <View style={styles.empty}>
        <Ionicons name="cloud-offline-outline" size={40} color={c.tertiary} />
        <Text style={[styles.emptyText, { color: c.secondary }]}>{describeError(query.error)}</Text>
        <Button title="Try again" kind="plain" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return <ActivityIndicator style={{ marginTop: 48 }} />;
}

export function Avatar({ name, tone = 'blue', onPress }: { name: string; tone?: 'blue' | 'indigo'; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Account" hitSlop={8}>
      <View style={[styles.avatar, { backgroundColor: c[tone] }]}>
        <Text style={styles.avatarText}>{initials(name)}</Text>
      </View>
    </Pressable>
  );
}

export function Gap({ size = 16 }: { size?: number }) {
  return <View style={{ height: size }} />;
}

export const layout = StyleSheet.create({
  inset: { marginHorizontal: 16 },
  buttons: { marginHorizontal: 16, marginTop: 22, gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
});

const styles = StyleSheet.create({
  content: { paddingBottom: 48 },
  largeTitle: { fontSize: 34, fontWeight: '700', letterSpacing: -0.4, marginHorizontal: 20, marginTop: 4 },
  subtitle: { fontSize: 15, marginHorizontal: 20, marginTop: 2 },
  detail: { marginHorizontal: 20, marginTop: 4, gap: 4 },
  overline: { fontSize: 13 },
  detailTitle: { fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  card: { marginHorizontal: 16, marginTop: 16, borderRadius: radius.card, padding: 16, gap: 6 },
  hint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, marginHorizontal: 24 },
  hintText: { fontSize: 13, textAlign: 'center', flexShrink: 1 },
  note: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 18, padding: 12, borderRadius: radius.group },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18 },
  empty: { alignItems: 'center', paddingTop: 56, paddingHorizontal: 32, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  emptyText: { fontSize: 15, textAlign: 'center', lineHeight: 20 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});
