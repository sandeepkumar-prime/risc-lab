import { readFileSync } from 'fs';
import { expect, STORAGE_KEYS, test, USERS } from './support/fixtures';

test.describe('Users & roles', () => {
  test('admins see every user with editable roles, except their own', async ({ page, app }) => {
    await app.open('admin', '/admin');
    await expect(app.heading('Administration')).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Administration sections' });
    for (const t of ['Users & roles', 'Audit trail', 'System & mock API']) await expect(tabs.getByRole('link', { name: t })).toBeVisible();
    await expect(page.locator('table').first().locator('tbody tr')).toHaveCount(8);
    await expect(page.getByRole('combobox', { name: 'Role for Priya Sharma' })).toBeEnabled();
    await expect(page.getByRole('combobox', { name: 'Role for Arjun Mehta' })).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: 'Active Arjun Mehta' })).toBeDisabled();
    await expect(page.getByRole('checkbox', { name: 'Active Tom Becker' })).not.toBeChecked();
    await expect(page.getByRole('heading', { name: 'Permission matrix' })).toBeVisible();
    await expect(page.getByText('Manage users')).toBeVisible();
  });

  test('compliance officers get a read-only view', async ({ page, app }) => {
    await app.open('officer', '/admin');
    await expect(page.getByText('You can view access assignments. Only administrators can change roles or deactivate users.')).toBeVisible();
    await expect(page.getByRole('combobox', { name: /^Role for / })).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Active Priya Sharma' })).toBeDisabled();
  });

  test('promoting a user changes what they can access', async ({ page, app }) => {
    await app.open('admin', '/admin');
    await page.getByRole('combobox', { name: 'Role for Priya Sharma' }).selectOption('investigator');
    await expect(app.toast('User updated')).toBeVisible();
    await app.logout();
    await app.login('analyst');
    await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Investigator');
    await expect(app.nav().getByRole('link', { name: 'SAR filings', exact: true })).toBeVisible();
  });

  test('deactivating a user needs confirmation and blocks their sign-in', async ({ page, app }) => {
    await app.open('admin', '/admin');
    const active = page.getByRole('checkbox', { name: 'Active Daniel Okafor' });
    await active.uncheck({ force: true });
    const dlg = app.confirmDialog('Deactivate Daniel Okafor?');
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(active).toBeChecked();
    await active.uncheck({ force: true });
    await app.confirmDialog('Deactivate Daniel Okafor?').getByRole('button', { name: 'Deactivate' }).click();
    await expect(app.toast('User updated')).toBeVisible();
    await expect(active).not.toBeChecked();
    await app.logout();
    await page.getByLabel('Work email').fill(USERS.analyst2.email);
    await page.getByLabel('Password').fill('demo123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(/deactivated/i);
  });

  test('reactivating a user restores access', async ({ page, app }) => {
    await app.open('admin', '/admin');
    await page.getByRole('checkbox', { name: 'Active Tom Becker' }).check({ force: true });
    await expect(app.toast('User updated')).toBeVisible();
    await app.logout();
    await app.login('inactive');
    await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Tom Becker');
  });
});

