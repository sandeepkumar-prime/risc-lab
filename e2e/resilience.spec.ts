import { expect, STORAGE_KEYS, test } from './support/fixtures';

const ROUTES: [string, RegExp, string][] = [
  ['/dashboard', /^Good (morning|afternoon|evening), Arjun$/, 'Dashboard · RiskGuard'],
  ['/alerts', /^Alerts$/, 'Alerts · RiskGuard'],
  ['/alerts/AL-00051', /^AL-00051/, ''],
  ['/transactions', /^Transactions$/, 'Transactions · RiskGuard'],
  ['/screening', /^Sanctions & PEP screening$/, 'Screening · RiskGuard'],
  ['/screening/history', /^Sanctions & PEP screening$/, ''],
  ['/screening/watchlists', /^Sanctions & PEP screening$/, ''],
  ['/cases', /^Cases$/, 'Cases · RiskGuard'],
  ['/cases/new', /^Open a new case$/, ''],
  ['/cases/CS-02051', /^CS-02051/, ''],
  ['/customers', /^Customers$/, 'Customers · RiskGuard'],
  ['/customers/C10001', /^Arash Fernandez/, ''],
  ['/customers/onboard', /^Onboard a new customer$/, 'Onboard customer · RiskGuard'],
  ['/sar', /^SAR filings$/, 'SAR filings · RiskGuard'],
  ['/sar/SAR-00501', /^SAR-00501/, ''],
  ['/rules', /^Detection rules$/, 'Detection rules · RiskGuard'],
  ['/rules/R001', /^TM-CASH-01/, ''],
  ['/admin', /^Administration$/, 'Administration · RiskGuard'],
  ['/admin/audit', /^Administration$/, 'Audit trail · RiskGuard'],
  ['/admin/system', /^Administration$/, 'System · RiskGuard'],
];

test.describe('Smoke: every route renders without errors', () => {
  for (const [path, heading, title] of ROUTES) {
    test(`${path}`, async ({ page, app }) => {
      await app.open('admin', path);
      await expect(app.heading(heading)).toBeVisible();
      if (title) await expect(page).toHaveTitle(title);
      await expect(page.getByRole('alert').filter({ hasText: /Try again/ })).toHaveCount(0);
    });
  }
});

test.describe('Fault tolerance', () => {
  test.use({ allowConsoleErrors: true });

  test('API outages show a recoverable error state, and the admin can restore service', async ({ page, app }) => {
    await app.login('admin');
    await app.writeStorage(STORAGE_KEYS.settings, { minLatency: 0, maxLatency: 0, failureRate: 1, persist: true });
    await page.goto('/alerts');
    const error = page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Try again' }) });
    await expect(error).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(error).toBeVisible();

    await page.goto('/admin/system');
    await expect(page.getByText('Random failure rate: 100%')).toBeVisible();
    await page.locator('input[type=range]').fill('0');
    await expect(page.getByText('Random failure rate: 0%')).toBeVisible();
    await page.getByRole('button', { name: 'Apply settings' }).click();
    await expect(app.toast('Mock API updated')).toBeVisible();

    await app.nav().getByRole('link', { name: 'Alerts', exact: true }).click();
    await expect(app.rangeLabel()).toHaveText(/of 108$/);
  });

  test('a failed detail request can be retried once the backend recovers', async ({ page, app }) => {
    await app.login('analyst');
    await app.writeStorage(STORAGE_KEYS.settings, { minLatency: 0, maxLatency: 0, failureRate: 1, persist: true });
    await page.goto('/cases/CS-02051');
    await expect(page.getByText('Could not load case')).toBeVisible();
    await app.writeStorage(STORAGE_KEYS.settings, { minLatency: 0, maxLatency: 0, failureRate: 0, persist: true });
    await page.reload();
    await expect(app.heading('CS-02051')).toBeVisible();
  });

  test('a slow backend shows loading placeholders before data arrives', async ({ page, app }) => {
    await app.login('analyst');
    await app.writeStorage(STORAGE_KEYS.settings, { minLatency: 1500, maxLatency: 1500, failureRate: 0, persist: true });
    await page.goto('/alerts');
    await expect(app.heading('Alerts')).toBeVisible();
    await expect(app.rangeLabel()).toHaveCount(0);
    await expect(app.rangeLabel()).toHaveText(/of 108$/, { timeout: 15_000 });
  });

  test('corrupt stored data is ignored and the seed is rebuilt', async ({ page, app }) => {
    await page.goto('/login');
    await page.evaluate(k => localStorage.setItem(k, '{not json'), STORAGE_KEYS.db);
    await app.login('analyst');
    await page.goto('/alerts');
    await expect(app.rangeLabel()).toHaveText(/of 108$/);
  });

  test('stored data from an older seed version is replaced', async ({ page, app }) => {
    await page.goto('/login');
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ version: -1, customers: [] })), STORAGE_KEYS.db);
    await app.login('analyst');
    await page.goto('/customers');
    await expect(app.rangeLabel()).toHaveText(/of 140$/);
  });
});

test.describe('Persistence', () => {
  test('work survives a reload and a new sign-in in the same browser', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Close as false positive' }).click();
    await app.dialog('Close as false positive').getByRole('button', { name: 'Close alert' }).click();
    await expect(app.heading('AL-00051')).toContainText('Closed – false positive');
    await page.reload();
    await expect(app.heading('AL-00051')).toContainText('Closed – false positive');
    await app.logout();
    await app.open('officer', '/alerts');
    await expect(app.rangeLabel()).toHaveText(/of 107$/);
    const db = await app.readStorage<{ alerts: { id: string; status: string }[] }>(STORAGE_KEYS.db);
    expect(db?.alerts.find(a => a.id === 'AL-00051')?.status).toBe('closed_fp');
  });

  test('turning persistence off keeps changes in memory only', async ({ page, app }) => {
    await app.login('admin');
    await app.writeStorage(STORAGE_KEYS.settings, { minLatency: 0, maxLatency: 0, failureRate: 0, persist: false });
    await page.evaluate(k => localStorage.removeItem(k), STORAGE_KEYS.db);
    await page.goto('/alerts/AL-00051');
    await page.getByRole('button', { name: 'Assign to me' }).click();
    await expect(app.toast('Assignment updated')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Assign to me' })).toBeVisible();
  });

  test('every browser context starts from the same pristine dataset', async ({ page, app }) => {
    await app.open('analyst', '/alerts');
    await expect(app.rangeLabel()).toHaveText(/1–20 of 108/);
    await expect(app.rows().first()).toContainText('AL-00051');
  });
});

test.describe('Keyboard and accessibility basics', () => {
  test('sign-in works with the keyboard alone', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Work email').focus();
    await page.keyboard.type('mei.lin@riskguard.demo');
    await page.keyboard.press('Tab');
    await page.keyboard.type('demo123');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('table rows open with Enter and dialogs close with Escape', async ({ page, app }) => {
    await app.open('analyst', '/transactions');
    await app.rows().first().focus();
    await page.keyboard.press('Enter');
    await expect(app.dialog(/^Transaction T\d+/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(app.dialog(/^Transaction T\d+/)).toHaveCount(0);
  });

  test('confirmation dialogs focus their comment box', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('button', { name: 'Close (no action)' }).click();
    await expect(app.confirmDialog('Close (no action)').getByRole('textbox')).toBeFocused();
  });

  test('pages expose a single main landmark and a level-one heading', async ({ page, app }) => {
    await app.open('analyst', '/alerts');
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });
});
