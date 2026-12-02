// Animated building blocks (react-native-reanimated). Shared values are set with
// .set() and read with .get() so the React Compiler can follow them.

import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const EASE = Easing.out(Easing.cubic);
// Critically damped (no overshoot), quick: a press is not a throw.
const PRESS = { dampingRatio: 1, duration: 250 };

/** A ring that fills to `progress` (0–1) when it appears or the value changes. */
export function ProgressRing({
  size,
  stroke = 8,
  progress,
  color,
  track,
  delay = 0,
  children,
}: {
  size: number;
  stroke?: number;
  progress: number;
  color: string;
  track: string;
  delay?: number;
  children?: ReactNode;
}) {
  const fill = useSharedValue(0);
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  useEffect(() => {
    fill.set(withDelay(delay, withTiming(Math.max(0, Math.min(1, progress)), { duration: 1000, easing: EASE })));
  }, [fill, progress, delay]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - fill.get()) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${length} ${length}`}
          animatedProps={animatedProps}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** A card that gives a little under the finger: on press-down, critically damped. */
export function PressableScale({
  children,
  onPress,
  style,
  containerStyle,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Layout of the touch target itself, e.g. flex in a row. */
  containerStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(0.98, PRESS))}
      onPressOut={() => scale.set(withSpring(1, PRESS))}
      disabled={!onPress}
      style={containerStyle}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}
