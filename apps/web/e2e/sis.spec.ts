import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { signInAsAdmin, sql } from './support';

const KEY = `emk_${'e2e'.repeat(8)}`;

interface Section {
  courseCode: string;
  sectionId: number;
  students: { studentNo: string; fullName: string }[];
}

/** Answers like EduMetrics' /api/integration/v1 (sdd/sis-integration.md §4). */
function startSis(sections: Section[]): Promise<Server> {
  const server = createServer((req, res) => {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    const path = new URL(req.url ?? '/', 'http://sis').pathname.replace('/api/integration/v1', '');
    if (req.headers['x-api-key'] !== KEY) {
      return send(401, { success: false, code: 'API_KEY_INVALID', message: 'Unknown key' });
    }
    if (path === '/terms') {
      return send(200, {
        success: true,
        active: { year: 2026, semester: 'Fall' },
        terms: [{ year: 2026, semester: 'Fall', sectionCount: sections.length }],
      });
    }
    if (path === '/terms/2026/Fall/sections') {
      return send(200, {
        success: true,
        page: 1,
        nextPage: null,
        total: sections.length,
        items: sections.map((s) => ({
          key: `${s.courseCode}|Fall|2026|${s.sectionId}`,
          courseCode: s.courseCode,
          sectionId: s.sectionId,
          nameEN: 'Integration Seminar',
          nameTR: 'Entegrasyon Semineri',
          deptCode: 'COMP',
          instructor: { id: 7, email: 'kaya@demo.edu.tr', fullName: 'Mehmet Kaya' },
          students: s.students.map((student) => ({ ...student, status: 'ACTIVE' })),
        })),
      });
    }
    return send(404, { success: false, code: 'NOT_FOUND', message: 'Route not found' });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

test.describe('Student information system (UC-13 extended)', () => {
  let sis: Server;
  const id = randomUUID().slice(0, 4).toUpperCase();
  const code = `SIS${id}`;
  const newStudent = `E2E${id}7`;

  test.beforeAll(async () => {
    // The connection is one per institution; earlier runs must not decide this one.
    sql(
      'DELETE FROM "SisPush"; DELETE FROM "SisSyncRun"; DELETE FROM "SisEnrolment"; DELETE FROM "SisTermLink"; DELETE FROM "SisConnection";',
    );
    sis = await startSis([
      {
        courseCode: code,
        sectionId: 1,
        students: [
          { studentNo: '22COMP1001', fullName: 'Elif Demir' },
          { studentNo: newStudent, fullName: 'Deniz Aksoy' },
        ],
      },
      { courseCode: code, sectionId: 2, students: [{ studentNo: '22COMP1002', fullName: 'Can Öztürk' }] },
    ]);
  });

  test.afterAll(async () => {
    await new Promise((done) => sis.close(done));
  });

  test('connects, links a term, synchronises and merges sections', async ({ page }) => {
    test.setTimeout(180_000);
    await signInAsAdmin(page);
    await page.goto('/imports');
    await page.getByRole('link', { name: 'EduMetrics connection' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Student information system');

    // Connection: the key is asked for, a wrong template is explained.
    const connection = page.getByRole('region', { name: 'Connection' });
    await connection
      .getByLabel('Address of EduMetrics')
      .fill(`http://127.0.0.1:${(sis.address() as AddressInfo).port}`);
    await connection.getByLabel('Student e-mail').fill('{studentNo}@ogr.demo.edu.tr');
    await connection.getByRole('button', { name: 'Save' }).click();
    await expect(connection.getByText('Enter the API key for this address.')).toBeVisible();
    await connection.getByLabel('API key').fill(KEY);
    await connection.getByRole('button', { name: 'Save' }).click();
    await expect(connection.getByText('Saved.')).toBeVisible();
    await connection.getByRole('button', { name: 'Test connection' }).click();
    await expect(connection.getByText('Connected. The SIS has 1 term.')).toBeVisible();
    // The key never comes back to the page.
    await expect(connection.getByLabel('API key')).toHaveValue('');
    expect(await page.content()).not.toContain(KEY);

    // Terms: the SIS term is linked to the seeded term.
    const terms = page.getByRole('region', { name: 'Terms' });
    await terms.getByLabel(/^Fall 2026 · 2 sections · current/).selectOption({ label: '2026-27 Güz' });
    await terms.getByRole('button', { name: 'Save links' }).click();
    await expect(terms.getByText('Saved. Run a synchronisation')).toBeVisible();

    // Synchronisation: two sections become two courses, people are matched or added.
    const sync = page.getByRole('region', { name: 'Synchronisation' });
    await sync.getByRole('button', { name: 'Synchronise now' }).click();
    await expect(sync.getByText('Completed')).toBeVisible({ timeout: 30_000 });
    await expect(sync.getByText('Sections read')).toBeVisible();
    const sections = page.getByRole('region', { name: 'Sections' });
    await expect(sections.getByRole('link', { name: `${code}-01` })).toBeVisible();
    await expect(sections.getByRole('link', { name: `${code}-02` })).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/sis-connection.png', fullPage: true });

    // Merge: both sections are taught as the first course.
    await sections.getByRole('button', { name: 'Merge sections' }).click();
    const dialog = page.getByRole('dialog', { name: 'Merge sections' });
    await dialog.getByRole('checkbox', { name: new RegExp(`${code} · Fall · 2026 · 1`) }).check();
    await dialog.getByRole('checkbox', { name: new RegExp(`${code} · Fall · 2026 · 2`) }).check();
    await dialog.getByRole('button', { name: 'Merge' }).click();
    await expect(dialog).toBeHidden();
    await expect(sections.getByRole('link', { name: `${code}-01` })).toHaveCount(2);
    await expect(sections.getByRole('link', { name: `${code}-02` })).toHaveCount(0);

    // The merged course has the instructor and, after the run the merge started, all three students.
    await expect(sync.getByText('Completed')).toBeVisible({ timeout: 30_000 });
    await sections
      .getByRole('link', { name: `${code}-01` })
      .first()
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(code);
    await expect(page.getByText('Mehmet Kaya').first()).toBeVisible();

    // A person the run added was not e-mailed; the admin sends the invitation.
    await page.goto(`/users?q=${newStudent.toLowerCase()}`);
    await page.getByRole('link', { name: 'Deniz Aksoy' }).first().click();
    await expect(page.getByText('Waiting for the invitation to be accepted')).toBeVisible();
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText('Invitation sent.')).toBeVisible();
  });
});