test.describe('Audit trail', () => {
  test('records sign-ins and business actions, newest first', async ({ page, app }) => {
    await app.open('admin', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Assign to me' }).click();
    await expect(app.toast('Assignment updated')).toBeVisible();
    await page.goto('/admin/audit');
    await expect(app.rows().first()).toContainText('Arjun Mehta');
    await expect(app.rows().first()).toContainText('AL-00051');
    await expect(page.getByRole('link', { name: 'AL-00051' }).first()).toBeVisible();
  });

  test('filters by user, record type and free text', async ({ page, app }) => {
    await app.open('admin', '/admin/audit');
    await page.getByRole('combobox', { name: 'User' }).selectOption('Mei Lin');
    const rows = app.rows();
    await expect(rows.first()).toContainText('Mei Lin');
    const texts = await rows.allTextContents();
    expect(texts.every(t => t.includes('Mei Lin'))).toBe(true);
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('combobox', { name: 'Record type' }).selectOption('sar');
    await expect(rows.first()).toContainText(/SAR-\d{5}/);
    await page.getByRole('button', { name: 'Clear' }).click();
    const box = page.getByRole('searchbox', { name: 'Search audit trail' });
    await box.fill('no-such-audit-entry');
    await box.press('Enter');
    await expect(page.getByText('No audit entries match')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export page' })).toBeDisabled();
  });

  test('exports the current page as CSV', async ({ page, app }) => {
    await app.open('admin', '/admin/audit');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export page' }).click()]);
    expect(download.suggestedFilename()).toBe('riskguard-audit-page1.csv');
    const lines = readFileSync((await download.path())!, 'utf8').trim().split('\n');
    expect(lines.length).toBeGreaterThan(1);
  });

  test('audit records link back to the affected entity', async ({ page, app }) => {
    await app.open('admin', '/admin/audit');
    await page.getByRole('combobox', { name: 'Record type' }).selectOption('case');
    await app.rows().first().getByRole('link').first().click();
    await expect(page).toHaveURL(/\/cases\/CS-\d{5}$/);
  });
});

test.describe('System & mock API', () => {
  test('shows dataset counts from the deterministic seed', async ({ page, app }) => {
    await app.open('admin', '/admin/system');
    const expected: [string, string][] = [['Customers', '140'], ['Transactions', '2,656'], ['Alerts', '249'], ['Cases', '55'], ['SARs', '29'], ['Watchlist entries', '180'], ['Screenings', '25'], ['Users', '8']];
    for (const [label, value] of expected) {
      await expect(page.locator('.kv-grid > div', { hasText: new RegExp(`^${label}`) })).toContainText(value);
    }
  });

  test('public data sources report live data when the APIs respond', async ({ page, app }) => {
    await app.open('admin', '/admin/system');
    await expect(page.getByText('47 countries')).toBeVisible();
    await expect(page.locator('.source-list li', { hasText: 'FX rates' })).toContainText('Live');
  });

  test('presets fill the latency and failure fields', async ({ page, app }) => {
    await app.open('admin', '/admin/system');
    await page.getByRole('button', { name: 'Slow network' }).click();
    await expect(page.getByLabel('Min latency (ms)')).toHaveValue('1200');
    await expect(page.getByLabel('Max latency (ms)')).toHaveValue('2500');
    await page.getByRole('button', { name: 'Flaky' }).click();
    await expect(page.getByText('Random failure rate: 25%')).toBeVisible();
    await page.getByRole('button', { name: 'Instant' }).click();
    await expect(page.getByText('Random failure rate: 0%')).toBeVisible();
  });

  test('rejects max latency below min latency', async ({ page, app }) => {
    await app.open('admin', '/admin/system');
    await page.getByLabel('Min latency (ms)').fill('900');
    await page.getByLabel('Max latency (ms)').fill('100');
    await expect(page.getByText('Max latency must be greater than or equal to min latency.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Apply settings' })).toBeDisabled();
  });

  test('applied settings are saved for the next session', async ({ page, app }) => {
    await app.open('admin', '/admin/system');
    await page.getByLabel('Min latency (ms)').fill('10');
    await page.getByLabel('Max latency (ms)').fill('20');
    await page.getByRole('button', { name: 'Apply settings' }).click();
    await expect(app.toast('Mock API updated')).toBeVisible();
    const s = await app.readStorage<{ minLatency: number; maxLatency: number; failureRate: number }>(STORAGE_KEYS.settings);
    expect(s).toEqual(expect.objectContaining({ minLatency: 10, maxLatency: 20, failureRate: 0 }));
  });

  test('reset discards all changes and reseeds', async ({ page, app }) => {
    await app.open('admin', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Assign to me' }).click();
    await expect(app.toast('Assignment updated')).toBeVisible();
    await page.goto('/admin/system');
    await page.getByRole('button', { name: 'Reset' }).click();
    await app.confirmDialog('Reset all demo data?').getByRole('button', { name: 'Reset and reload' }).click();
    await page.waitForLoadState('load');
    await page.goto('/alerts/AL-00051');
    await expect(page.getByRole('button', { name: 'Assign to me' })).toBeVisible();
  });
});

test.describe('System & mock API when public APIs are unreachable', () => {
  test.use({ publicApis: 'offline' });

  test('falls back to bundled countries and FX rates', async ({ page, app }) => {
    await app.open('admin', '/admin/system');
    await expect(page.getByText('45 countries')).toBeVisible();
    await expect(page.locator('.source-list li', { hasText: 'FX rates' })).toContainText('Fallback');
    await page.goto('/customers/C10001');
    await page.getByRole('tab', { name: /^Accounts/ }).click();
    await expect(page.getByText(/Converted at fallback FX rates/)).toBeVisible();
  });
});
