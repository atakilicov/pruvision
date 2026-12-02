/** Service data under a 128-bit UUID; `data` is hex. */
export type ServiceData = {
  uuid: string;
  data: string;
};

/**
 * What to advertise. iOS can advertise only service UUIDs and a local name;
 * it decides itself what goes into the scan response and moves UUIDs that do
 * not fit into its "overflow area". Android advertises exactly these fields in
 * a legacy (31-byte) non-connectable advertisement.
 */
export type AdvertisingPayload = {
  serviceUuids?: string[];
  /** iOS only. Android would have to rename the Bluetooth adapter. */
  localName?: string;
  /** Android only: iOS rejects it with `ERR_SERVICE_DATA_UNSUPPORTED`. */
  serviceData?: ServiceData[];
  /** Android only, like service data. `data` is hex without the company ID. */
  manufacturerData?: { companyId: number; data: string };
  /** Android only: the scan response. */
  scanResponse?: {
    serviceUuids?: string[];
    serviceData?: ServiceData[];
  };
};

/** Android only; iOS chooses its own interval and power. */
export type AdvertisingOptions = {
  mode?: 'lowPower' | 'balanced' | 'lowLatency';
  txPower?: 'ultraLow' | 'low' | 'medium' | 'high';
};

export type AdvertiserState =
  | 'unknown'
  | 'resetting'
  | 'unsupported'
  | 'unauthorized'
  | 'poweredOff'
  | 'poweredOn';

export type BleAdvertiserModuleEvents = {
  onStateChange: (event: { state: AdvertiserState }) => void;
};
