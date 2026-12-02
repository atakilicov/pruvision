import { requireOptionalNativeModule } from 'expo';

type BackgroundTime = {
  begin(name: string): Promise<number>;
  end(id: number): Promise<void>;
};

const native = requireOptionalNativeModule<BackgroundTime>('BackgroundTime');

/**
 * Runs `work` with extra background time on iOS (about 30 s instead of 10 s
 * after a Bluetooth wake-up). Elsewhere it just runs it.
 */
export async function withBackgroundTime<T>(name: string, work: () => Promise<T>): Promise<T> {
  const id = native ? await native.begin(name).catch(() => -1) : -1;
  try {
    return await work();
  } finally {
    if (native && id >= 0) void native.end(id).catch(() => undefined);
  }
}
