import { Ionicons } from '@expo/vector-icons';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/js-tabs';
import { use, useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, type ColorValue } from 'react-native';

import { useColors, type IconName } from '@/components/ui';

/** Icons that also come as `<name>-outline`. */
type Outlined = { [K in IconName]: `${K}-outline` extends IconName ? K : never }[IconName];

/** Tab icon: `name` filled while the tab is selected, its outline otherwise. */
export function tabIcon(name: Outlined) {
  const idle = `${name}-outline` as IconName;
  function TabIcon({ focused, color, size }: { focused: boolean; color: ColorValue; size: number }) {
    return <Ionicons name={focused ? name : idle} color={color as string} size={size} />;
  }
  return TabIcon;
}

const HEIGHT = 64;
const PAD = 6;

/**
 * The tab bar as a floating island (iOS 26 style): a capsule above the bottom
 * edge, the selected tab under a sliding highlight. Screens scroll beneath it
 * and pad their content by the height it reports (`Screen`).
 */
export function IslandTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const c = useColors();
  const reportHeight = use(BottomTabBarHeightCallbackContext);
  const bottom = insets.bottom + 14;
  const [width, setWidth] = useState(0);
  const [slide] = useState(() => new Animated.Value(state.index));
  const itemWidth = width > 0 ? (width - 2 * PAD) / state.routes.length : 0;

  useEffect(() => {
    reportHeight?.(HEIGHT + bottom);
  }, [reportHeight, bottom]);

  useEffect(() => {
    Animated.spring(slide, { toValue: state.index, useNativeDriver: true, bounciness: 0, speed: 16 }).start();
  }, [slide, state.index]);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <View
        style={[styles.island, { backgroundColor: c.elevated, borderColor: c.separator }]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityRole="tablist"
      >
        {itemWidth > 0 ? (
          <Animated.View
            style={[
              styles.highlight,
              {
                width: itemWidth,
                backgroundColor: `${c.blue}1F`,
                transform: [{ translateX: Animated.multiply(slide, itemWidth) }],
              },
            ]}
          />
        ) : null}
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = index === state.index;
          const color = focused ? c.blue : c.gray;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
          const badge = options.tabBarBadge;
          return (
            <Pressable
              key={route.key}
              style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={badge != null ? `${label}, ${badge} new` : label}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            >
              <View>
                {options.tabBarIcon?.({ focused, color, size: 24 })}
                {badge != null ? (
                  <View style={[styles.badge, { backgroundColor: c.red, borderColor: c.elevated }]}>
                    <Text style={styles.badgeText}>{badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.label, { color }]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  island: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    marginHorizontal: 20,
    height: HEIGHT,
    padding: PAD,
    borderRadius: HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
      default: { elevation: 10 },
    }),
  },
  highlight: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: (HEIGHT - 2 * PAD) / 2 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 10, fontWeight: '600' },
  badge: {
    position: 'absolute',
    top: -4,
    left: 14,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
});
