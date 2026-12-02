// A small stand-in for react-native-reanimated under Jest, which has no UI
// thread: animated components render as their plain counterparts and every
// animation lands on its end value at once. (The package's own mock loads the
// native entry point and fails here.)
const React = require('react');
const { Image, ScrollView, Text, View } = require('react-native');

const end = (to) => to;
// Layout animation builders (FadeInDown.delay(80).springify()…) are chains.
const builder = () => {
  const self = new Proxy(function () {}, { get: () => () => self, apply: () => self });
  return self;
};
const Easing = new Proxy({}, { get: () => (fn) => (typeof fn === 'function' ? fn : (t) => t) });

function createAnimatedComponent(Component) {
  return React.forwardRef(function Animated({ animatedProps, entering, exiting, layout, ...props }, ref) {
    return React.createElement(Component, { ...props, ...animatedProps, ref });
  });
}

function useSharedValue(initial) {
  const [value] = React.useState(() => {
    const sv = { value: initial, get: () => sv.value, set: (v) => (sv.value = typeof v === 'function' ? v(sv.value) : v) };
    return sv;
  });
  return value;
}

const Animated = {
  View: createAnimatedComponent(View),
  Text: createAnimatedComponent(Text),
  ScrollView: createAnimatedComponent(ScrollView),
  Image: createAnimatedComponent(Image),
  createAnimatedComponent,
};

module.exports = {
  __esModule: true,
  default: Animated,
  ...Animated,
  Easing,
  FadeIn: builder(),
  FadeInDown: builder(),
  FadeInRight: builder(),
  FadeInUp: builder(),
  FadeOut: builder(),
  useSharedValue,
  useAnimatedStyle: (fn) => fn(),
  useAnimatedProps: (fn) => fn(),
  useDerivedValue: (fn) => ({ value: fn(), get: fn }),
  withTiming: end,
  withSpring: end,
  withDelay: (_delay, animation) => animation,
  withRepeat: (animation) => animation,
  withSequence: (...animations) => animations[animations.length - 1],
};
