import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { signIn, signInAsAdmin } from './support';

const suffix = () => randomUUID().slice(0, 6).toUpperCase();

async function openSection(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name }).click();
}

test.describe('Institution Admin screens (W03–W10)', () => {
  test('changes roles and membership status of a person (W03, UC-11)', async ({ page }) => {
    await signInAsAdmin(page);
    await openSection(page, 'Users & roles');
    await page.getByRole('link', { name: 'Zeynep Arslan' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zeynep Arslan');

    const instructor = page.getByRole('checkbox', { name: 'Instructor' });
    await instructor.check();
    await page.getByRole('button', { name: 'Save roles' }).click();
    await expect(page.getByText('Roles saved.')).toBeVisible();
    await instructor.uncheck();
    await page.getByRole('button', { name: 'Save roles' }).click();
    await expect(page.getByText('Roles saved.')).toBeVisible();

    await page.getByRole('button', { name: 'Deactivate' }).click();
    const confirm = page.getByRole('dialog', { name: 'Deactivate Zeynep Arslan?' });
    await confirm.getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByText('Inactive')).toBeVisible();
    await page.getByRole('button', { name: 'Activate' }).click();
    await expect(page.getByRole('button', { name: 'Deactivate' })).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w03-user.png', fullPage: true });
  });

  test('builds a term, room, course and timetable, and previews generation (W04, UC-12)', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const id = suffix();
    await signInAsAdmin(page);
    await openSection(page, 'Courses & timetables');

    await page.getByRole('link', { name: 'Terms', exact: true }).click();
    await page.getByRole('button', { name: 'New term' }).click();
    let dialog = page.getByRole('dialog', { name: 'New term' });
    await dialog.getByLabel('Name', { exact: true }).fill(`Spring ${id}`);
    await dialog.getByLabel('First day of classes').fill('2027-02-15');
    await dialog.getByLabel('Last day of classes').fill('2027-06-04');
    await dialog.getByRole('button', { name: 'Create term' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('link', { name: 'Rooms', exact: true }).click();
    await page.getByRole('button', { name: 'New room' }).click();
    dialog = page.getByRole('dialog', { name: 'New room' });
    await dialog.getByLabel('Name', { exact: true }).fill(`R-${id}`);
    await dialog.getByRole('button', { name: 'Create room' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('link', { name: `R-${id}` })).toBeVisible();

    await page.getByRole('link', { name: 'Courses', exact: true }).click();
    await page.getByRole('button', { name: 'New course' }).click();
    dialog = page.getByRole('dialog', { name: 'New course' });
    await dialog.getByLabel('Term').selectOption({ label: `Spring ${id}` });
    await dialog.getByLabel('Code').fill(`T${id}`);
    await dialog.getByLabel('Title').fill('Timetable Testing');
    await dialog.getByRole('checkbox', { name: 'Dr. Mehmet Kaya' }).check();
    await dialog.getByRole('button', { name: 'Create course' }).click();
    // The new course opens, with the instructor chosen in the dialog.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`T${id} · Timetable Testing`);
    await expect(page.getByRole('checkbox', { name: 'Dr. Mehmet Kaya' })).toBeChecked();

    // The whole row of the course list opens the course.
    await page.goto('/courses');
    await page.getByLabel('Term').selectOption({ label: `Spring ${id}` });
    await page.getByRole('row', { name: /Timetable Testing/ }).click();
    await expect(page).toHaveURL(/\/courses\/[0-9a-f-]{36}$/);
    await page.getByRole('button', { name: 'Save instructors' }).click();
    await expect(page.getByText('Instructors saved.')).toBeVisible();

    // A day's "+" opens the sheet with that day chosen; the only instructor is preselected.
    await page.getByRole('button', { name: 'Add a lecture on Monday' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add lectures' });
    await expect(sheet.getByRole('checkbox', { name: 'Monday' })).toBeChecked();
    await sheet.getByLabel('Room').selectOption({ label: `R-${id}` });
    await expect(sheet.getByLabel('Instructor')).toHaveValue(/.+/);
    await sheet.getByRole('button', { name: 'Add lecture' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('region', { name: 'Mon' })).toContainText(`R-${id}`);
    // UC-12 3a: the same time again overlaps in the room and for the instructor
    // (a new lecture starts from the last one's room and time).
    await page.getByRole('button', { name: 'Add a lecture on Monday' }).click();
    await expect(sheet.getByRole('alert')).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Add lecture' }).click();
    await expect(sheet.getByRole('alert')).toContainText(`This overlaps with T${id} on Monday 09:00–09:50`);
    await sheet.getByRole('button', { name: 'Cancel' }).click();

    // Several days at once, with a length chip.
    await page.getByRole('button', { name: 'Add lectures' }).click();
    await sheet.getByRole('checkbox', { name: 'Wednesday' }).check();
    await sheet.getByRole('checkbox', { name: 'Friday' }).check();
    await sheet.getByLabel('Starts').fill('13:00');
    await sheet.getByRole('button', { name: '1 h 20' }).click();
    await expect(sheet.getByLabel('Ends')).toHaveValue('14:20');
    await page.screenshot({ path: 'e2e/screenshots/w04-lecture-sheet.png' });
    await sheet.getByRole('button', { name: 'Add 2 lectures' }).click();
    await expect(page.getByText('2 lectures added.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Wed' })).toContainText('13:00–14:20');
    await expect(page.getByRole('region', { name: 'Fri' })).toContainText('13:00–14:20');

    // A lecture opens the same sheet to move it; too short a lecture is explained.
    await page.getByRole('button', { name: /^Monday 09:00–09:50/ }).click();
    const edit = page.getByRole('dialog', { name: 'Edit lecture' });
    await edit.getByRole('radio', { name: 'Tuesday' }).check();
    await edit.getByLabel('Starts').fill('10:00');
    await expect(edit.getByLabel('Ends')).toHaveValue('10:50');
    await edit.getByLabel('Ends').fill('10:02');
    await edit.getByRole('button', { name: 'Save lecture' }).click();
    await expect(edit.getByText(/Too short: .* at least 4 minutes/)).toBeVisible();
    await edit.getByLabel('Ends').fill('10:50');
    await edit.getByRole('button', { name: 'Save lecture' }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByRole('region', { name: 'Tue' })).toContainText(`R-${id}`);
    await expect(page.getByRole('region', { name: 'Mon' })).not.toContainText(`R-${id}`);
    await expect(page.getByRole('heading', { name: 'Upcoming sessions' })).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w04-course.png', fullPage: true });

    // Delete asks first, inside the sheet.
    await page.getByRole('button', { name: /^Friday 13:00–14:20/ }).click();
    await edit.getByRole('button', { name: 'Delete', exact: true }).click();
    await edit.getByRole('button', { name: 'Delete lecture' }).click();
    await expect(page.getByText('Lecture deleted.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Fri' })).not.toContainText('13:00–14:20');

    await page.goto('/courses/rooms');
    await page.getByRole('link', { name: `R-${id}` }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Room R-${id}`);
    // The page opens on the term running today; the lectures are in the term made above.
    await page.getByLabel('Term').selectOption({ label: `Spring ${id}` });
    await expect(page.getByRole('region', { name: 'Tue' })).toContainText(`T${id}`);

    // A new course can bring its first weekly lectures.
    await page.goto('/courses');
    await page.getByRole('button', { name: 'New course' }).click();
    const second = page.getByRole('dialog', { name: 'New course' });
    await second.getByLabel('Term').selectOption({ label: `Spring ${id}` });
    await second.getByLabel('Code').fill(`U${id}`);
    await second.getByLabel('Title').fill('Lectures Up Front');
    await second.getByRole('checkbox', { name: 'Dr. Mehmet Kaya' }).check();
    await second.getByRole('checkbox', { name: 'Thu' }).check();
    await second.getByLabel('Lectures start').fill('15:00');
    await second.getByLabel('Length').selectOption({ label: '1 hour 20 minutes' });
    await second.getByLabel('Lecture room').selectOption({ label: `R-${id}` });
    await second.getByRole('button', { name: 'Create course' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`U${id} · Lectures Up Front`);
    await expect(page.getByRole('region', { name: 'Thu' })).toContainText('15:00–16:20');
    await expect(page.getByRole('region', { name: 'Thu' })).toContainText('Instructor’s phone');

    await page.goto('/courses/terms');
    await page.getByRole('link', { name: `Spring ${id}` }).click();
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(page.getByText(/sessions would be created \(\d+ lectures in the timetable/)).toBeVisible();
  });

  test('saves the institution policy and explains invalid values (W09, UC-16)', async ({ page }) => {
    await signInAsAdmin(page);
    await openSection(page, 'Policies');
    const windows = page.getByLabel('Verification windows');
    const current = await windows.inputValue();
    await page.getByLabel('Required windows').fill(String(Number(current) + 1));
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Cannot be more than the number of windows.')).toBeVisible();
    await page.getByLabel('Required windows').fill(current);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/^Saved as version \d+/)).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w09-policies.png', fullPage: true });
  });

  test('imports rooms with a mapping, shows skipped rows and commits (W05, W06, UC-13)', async ({ page }) => {
    const id = suffix();
    await signInAsAdmin(page);
    await openSection(page, 'Data import');
    await page.getByLabel('The file contains').selectOption({ label: 'Rooms' });
    await page.getByLabel('File', { exact: true }).setInputFiles({
      name: 'derslikler.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(`Derslik;Bina;Kapasite\nI-${id}-1;Mühendislik;40\nI-${id}-2;Mühendislik;kırk\n`),
    });
    await page.getByRole('button', { name: 'Upload' }).click();
    await expect(page).toHaveURL(/\/imports\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel('Derslik')).toHaveValue('name');
    await expect(page.getByLabel('Kapasite')).toHaveValue('capacity');
    await page.screenshot({ path: 'e2e/screenshots/w05-mapping.png', fullPage: true });
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('button', { name: 'Commit 1 row' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('row', { name: /kırk/ })).toContainText('Seats is not a valid number');
    await expect(page.getByRole('link', { name: 'Download skipped rows' })).toHaveAttribute(
      'href',
      /\/files\/imports\//,
    );
    await page.screenshot({ path: 'e2e/screenshots/w06-validation.png', fullPage: true });
    const skipped = await page.request.get(
      (await page.getByRole('link', { name: 'Download skipped rows' }).getAttribute('href')) as string,
    );
    expect(await skipped.text()).toContain('capacity: INVALID_NUMBER');

    await page.getByRole('button', { name: 'Commit 1 row' }).click();
    await expect(page.getByText('Imported', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.goto('/courses/rooms');
    await expect(page.getByRole('link', { name: `I-${id}-1` })).toBeVisible();
  });

  test('reports attendance, exports a PDF and edits retention (W10, UC-17)', async ({ page }) => {
    await signInAsAdmin(page);
    await openSection(page, 'Reports & retention');
    await expect(page.getByText('Below threshold').first()).toBeVisible();
    await page.getByRole('button', { name: 'Export' }).click();
    const dialog = page.getByRole('dialog', { name: 'Export the institution report' });
    await dialog.getByLabel('Format').selectOption('PDF');
    await dialog.getByRole('button', { name: 'Prepare file' }).click();
    await expect(page).toHaveURL(/\/reports\/exports$/);
    // Newest first: the row of this export.
    const newest = page.getByRole('row').nth(1);
    await expect(newest).toContainText('Ready', { timeout: 15_000 });
    const download = newest.getByRole('link', { name: 'Download' });
    const file = await page.request.get((await download.getAttribute('href')) as string);
    expect(file.headers()['content-type']).toBe('application/pdf');
    expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');

    await page.getByRole('link', { name: 'Retention', exact: true }).click();
    await page.getByLabel('Raw evidence (days)').fill('400');
    await page.getByLabel('Attendance records (days)').fill('300');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Records must be kept at least as long as their evidence.')).toBeVisible();
    await page.getByLabel('Raw evidence (days)').fill('365');
    await page.getByLabel('Attendance records (days)').fill('1825');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved. The next daily run uses the new periods.')).toBeVisible();

    await page.getByRole('link', { name: 'Audit log', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Export created' }).first()).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/w10-audit.png', fullPage: true });
  });
});

test.describe('Platform console (P01–P03, UC-18, UC-19)', () => {
  test('a Superadmin creates and suspends an institution', async ({ page }) => {
    const id = suffix();
    await signIn(page, 'superadmin@pruvision.local');
    await expect(page).toHaveURL(/\/platform$/);
    await expect(page.getByText('Device fleet by state')).toBeVisible();

    await openSection(page, 'Institutions');
    await page.getByRole('button', { name: 'New institution' }).click();
    const dialog = page.getByRole('dialog', { name: 'New institution' });
    await dialog.getByLabel('Name', { exact: true }).fill(`Pilot Campus ${id}`);
    await dialog.getByLabel('First admin’s name').fill('Pilot Admin');
    await dialog.getByLabel('First admin’s e-mail').fill(`pilot-${id.toLowerCase()}@test.local`);
    await dialog.getByRole('button', { name: 'Create institution' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Pilot Campus ${id}`);

    await page.getByRole('button', { name: 'Suspend' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
    await expect(page.getByRole('button', { name: 'Reactivate' })).toBeVisible();
    await page.getByRole('button', { name: 'Reactivate' }).click();
    await expect(page.getByRole('button', { name: 'Suspend' })).toBeVisible();

    await openSection(page, 'Audit log');
    await expect(page.getByText('Institution suspended').first()).toBeVisible();
    await openSection(page, 'Institutions');
    await page.screenshot({ path: 'e2e/screenshots/p02-institutions.png', fullPage: true });
  });

  test('a System Admin sees the fleet and firmware releases', async ({ page }) => {
    await signIn(page, 'sysadmin@pruvision.local');
    await expect(page).toHaveURL(/\/platform$/);
    await page.screenshot({ path: 'e2e/screenshots/p01-overview.png', fullPage: true });
    await openSection(page, 'Firmware & fleet');
    await expect(page.getByRole('heading', { name: 'Releases' })).toBeVisible();
    await page.getByRole('button', { name: 'Upload release' }).click();
    const dialog = page.getByRole('dialog', { name: 'Upload a firmware release' });
    await dialog.getByLabel('Version').fill('1.2');
    await dialog.getByRole('button', { name: 'Upload' }).click();
    await expect(dialog.getByText('Use a version like 1.2.0 or 1.2.1-rc1.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(
      page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Institutions' }),
    ).toHaveCount(0);
    await page.screenshot({ path: 'e2e/screenshots/p03-firmware.png', fullPage: true });
  });
});
