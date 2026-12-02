import {
  PRUVISION_SERVICE_UUID,
  bytesToHex,
  describeAdStructures,
  hexToBytes,
  parseAdStructures,
  readAdvertisement,
  tokenPrefix,
  tokenToUuid,
  uuidFromAir,
  uuidToToken,
} from './encoding';

// sdd/device-protocol.md §3.2, identifierSecret = 00 01 02 … 1f
const VECTORS = {
  1: '3e95d5675d6e8680ceb4dcb9df39ef6d',
  2: '97878c9aa06d05856e0cee3cf4d11d59',
  4: '78524d65dd012a8adeb1e14d5b1f821e',
};

/** The advertising data and scan response built by firmware/main/beacon.c. */
function firmwarePackets(token: string) {
  const reversed = (hex: string) => hexToBytes(hex).reverse();
  const adv = [
    17,
    0x06,
    ...reversed(PRUVISION_SERVICE_UUID.replaceAll('-', '')),
    11,
    0xff,
    0xff,
    0xff,
    ...hexToBytes(token).slice(0, 8),
  ];
  const rsp = [17, 0x06, ...reversed(token), 3, 0x09, 0x50, 0x56];
  return { adv, rsp };
}

/** The first test firmware (24 Oct 2026): token UUID in the advertisement, service data in the scan response. */
function firstFirmwarePackets(token: string) {
  const reversed = (hex: string) => hexToBytes(hex).reverse();
  const adv = [2, 0x01, 0x06, 17, 0x07, ...reversed(token), 3, 0x09, 0x50, 0x56];
  const rsp = [
    25,
    0x21,
    ...reversed(PRUVISION_SERVICE_UUID.replaceAll('-', '')),
    ...hexToBytes(token).slice(0, 8),
  ];
  return { adv, rsp };
}

describe('token ↔ UUID', () => {
  it('writes the token hex as 8-4-4-4-12', () => {
    expect(tokenToUuid(VECTORS[1])).toBe('3e95d567-5d6e-8680-ceb4-dcb9df39ef6d');
    expect(tokenToUuid(VECTORS[4].toUpperCase())).toBe('78524d65-dd01-2a8a-deb1-e14d5b1f821e');
  });

  it('reads it back, case-insensitively', () => {
    for (const token of Object.values(VECTORS)) {
      expect(uuidToToken(tokenToUuid(token).toUpperCase())).toBe(token);
    }
  });

  it('is not fooled by short or fixed UUIDs', () => {
    expect(uuidToToken('180f')).toBeNull();
    expect(uuidToToken(PRUVISION_SERVICE_UUID.toUpperCase())).toBeNull();
    expect(() => tokenToUuid('abcd')).toThrow(RangeError);
  });

  it('takes the 8-byte prefix the service data carries', () => {
    expect(tokenPrefix(VECTORS[2])).toBe('97878c9aa06d0585');
    expect(tokenPrefix(VECTORS[2], 16)).toBe(VECTORS[2]);
  });
});

describe('firmware packets', () => {
  it('fit a passive scan: fixed UUID and token prefix in the 31-byte advertisement', () => {
    const { adv, rsp } = firmwarePackets(VECTORS[2]);
    expect(adv).toHaveLength(30);
    expect(rsp).toHaveLength(22);
    const structures = parseAdStructures(adv);
    expect(uuidFromAir(structures[0].data)).toBe(PRUVISION_SERVICE_UUID);
    expect(structures[1].type).toBe(0xff);
    expect(bytesToHex(structures[1].data)).toBe(`ffff${tokenPrefix(VECTORS[2])}`);
    expect(describeAdStructures(rsp)).toBe(`uuid128-incomplete:${tokenToUuid(VECTORS[2])} name:PV`);
  });

  it('of the first firmware decode to the test-vector token in both carriers', () => {
    const { adv, rsp } = firstFirmwarePackets(VECTORS[2]);
    expect(adv).toHaveLength(25);
    expect(rsp).toHaveLength(26);

    const structures = parseAdStructures([...adv, ...rsp]);
    expect(structures.map((s) => s.type)).toEqual([0x01, 0x07, 0x09, 0x21]);
    expect(uuidFromAir(structures[1].data)).toBe(tokenToUuid(VECTORS[2]));
    expect(uuidFromAir(structures[3].data.slice(0, 16))).toBe(PRUVISION_SERVICE_UUID);
    expect(bytesToHex(structures[3].data.slice(16))).toBe(tokenPrefix(VECTORS[2]));
  });

  it('describe themselves for the log', () => {
    const { adv, rsp } = firstFirmwarePackets(VECTORS[1]);
    expect(describeAdStructures([...adv, ...rsp, 0, 0])).toBe(
      'flags:06 uuid128:3e95d567-5d6e-8680-ceb4-dcb9df39ef6d name:PV ' +
        `data128:${PRUVISION_SERVICE_UUID}=3e95d5675d6e8680`,
    );
  });
});

