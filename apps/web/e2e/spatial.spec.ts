import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { registeredDevice, reportStatus, signIn, signInAsAdmin } from './support';

// The spatial shell (WD-16): the one 3D Physical Master, the dock, the ornaments.
// Besides the checks, these tests write the screenshots for design review.

const SHOTS = 'e2e/screenshots';
const VIEWPORTS: Record<'desktop' | 'mobile', BrowserContextOptions> = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

/** The stage has drawn the 3D model (until then the poster stands in). */
async function deviceReady(page: Page) {
  await expect(page.locator('[data-ready]')).toHaveCount(1, { timeout: 20_000 });
}

function dock(page: Page) {
  return page.getByRole('navigation', { name: 'Sections' });
}

async function centre(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
}

async function newPage(browser: Browser, options: BrowserContextOptions) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...options });
  return { context, page: await context.newPage() };
}

test.describe('Spatial shell (WD-16)', () => {
  test('draws the device in WebGL and flies it between the hero and the corner', async ({ page }) => {
    await signInAsAdmin(page);
    await deviceReady(page);
    const stage = page.locator('[data-anchor]');

    // The canvas really draws: without it the picture changes.
    const drawn = await stage.screenshot();
    await stage.locator('canvas').evaluate((canvas) => (canvas.style.visibility = 'hidden'));
    const without = await stage.screenshot();
    await stage.locator('canvas').evaluate((canvas) => (canvas.style.visibility = ''));
    expect(drawn.equals(without)).toBe(false);

    // On the dashboard it rests on the hero, which tells its screen as text.
    await expect(page.locator('[data-device-slot="hero"]')).toContainText('Physical Masters');
    const hero = await centre(page, '[data-device-slot="hero"]');
    const atHero = await centre(page, '[data-anchor]');
    expect(Math.abs(atHero.x - hero.x)).toBeLessThan(2);

    // Elsewhere it settles in the top corner, as a link to the fleet named after its state.
    await dock(page).getByRole('link', { name: 'Users & roles' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users & roles');
    const corner = page.getByRole('link', { name: /^Physical Masters: / });
    await expect(corner).toBeVisible();
    await expect(page.locator('[data-anchor="fixed"]')).toHaveCount(1, { timeout: 5_000 });
    const slot = await centre(page, '[data-device-slot="corner"]');
    const atCorner = await centre(page, '[data-anchor]');
    expect(atCorner.width).toBeLessThan(hero.width / 3);
    expect(Math.hypot(atCorner.x - slot.x, atCorner.y - slot.y)).toBeLessThan(atCorner.width / 2);

    await corner.click();
    await expect(page).toHaveURL(/\/devices$/);
    // Back on the dashboard it flies back to the hero.
    await dock(page).getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.locator('[data-anchor="flow"]')).toHaveCount(1, { timeout: 5_000 });
  });

  test('is driven by keyboard: command palette and dock labels', async ({ page }) => {
    await signInAsAdmin(page);
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await palette.getByRole('combobox').fill('phys');
    await expect(palette.getByRole('option', { selected: true })).toHaveText('Physical Masters');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/devices$/);
    await expect(palette).toBeHidden();

    // Moving through the dock with Tab shows each button's label.
    await dock(page).getByRole('link', { name: 'Dashboard' }).focus();
    await page.keyboard.press('Tab');
    const focused = dock(page).getByRole('link', { name: 'Users & roles' });
    await expect(focused).toBeFocused();
    const label = focused.locator('span').first();
    await expect.poll(() => label.evaluate((element) => getComputedStyle(element).opacity)).toBe('1');
  });

  test('respects Reduce Motion and Reduce Transparency', async ({ browser }) => {
    const { context, page } = await newPage(browser, { ...VIEWPORTS.desktop, reducedMotion: 'reduce' });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    await signInAsAdmin(page);
    await deviceReady(page);
    // Solid surfaces instead of glass.
    const material = await dock(page).evaluate((element) => {
      const style = getComputedStyle(element);
      return { blur: style.backdropFilter, background: style.backgroundColor };
    });
    expect(material.blur).toBe('none');
    expect(material.background).toMatch(/^rgb\(/);

    // No flight: the device fades out and in at its new place.
    const anchors = new Set<string>();
    await page.exposeFunction('noteAnchor', (anchor: string) => anchors.add(anchor));
    await page.evaluate(() => {
      const stage = document.querySelector('[data-anchor]')!;
      new MutationObserver(() =>
        (window as unknown as { noteAnchor(a: string): void }).noteAnchor(
          stage.getAttribute('data-anchor') ?? '',
        ),
      ).observe(stage, {
        attributes: true,
        attributeFilter: ['data-anchor'],
      });
    });
    await dock(page).getByRole('link', { name: 'Users & roles' }).click();
    await expect(page.locator('[data-anchor="fixed"]')).toHaveCount(1, { timeout: 5_000 });
    expect([...anchors]).not.toContain('flight');
    await context.close();
  });

  test('keeps the poster with a live display where WebGL is missing', async ({ browser }) => {
    const { context, page } = await newPage(browser, VIEWPORTS.desktop);
    // A browser without WebGL: every WebGL context request fails.
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext as (
        this: HTMLCanvasElement,
        ...args: unknown[]
      ) => unknown;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
          return /webgl/.test(type) ? null : getContext.call(this, type, ...rest);
        },
      });
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await signInAsAdmin(page);
    const stage = page.locator('[data-anchor]');
    await expect(stage.locator('img')).toBeVisible();

    // Past the moment the scene would load (an idle callback, at most 1.5 s): still the poster.
    await page.waitForTimeout(2_500);
    await expect(page.locator('[data-ready]')).toHaveCount(0);
    // Its only canvas is the 2D display over the poster's screen, and it has drawn.
    await expect(stage.locator('canvas')).toHaveCount(1);
    const lit = await stage.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 60) count++;
      return count;
    });
    expect(lit).toBeGreaterThan(500);
    await page.screenshot({ path: `${SHOTS}/spatial-no-webgl-light-desktop.png` });
    expect(errors).toEqual([]);
    await context.close();
  });

  test('screenshots in light and dark, desktop and mobile', async ({ browser }) => {
    test.setTimeout(180_000);
    for (const scheme of ['light', 'dark'] as const)
      for (const [name, options] of Object.entries(VIEWPORTS)) {
        const { context, page } = await newPage(browser, { ...options, colorScheme: scheme });
        await signInAsAdmin(page);
        await deviceReady(page);
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${SHOTS}/spatial-dashboard-${scheme}-${name}.png` });
        await page.goto('/users');
        await deviceReady(page);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/spatial-users-${scheme}-${name}.png` });
        // The page itself never scrolls sideways (wide tables scroll inside their window).
        const width = options.viewport!.width;
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (name === 'desktop') {
          await page.keyboard.press('ControlOrMeta+k');
          await page.getByRole('combobox').fill('re');
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${SHOTS}/spatial-palette-${scheme}.png` });
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: 'Ayşe Yılmaz' }).click();
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${SHOTS}/spatial-account-${scheme}.png` });
        }
        await context.close();
      }
  });

  test('device pages: the device is the hero of W08 and onboarding, displays in W07', async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const ready = await registeredDevice(request);
    reportStatus(ready.id, { state: 'READY', configVersion: 1 });
    const held = await registeredDevice(request);
    reportStatus(held.id, { state: 'SAFE_HOLD', configVersion: 1 });

    for (const scheme of ['light', 'dark'] as const)
      for (const [name, options] of Object.entries(VIEWPORTS)) {
        const { context, page } = await newPage(browser, { ...options, colorScheme: scheme });
        const shot = async (screen: string) => {
          await deviceReady(page);
          await page.waitForTimeout(600);
          await page.screenshot({ path: `${SHOTS}/spatial-${screen}-${scheme}-${name}.png` });
        };
        await signInAsAdmin(page);
        await page.goto('/devices');
        // Each row shows its display; the device link keeps the serial as its name.
        await expect(page.getByRole('link', { name: ready.serialNumber })).toBeVisible();
        await shot('w07');

        await page.goto(`/devices/${ready.id}`);
        const hero = page.locator('[data-device-slot="hero"]');
        await expect(hero).toContainText('Display: ready');
        await shot('w08');

        await page.goto(`/devices/${held.id}`);
        await expect(hero).toContainText('Safe Hold');
        await shot('w08-safe-hold');

        await page.goto('/devices/new');
        await expect(page.getByLabel('Display: pairing code K7Q2-M9XD')).toBeVisible();
        await shot('setup');

        await page.goto(`/devices/${ready.id}/setup`);
        await expect(page.getByRole('heading', { name: 'The device is ready' })).toBeVisible();
        await shot('setup-ready');
        await context.close();
      }
  });

  test('institution pages in light and dark, desktop and mobile', async ({ browser }) => {
    test.setTimeout(420_000);
    // Lists, and the first item of each list for its detail page.
    const pages: { name: string; path: string; first?: string }[] = [
      { name: 'users', path: '/users', first: 'users/' },
      { name: 'courses', path: '/courses', first: 'courses/' },
      { name: 'rooms', path: '/courses/rooms', first: 'courses/rooms/' },
      { name: 'terms', path: '/courses/terms', first: 'courses/terms/' },
      { name: 'imports', path: '/imports', first: 'imports/' },
      { name: 'policies', path: '/policies' },
      { name: 'reports', path: '/reports', first: 'reports/courses/' },
      { name: 'exports', path: '/reports/exports' },
      { name: 'retention', path: '/reports/retention' },
      { name: 'audit', path: '/reports/audit' },
      { name: 'notifications', path: '/notifications' },
    ];
    for (const scheme of ['light', 'dark'] as const)
      for (const [name, options] of Object.entries(VIEWPORTS)) {
        const { context, page } = await newPage(browser, { ...options, colorScheme: scheme });
        await signInAsAdmin(page);
        for (const item of pages) {
          await page.goto(item.path);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${SHOTS}/spatial-${item.name}-${scheme}-${name}.png` });
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
            options.viewport!.width,
          );
          if (!item.first) continue;
          // The first item's own page: a link to <list>/<uuid>, not to a tab of the list.
          const href = await page.evaluate(
            (prefix) =>
              [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')]
                .map((a) => a.getAttribute('href')!)
                .find((h) => new RegExp(`^/${prefix}[0-9a-f-]{36}`).test(h)),
            item.first,
          );
          if (!href) continue;
          await page.goto(href);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${SHOTS}/spatial-${item.name}-detail-${scheme}-${name}.png` });
        }
        await context.close();
      }
  });

  test('sign-in and the platform console in light and dark, desktop and mobile', async ({ browser }) => {
    test.setTimeout(420_000);
    const platformPages = [
      ['platform', '/platform'],
      ['institutions', '/platform/institutions'],
      ['admins', '/platform/admins'],
      ['settings', '/platform/settings'],
      ['platform-audit', '/platform/audit'],
    ];
    for (const scheme of ['light', 'dark'] as const)
      for (const [name, options] of Object.entries(VIEWPORTS)) {
        const { context, page } = await newPage(browser, { ...options, colorScheme: scheme });
        await page.goto('/sign-in');
        // The device starts up beside the sign-in window.
        await expect(page.locator('[data-device-slot="hero"]')).toContainText('starting up');
        await deviceReady(page);
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${SHOTS}/spatial-sign-in-${scheme}-${name}.png` });

        // The institution chooser as an account with two contexts sees it (only rendered here).
        await context.addCookies([
          {
            name: 'pv_sel',
            value: encodeURIComponent(
              JSON.stringify({
                selectionToken: 'review',
                contexts: [
                  {
                    scope: 'INSTITUTION',
                    institutionId: 'a',
                    institutionName: 'Demo Üniversitesi',
                    roles: ['INSTITUTION_ADMIN'],
                    platformRoles: [],
                  },
                  {
                    scope: 'INSTITUTION',
                    institutionId: 'b',
                    institutionName: 'Anadolu Kampüsü',
                    roles: ['INSTITUTION_ADMIN', 'INSTRUCTOR'],
                    platformRoles: [],
                  },
                  {
                    scope: 'PLATFORM',
                    institutionId: null,
                    institutionName: null,
                    roles: [],
                    platformRoles: ['SUPERADMIN'],
                  },
                ],
              }),
            ),
            url: test.info().project.use.baseURL!,
          },
        ]);
        await page.goto('/sign-in/choose');
        await expect(page.getByRole('heading', { name: 'Choose where to work' })).toBeVisible();
        await deviceReady(page);
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/spatial-choose-${scheme}-${name}.png` });
        await context.clearCookies();

        await signIn(page, 'superadmin@pruvision.local');
        await expect(page).toHaveURL(/\/platform$/);
        for (const [screen, path] of platformPages) {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          await deviceReady(page);
          await page.waitForTimeout(500);
          await page.screenshot({ path: `${SHOTS}/spatial-${screen}-${scheme}-${name}.png` });
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
            options.viewport!.width,
          );
        }
        // Firmware & fleet is the System Admin's.
        await context.clearCookies();
        await signIn(page, 'sysadmin@pruvision.local');
        await expect(page).toHaveURL(/\/platform$/);
        await page.goto('/platform/firmware');
        await expect(page.getByRole('heading', { name: 'Releases' })).toBeVisible();
        await deviceReady(page);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/spatial-firmware-${scheme}-${name}.png` });
        await context.close();
      }
  });

  test('films the flight from the dashboard to the corner and back', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await newPage(browser, { viewport: { width: 1440, height: 900 } });
    await signInAsAdmin(page);
    await deviceReady(page);
    await page.waitForTimeout(800);

    // Frames on one sheet (a Playwright video needs an extra ffmpeg download, and QuickTime plays no WebM).
    // Shots are taken from the click until the device has landed; the sheet keeps the last
    // frame before the flight, the flight and the landing, at most nine.
    const frames: { label: string; data: string }[] = [];
    const film = async (label: string, go: () => Promise<void>) => {
      const start = Date.now();
      await go();
      const shots: { anchor: string | null; at: number; data: string }[] = [];
      while (Date.now() - start < 4_000) {
        const anchor = await page.locator('[data-anchor]').getAttribute('data-anchor');
        const shot = await page.screenshot({ type: 'jpeg', quality: 75 });
        shots.push({ anchor, at: Date.now() - start, data: shot.toString('base64') });
        if (anchor !== 'flight' && shots.some((s) => s.anchor === 'flight')) break;
      }
      const first = Math.max(0, shots.findIndex((s) => s.anchor === 'flight') - 1);
      const flight = shots.slice(first);
      const step = Math.max(1, (flight.length - 1) / 8);
      for (let i = 0; i < Math.min(9, flight.length); i++) {
        const shot = flight[Math.round(i * step)];
        frames.push({ label: `${label} · ${shot.at} ms · ${shot.anchor}`, data: shot.data });
      }
    };
    await film('Dashboard → Users & roles', () =>
      dock(page).getByRole('link', { name: 'Users & roles' }).click(),
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Users & roles');
    await page.waitForTimeout(500);
    await film('Users & roles → Dashboard', () =>
      dock(page).getByRole('link', { name: 'Dashboard' }).click(),
    );
    await context.close();

    const sheet = await browser.newPage({ viewport: { width: 1476, height: 900 } });
    await sheet.setContent(
      `<body style="margin:0;padding:6px;display:grid;grid-template-columns:repeat(3,480px);gap:6px;background:#2c2c2e;font:12px -apple-system,sans-serif;color:#eee">${frames
        .map(
          (f) =>
            `<figure style="margin:0"><img style="display:block;width:480px" src="data:image/jpeg;base64,${f.data}"><figcaption style="padding:3px 0 6px">${f.label}</figcaption></figure>`,
        )
        .join('')}</body>`,
    );
    await sheet.screenshot({ path: `${SHOTS}/spatial-flight-frames.png`, fullPage: true });
    await sheet.close();
  });
});
