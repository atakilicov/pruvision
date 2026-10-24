import { expect, test } from '@playwright/test';
import {
  adminApi,
  API,
  enrolledDevice,
  openAlert,
  registeredDevice,
  reportStatus,
  signInAsAdmin,
} from './support';

test.describe('Physical Masters (W07, W08)', () => {
  test('sets up a new device with the onboarding wizard (UC-14, SCN-07)', async ({ page, request }) => {
    const device = await enrolledDevice(request);
    // A second device takes a room while the wizard is open (ROOM_HAS_DEVICE).
    const rival = await enrolledDevice(request, 'AB12-CD34');

    await signInAsAdmin(page);
    await page.getByRole('link', { name: 'Physical Masters' }).click();
    await page.getByRole('link', { name: 'Register device' }).click();
    await expect(page).toHaveURL(/\/devices\/new$/);

    // Step 1: power and network.
    await expect(page.getByRole('heading', { name: 'Power on the device' })).toBeVisible();
    await expect(page.getByLabel('Display: pairing code K7Q2-M9XD')).toBeVisible();
    await page.getByText('The display shows something else').click();
    await expect(page.getByText('Stays on “Connecting to Wi-Fi…”')).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w07-setup-power.png', fullPage: true });
    await page.getByRole('button', { name: 'The display shows a code' }).click();

    // Step 2: what the display shows; the format is checked before the server is asked.
    await expect(page.getByRole('heading', { name: 'Enter what the display shows' })).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Enter the serial number shown under the code.')).toBeVisible();
    await page.getByLabel('Serial number').fill(device.serialNumber.toLowerCase());
    await page.getByRole('textbox', { name: 'Pairing code' }).fill('K7Q2-M9XI');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('The code never contains I, L, O or U. Check for 1 and 0.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Pairing code' }).fill('AAAA-2222');
    await page.getByRole('textbox', { name: 'Pairing code' }).press('Enter');

    // Step 3: the room; a wrong code sends the admin back to step 2 with every value kept.
    await expect(page.getByRole('heading', { name: 'Choose the room' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Room' }).selectOption({ label: device.room.name });
    await page.getByRole('button', { name: 'Register device' }).click();
    await expect(page.getByText(/do not match a device waiting for registration/)).toBeVisible();
    await expect(page.getByLabel('Serial number')).toHaveValue(device.serialNumber.toLowerCase());
    await page.screenshot({ path: 'e2e/screenshots/w07-setup-code.png', fullPage: true });

    // The rival device takes the chosen room meanwhile.
    await page.getByRole('textbox', { name: 'Pairing code' }).fill('k7q2m9xd');
    await page.getByRole('button', { name: 'Continue' }).click();
    const taken = await request.post(`${API}/devices/claims`, {
      headers: await adminApi(request),
      data: { serialNumber: rival.serialNumber, pairingCode: rival.pairingCode, roomId: device.room.id },
    });
    expect(taken.status()).toBe(201);
    await page.getByRole('button', { name: 'Register device' }).click();
    await expect(page.getByText(/This room got a Physical Master meanwhile/)).toBeVisible();
    await page.getByRole('combobox', { name: 'Room' }).selectOption({ label: rival.room.name });
    await page.getByRole('button', { name: 'Register device' }).click();

    // Step 4: waiting for the device's first contact.
    await expect(page).toHaveURL(/\/devices\/[0-9a-f-]+\/setup$/);
    const deviceId = page.url().split('/').at(-2)!;
    await expect(page.getByRole('heading', { name: 'Waiting for the device' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'First start' })).toContainText('In progress');
    await page.screenshot({ path: 'e2e/screenshots/w07-setup-wait.png', fullPage: true });

    // The device connects, loads its schedule and reports Ready; the page notices by itself.
    reportStatus(deviceId, { state: 'READY', configVersion: 1 });
    await expect(page.getByRole('heading', { name: 'The device is ready' })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(`${device.serialNumber} is ready in room ${rival.room.name}.`)).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w07-setup-ready.png', fullPage: true });
    // The admin can flash the display to check it is the right device.
    await page.getByRole('button', { name: 'Flash the display' }).click();
    await expect(page.getByText('Sent. Look for the flashing display.')).toBeVisible();

    await page.getByRole('link', { name: 'Open device' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${device.serialNumber} · Room ${rival.room.name}`,
    );

    await page.goto('/devices');
    const row = page.getByRole('row', { name: new RegExp(device.serialNumber) });
    await expect(row).toContainText('Ready');
    await page.screenshot({ path: 'e2e/screenshots/w07-devices.png', fullPage: true });
  });

  test('shows live status and every intervention on the device page (UC-15)', async ({ page, request }) => {
    const device = await registeredDevice(request);
    const other = await request.post(`${API}/rooms`, {
      headers: await adminApi(request),
      data: { name: `${device.room.name}-B` },
    });
    expect(other.status()).toBe(201);
    reportStatus(device.id, { state: 'READY', configVersion: 1 });

    await signInAsAdmin(page);
    await page.goto('/devices');
    await page.getByRole('link', { name: device.serialNumber }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${device.serialNumber} · Room ${device.room.name}`,
    );
    const status = page.getByRole('region', { name: 'Status' });
    await expect(status).toContainText('Ready');
    await expect(status).toContainText('Online');
    await expect(status).toContainText('Network time (SNTP)');
    await expect(status).toContainText('1.2.0');
    await expect(status).toContainText('Received');

    // Configuration: pending until the device reports the new version.
    const configuration = page.getByRole('region', { name: 'Configuration' });
    await expect(configuration).toContainText('Applied');
    await page.getByLabel('Transmit power (dBm)').fill('25');
    await page.getByRole('button', { name: 'Save configuration' }).click();
    await expect(page.getByText('Use a whole number from −24 to 20 dBm.')).toBeVisible();
    await page.getByLabel('Transmit power (dBm)').fill('4');
    await page.getByRole('button', { name: 'Save configuration' }).click();
    await expect(page.getByText('Saved. The device applies it when it next connects.')).toBeVisible();
    await expect(configuration).toContainText('Pending');
    await expect(configuration).toContainText('wanted 2 · device runs 1');
    reportStatus(device.id, { state: 'READY', configVersion: 2 });
    await expect(configuration).toContainText('Applied', { timeout: 10_000 });

    // Commands: re-sync, find device (no confirmation) and a confirmed restart, listed with the answer.
    await page.getByRole('button', { name: 'Request re-sync' }).click();
    await expect(page.getByText('Re-sync requested.')).toBeVisible();
    await expect(page.getByText(/Find device makes its display flash white for 30 seconds/)).toBeVisible();
    await page.getByRole('button', { name: 'Find device' }).click();
    // While it flashes (30 s) the button stops it.
    await page.getByRole('button', { name: 'Stop flashing' }).click();
    await expect(page.getByRole('button', { name: 'Find device' })).toBeVisible();
    await page.getByRole('button', { name: 'Restart' }).click();
    const restart = page.getByRole('dialog', { name: `Restart ${device.serialNumber}?` });
    await restart.getByRole('button', { name: 'Restart' }).click();
    await expect(restart).toBeHidden();
    const commands = page.getByRole('region', { name: 'Recent commands' });
    await expect(commands.getByRole('row').nth(1)).toContainText('Restart');
    await expect(commands.getByRole('row').nth(1)).toContainText('Waiting for answer');
    await expect(commands.getByRole('row').nth(2)).toContainText('Stop flashing');
    await expect(commands.getByRole('row').nth(3)).toContainText('Find device');
    await expect(commands.getByRole('row').nth(4)).toContainText('Re-sync');

    // Safe Hold: an alert the admin acknowledges.
    reportStatus(device.id, { state: 'SAFE_HOLD' });
    openAlert(device.id, 'SAFE_HOLD');
    const alerts = page.getByRole('region', { name: 'Open alerts' });
    await expect(alerts).toContainText('Safe Hold: no reliable time', { timeout: 10_000 });
    await expect(page.getByText(/Safe Hold: the device has no reliable time/)).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w08-device-safe-hold.png', fullPage: true });
    await alerts.getByRole('button', { name: 'Acknowledge' }).click();
    await expect(alerts).toContainText('acknowledged');

    // Move to another free room.
    reportStatus(device.id, { state: 'READY' });
    await page.reload();
    await page.getByRole('combobox', { name: 'Room' }).selectOption({ label: `${device.room.name}-B` });
    await page.getByRole('button', { name: 'Move device' }).click();
    await expect(page.getByText('Moved. The device receives the new room’s schedule.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${device.serialNumber} · Room ${device.room.name}-B`,
    );
    await page.screenshot({ path: 'e2e/screenshots/w08-device.png', fullPage: true });

    // A silent device can neither be restarted nor flash its display.
    reportStatus(device.id, { state: 'READY', minutesAgo: 60 });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Restart' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Find device' })).toBeDisabled();
    await expect(page.getByText(/The device has not reported since/)).toBeVisible();

    // Decommission needs the serial number typed in.
    await page.getByRole('button', { name: 'Decommission device' }).click();
    const dialog = page.getByRole('dialog', { name: `Decommission ${device.serialNumber}?` });
    const confirm = dialog.getByRole('button', { name: 'Decommission' });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(`Type ${device.serialNumber} to confirm`).fill('PM-WRONG');
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(`Type ${device.serialNumber} to confirm`).fill(device.serialNumber.toLowerCase());
    await confirm.click();
    await expect(page).toHaveURL(/\/devices$/);
    await expect(page.getByRole('row', { name: new RegExp(device.serialNumber) })).toHaveCount(0);
  });
});
