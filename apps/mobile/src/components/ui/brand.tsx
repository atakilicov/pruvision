// The PRUVISION mark and wordmark, drawn in one colour (brand/README.md). The paths
// come from brand/tools/build_brand.py, like the app icons and the splash.

import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import {
  LOCKUP_WIDTH,
  LOCKUP_WORDMARK,
  MARK,
  MARK_FLOOR,
  MARK_FLOOR_OPACITY,
  WORDMARK,
  WORDMARK_WIDTH,
} from './brand-paths';

interface BrandProps {
  color: string;
  /** Text next to the logo already says PRUVISION: keep the logo away from screen readers. */
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
}

function a11y(decorative?: boolean) {
  return decorative
    ? ({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const)
    : ({ accessible: true, accessibilityRole: 'image', accessibilityLabel: 'PRUVISION' } as const);
}

export function BrandMark({ size, color, decorative, style }: BrandProps & { size: number }) {
  return (
    <View style={style} {...a11y(decorative)}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d={MARK} fill={color} />
        <Path d={MARK_FLOOR} fill={color} opacity={MARK_FLOOR_OPACITY} />
      </Svg>
    </View>
  );
}

/** The mark and the wordmark side by side; `height` is the mark's. */
export function BrandLockup({ height, color, decorative, style }: BrandProps & { height: number }) {
  return (
    <View style={style} {...a11y(decorative)}>
      <Svg width={(height * LOCKUP_WIDTH) / 100} height={height} viewBox={`0 0 ${LOCKUP_WIDTH} 100`}>
        <Path d={MARK} fill={color} />
        <Path d={MARK_FLOOR} fill={color} opacity={MARK_FLOOR_OPACITY} />
        <Path d={LOCKUP_WORDMARK} fill={color} fillRule="evenodd" />
      </Svg>
    </View>
  );
}

/** "PRUVISION" in the brand letters; `height` is the cap height. */
export function Wordmark({ height, color, decorative, style }: BrandProps & { height: number }) {
  return (
    <View style={style} {...a11y(decorative)}>
      <Svg width={(height * WORDMARK_WIDTH) / 100} height={height} viewBox={`0 0 ${WORDMARK_WIDTH} 100`}>
        <Path d={WORDMARK} fill={color} fillRule="evenodd" />
      </Svg>
    </View>
  );
}
