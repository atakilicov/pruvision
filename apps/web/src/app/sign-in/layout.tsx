import { BOOT_SCREEN } from '@/features/devices/display/faces';
import { StageProvider } from '@/features/devices/stage/stage';

/** Sign-in and the institution chooser show the device starting up beside their window. */
export default function SignInLayout({ children }: LayoutProps<'/sign-in'>) {
  return (
    <StageProvider screen={BOOT_SCREEN} link={{ href: '/sign-in', label: 'PRUVISION' }}>
      {children}
    </StageProvider>
  );
}
