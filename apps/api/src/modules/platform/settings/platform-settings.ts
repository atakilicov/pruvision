/** Platform-wide settings (UC-19 step 4), stored one row per key. */
export interface PlatformSettings {
  /** Shown to institutions as the support contact. */
  supportEmail: string | null;
  /** Shown on the sign-in screens, e.g. before maintenance. */
  maintenanceNotice: string | null;
  /** Older mobile apps are asked to update. */
  minMobileAppVersion: string | null;
  /** How long firmware download links handed to devices stay valid. */
  firmwareLinkMinutes: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  supportEmail: null,
  maintenanceNotice: null,
  minMobileAppVersion: null,
  firmwareLinkMinutes: 60,
};
