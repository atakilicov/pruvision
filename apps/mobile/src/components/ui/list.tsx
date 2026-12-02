// iOS grouped list (ui/build.py `group` and `row`).

import { Ionicons } from '@expo/vector-icons';
import { Children, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, useColors } from './theme';

export function Group({
  header,
  footer,
  children,
}: {
  header?: string;
  footer?: string;
  children: ReactNode;
}) {
  const c = useColors();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.group}>
      {header ? <Text style={[styles.header, { color: c.secondary }]}>{header.toUpperCase()}</Text> : null}
      <View style={[styles.box, { backgroundColor: c.surface }]}>
        {rows.map((row, i) => (
          <View key={row.key ?? i}>
            {row}
            {i < rows.length - 1 ? <View style={[styles.separator, { backgroundColor: c.separator }]} /> : null}
          </View>
        ))}
      </View>
      {footer ? <Text style={[styles.footer, { color: c.secondary }]}>{footer}</Text> : null}
    </View>
  );
}

export function Row({
  title,
  subtitle,
  right,
  lead,
  onPress,
  chevron,
  destructive,
  disabled,
  accessibilityLabel,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  lead?: ReactNode;
  onPress?: () => void;
  /** Defaults to true when the row is pressable. */
  chevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const showChevron = chevron ?? !!onPress;
  const body = (
    <View style={[styles.row, disabled && { opacity: 0.4 }]}>
      {lead ? <View style={styles.lead}>{lead}</View> : null}
      <View style={styles.text}>
        {typeof title === 'string' ? (
          <Text style={[styles.title, { color: destructive ? c.red : c.label }]} numberOfLines={2}>
            {title}
          </Text>
        ) : (
          title
        )}
        {subtitle ? (
          typeof subtitle === 'string' ? (
            <Text style={[styles.subtitle, { color: c.secondary }]} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : (
            subtitle
          )
        ) : null}
      </View>
      {right !== undefined ? (
        <View style={styles.right}>
          {typeof right === 'string' ? <Text style={{ color: c.secondary, fontSize: 16 }}>{right}</Text> : right}
        </View>
      ) : null}
      {showChevron ? <Ionicons name="chevron-forward" size={17} color={c.tertiary} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => pressed && { backgroundColor: c.fill }}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: 16, marginTop: 22 },
  header: { fontSize: 13, marginLeft: 16, marginBottom: 7 },
  footer: { fontSize: 13, marginHorizontal: 16, marginTop: 7, lineHeight: 18 },
  box: { borderRadius: radius.group, overflow: 'hidden' },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  lead: { marginRight: 0 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 17 },
  subtitle: { fontSize: 13 },
  right: { flexShrink: 0, alignItems: 'flex-end' },
});
