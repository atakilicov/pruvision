import { NativeModule, requireNativeModule } from 'expo';

import type {
  AdvertiserState,
  AdvertisingOptions,
  AdvertisingPayload,
  BleAdvertiserModuleEvents,
} from './BleAdvertiser.types';

declare class BleAdvertiserModule extends NativeModule<BleAdvertiserModuleEvents> {
  /** Creates the native advertiser (on iOS this asks for Bluetooth access) and resolves its state once known. */
  prepare(): Promise<AdvertiserState>;
  /** Replaces any running advertisement; resolves once the radio has started. */
  start(payload: AdvertisingPayload, options?: AdvertisingOptions): Promise<void>;
  stop(): Promise<void>;
}

export default requireNativeModule<BleAdvertiserModule>('BleAdvertiser');