describe('readAdvertisement', () => {
  it('reads the token prefix a passive scan gets (iOS in the background)', () => {
    const read = readAdvertisement({
      serviceUUIDs: [PRUVISION_SERVICE_UUID.toUpperCase()],
      manufacturerData: { ffff: { bytes: hexToBytes(tokenPrefix(VECTORS[1])) } },
    });
    expect(read).toEqual({
      isPruvision: true,
      listsServiceUuid: true,
      sightings: [{ carrier: 'manufacturerData', token: tokenPrefix(VECTORS[1]) }],
    });
  });

  it('reads the whole token when the scan response arrived too', () => {
    const read = readAdvertisement({
      localName: 'PV',
      serviceUUIDs: [PRUVISION_SERVICE_UUID, tokenToUuid(VECTORS[1])],
      manufacturerData: { ffff: { bytes: hexToBytes(tokenPrefix(VECTORS[1])) } },
    });
    expect(read.sightings.map((s) => s.token)).toEqual([VECTORS[1], tokenPrefix(VECTORS[1])]);
  });

  it('ignores the 0xFFFF test ID without the fixed UUID or the name', () => {
    const read = readAdvertisement({ manufacturerData: { ffff: { bytes: hexToBytes(tokenPrefix(VECTORS[1])) } } });
    expect(read.sightings).toEqual([]);
  });

  const firmwareAsReported = {
    localName: 'PV',
    serviceUUIDs: [tokenToUuid(VECTORS[4]).toUpperCase()],
    serviceData: { [PRUVISION_SERVICE_UUID]: { bytes: hexToBytes(tokenPrefix(VECTORS[4])) } },
  };

  it('finds both carriers of the firmware advertisement', () => {
    expect(readAdvertisement(firmwareAsReported)).toEqual({
      isPruvision: true,
      listsServiceUuid: false,
      sightings: [
        { carrier: 'uuid', token: VECTORS[4] },
        { carrier: 'serviceData', token: tokenPrefix(VECTORS[4]) },
      ],
    });
  });

  it('reads a rotating UUID next to the fixed one (iPhone layout)', () => {
    const read = readAdvertisement({ serviceUUIDs: [PRUVISION_SERVICE_UUID, tokenToUuid(VECTORS[1])] });
    expect(read.listsServiceUuid).toBe(true);
    expect(read.sightings).toEqual([{ carrier: 'uuid', token: VECTORS[1] }]);
  });

  it('ignores other devices’ 128-bit UUIDs', () => {
    const read = readAdvertisement({ localName: 'Headphones', serviceUUIDs: [tokenToUuid(VECTORS[1])] });
    expect(read).toEqual({ isPruvision: false, listsServiceUuid: false, sightings: [] });
  });

  it('ignores service data of the wrong length', () => {
    const read = readAdvertisement({ serviceData: { [PRUVISION_SERVICE_UUID]: { bytes: [1, 2, 3] } } });
    expect(read.isPruvision).toBe(true);
    expect(read.sightings).toEqual([]);
  });
});
