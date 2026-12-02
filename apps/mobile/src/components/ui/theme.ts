import { Platform, useColorScheme } from 'react-native';

// iOS system colours (ui/style.css follows the same palette), light and dark.
const light = {
  background: '#F2F2F7',
  surface: '#FFFFFF',
  elevated: '#FFFFFF',
  label: '#000000',
  secondary: '#3C3C4399',
  tertiary: '#3C3C434D',
  separator: '#C6C6C8',
  fill: '#7878801F',
  blue: '#007AFF',
  green: '#34C759',
  orange: '#FF9500',
  red: '#FF3B30',
  indigo: '#5856D6',
  gray: '#8E8E93',
  greenText: '#1E8E3E',
  night: '#0B1020',
};

const dark: typeof light = {
  background: '#000000',
  surface: '#1C1C1E',
  elevated: '#2C2C2E',
  label: '#FFFFFF',
  secondary: '#EBEBF599',
  tertiary: '#EBEBF54D',
  separator: '#38383A',
  fill: '#7878805C',
  blue: '#0A84FF',
  green: '#30D158',
  orange: '#FF9F0A',
  red: '#FF453A',
  indigo: '#5E5CE6',
  gray: '#8E8E93',
  greenText: '#30D158',
  night: '#0B1020',
};

export type Colors = typeof light;
export type Tone = 'blue' | 'green' | 'orange' | 'red' | 'indigo' | 'gray';

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}

export const fonts = {
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};

export const radius = { group: 10, card: 18 };
