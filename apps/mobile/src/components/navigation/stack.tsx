import type { NativeStackNavigationOptions } from 'expo-router';

import { BrandLockup } from '@/components/ui/brand';
import { useColors } from '@/components/ui/theme';

/**
 * Stack inside a tab, on the grouped background: the PRUVISION lockup in the
 * middle of the bar; the screen's title is the large title under it (`Screen`).
 */
export function useTabStackOptions(): NativeStackNavigationOptions {
  const c = useColors();
  return {
    headerTitleAlign: 'center',
    headerTitle: () => <BrandLockup height={22} color={c.label} />,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: c.background },
    headerTitleStyle: { color: c.label },
    headerTintColor: c.blue,
    headerBackButtonDisplayMode: 'minimal',
    contentStyle: { backgroundColor: c.background },
  };
}

/** A pushed detail screen: small inline title, back button with the previous title. */
export const detailOptions: NativeStackNavigationOptions = {
  headerTitle: undefined,
  headerBackButtonDisplayMode: 'default',
};
