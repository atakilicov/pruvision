import { expect, test } from '@playwright/test';
import { enrolledDevice, signInAsAdmin } from './support';

/**
 * A Physical Master on the USB port, simulated behind navigator.serial: it answers
 * the setup protocol (device-protocol.md §1.1) between log lines, restarts when it
 * gets new settings, joins the network and then shows a pairing code.
 */
function fakeDevice({ serial, code }: { serial: string; code: string }) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  let pending = '';
  type Wifi = { ssid: string; connected: boolean; ip: string | null; problem: string | null };
  let device = {
    serial,
    firmware: '0.1.0',
    hwRevision: 'S3-ZERO-A',
    wifi: { ssid: 'WalterWhite_2.4GHz', connected: false, ip: null, problem: 'NO_AP_FOUND' } as Wifi,
    server: { apiUrl: 'http://192.168.0.176:3000', mqttHost: null as string | null },
    deviceId: null,
    pairingCode: null as string | null,
    state: null,
    brokerConnected: false,
    timeReliable: false,
    windowOpen: false,
  };
  // A message can start in the middle of a log line.
  const reply = (message: object) =>
    controller.enqueue(encoder.encode(`I (812) net: Connecting @pv ${JSON.stringify(message)}\n`));
  const handle = (request: { id: number; cmd: string; [key: string]: unknown }) => {
    if (request.cmd === 'info') reply({ type: 'info', id: request.id, ...device });
    if (request.cmd === 'scan') {
      const networks = [
        { ssid: 'Ata S25', rssi: -51, secure: true },
        { ssid: 'Library', rssi: -79, secure: false },
      ];
      setTimeout(() => reply({ type: 'scan', id: request.id, networks }), 200);
    }
    if (request.cmd === 'set') {
      (window as unknown as { saved: object }).saved = request;
      reply({ type: 'saved', id: request.id });
      const ssid = request.ssid as string;
      device = {
        ...device,
        wifi: { ssid, connected: false, ip: null, problem: null },
        server: { apiUrl: request.apiUrl as string, mqttHost: request.mqttHost as string },
      };
      setTimeout(() => {
        device = {
          ...device,
          wifi: { ssid, connected: true, ip: '10.2.118.50', problem: null },
          pairingCode: code,
        };
      }, 1500);
    }
  };
  const port = {
    readable: null as ReadableStream<Uint8Array> | null,
    writable: null as WritableStream<Uint8Array> | null,
    getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
    setSignals: async () => {},
    async open() {
      this.readable = new ReadableStream({
        start(c) {
          controller = c;
          c.enqueue(encoder.encode('ESP-ROM:esp32s3-20210327\nI (24) boot: ESP-IDF v6.1\n'));
        },
      });
      this.writable = new WritableStream({
        write(chunk) {
          pending += decoder.decode(chunk);
          let end;
          while ((end = pending.indexOf('\n')) >= 0) {
            handle(JSON.parse(pending.slice(0, end)));
            pending = pending.slice(end + 1);
          }
        },
      });
    },
    async close() {},
  };
  Object.defineProperty(Navigator.prototype, 'serial', {
    get: () => ({ requestPort: async () => port, getPorts: async () => [port] }),
  });
}

test('sets up Wi-Fi over USB and registers the device (UC-14)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const device = await enrolledDevice(request, 'Q7RT-3MKD');
  await page.addInitScript(fakeDevice, { serial: device.serialNumber, code: 'Q7RT3MKD' });

  await signInAsAdmin(page);
  await page.getByRole('link', { name: 'Physical Masters' }).click();
  await page.getByRole('link', { name: 'Set up over USB' }).click();
  await expect(page.getByRole('heading', { name: 'Connect the device' })).toBeVisible();
  await page.getByRole('button', { name: 'Connect' }).click();

  // What the device reports: its old network is gone, and it points at the old server.
  await expect(page.getByRole('heading', { name: device.serialNumber })).toBeVisible();
  await expect(page.getByText('Cannot find “WalterWhite_2.4GHz”', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Display: no Wi-Fi, retrying WalterWhite_2.4GHz.')).toBeVisible();
  await expect(page.getByText('The device still uses http://192.168.0.176:3000.')).toBeVisible();
  const network = page.getByRole('combobox', { name: 'Network' });
  await expect(network.getByRole('option', { name: 'Ata S25 · strong' })).toBeAttached();
  await page.screenshot({ path: 'e2e/screenshots/w07-usb-connected.png', fullPage: true });

  // A new secured network needs its password.
  await network.selectOption('Ata S25');
  await page.getByRole('button', { name: 'Save and restart' }).click();
  await expect(page.getByText('Enter the password of this network.')).toBeVisible();
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Save and restart' }).click();
  await expect(page.getByText('A Wi-Fi password has 8 to 63 characters.')).toBeVisible();
  await page.getByLabel('Password').fill('hotspot-secret');
  await page.getByRole('button', { name: 'Save and restart' }).click();

  await expect(page.getByText('The device restarts and joins “Ata S25”.', { exact: false })).toBeVisible();
  const saved = (await page.evaluate(() => (window as unknown as { saved: Record<string, string> }).saved))!;
  expect(saved).toMatchObject({ cmd: 'set', ssid: 'Ata S25', password: 'hotspot-secret' });
  // This server as the device sees it on the network (never localhost).
  expect(saved.apiUrl).toMatch(/^http:\/\/(?!localhost)[\w.-]+:\d+$/);
  expect(saved.mqttHost).not.toBe('localhost');

  // Back on the network, it waits for registration with a code; the wizard starts at the room.
  await expect(page.getByText('Ata S25 · 10.2.118.50')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Pairing code Q7RT-3MKD', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/w07-usb-joined.png', fullPage: true });
  await page.getByRole('link', { name: 'Register this device' }).click();
  await expect(page.getByRole('heading', { name: 'Choose the room' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Room' }).selectOption({ label: device.room.name });
  await page.getByRole('button', { name: 'Register device' }).click();
  await expect(page).toHaveURL(/\/devices\/[0-9a-f-]+\/setup$/);
});
