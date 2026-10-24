import layout from '../../../../public/models/physical-master.json';
import type { DeviceLayout, DevicePoster } from './scene';

// physical-master.json from `make web-model`: model URL, display placement, poster.
// JSON imports type arrays as number[]; the generator writes the tuples.

export const DEVICE_LAYOUT = layout as unknown as DeviceLayout;

export const DEVICE_POSTER = layout.poster as unknown as DevicePoster;
