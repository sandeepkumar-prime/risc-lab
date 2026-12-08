import { expect, test } from './support/fixtures';

test.describe('Detection rule library', () => {
  test('lists all ten rules with summary KPIs', async ({ page, app }) => {
    await app.open('officer', '/rules');
    await expect(app.heading('Detection rules')).toBeVisible();
    await expect(app.rows()).toHaveCount(10);
    await expect(page.locator('.stat-card', { hasText: 'Active rules' })).toContainText('8 / 10');
    for (const label of ['Alerts (30 days)', 'Avg. false-positive rate', 'Noisiest rule']) {
      await expect(page.getByText(label)).toBeVisible();
    }
    await expect(page.getByRole('checkbox', { name: 'Enable TM-GEO-02' })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Enable TM-VEL-02' })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Enable TM-CASH-01' })).toBeChecked();
  });

  test('enabling a rule versions it', async ({ page, app }) => {
    await app.open('officer', '/rules');
    await page.getByRole('checkbox', { name: 'Enable TM-VEL-02' }).check({ force: true });
    await expect(app.toast('Rule enabled')).toBeVisible();
    await expect(page.locator('.toasts')).toContainText('TM-VEL-02 saved as v2');
    await expect(page.locator('.stat-card', { hasText: 'Active rules' })).toContainText('9 / 10');
  });

  test('disabling a rule needs explicit confirmation; cancelling keeps it on', async ({ page, app }) => {
    await app.open('officer', '/rules');
    const toggle = page.getByRole('checkbox', { name: 'Enable TM-CASH-01' });
    await toggle.uncheck({ force: true });
    const dlg = app.confirmDialog('Disable TM-CASH-01?');
    await expect(dlg).toContainText('Regulators expect documented justification');
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toggle).toBeChecked();
    await toggle.uncheck({ force: true });
    await app.confirmDialog('Disable TM-CASH-01?').getByRole('button', { name: 'Disable rule' }).click();
    await expect(app.toast('Rule disabled')).toBeVisible();
    await expect(toggle).not.toBeChecked();
  });
});

test.describe('Rule editor', () => {
  test('shows thresholds, definition and an empty backtest', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await expect(app.heading('TM-CASH-01 · Large cash transaction')).toBeVisible();
    await expect(page.getByText(/^Version 1 · last changed/)).toBeVisible();
    await expect(page.getByLabel('Cash threshold').first()).toBeVisible();
    await expect(page.getByText('Range 1,000–100,000 USD')).toBeVisible();
    await expect(page.getByText('No backtest yet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish v2' })).toBeDisabled();
  });

  test('out-of-range thresholds are rejected and block publishing', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await page.getByRole('spinbutton').first().fill('500');
    await expect(page.getByText('Must be between 1,000 and 100,000.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish v2' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Run backtest' })).toBeDisabled();
  });

  test('backtesting compares current and proposed thresholds without changing the rule', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await page.getByRole('spinbutton').first().fill('1000');
    await expect(page.getByText('Current 10,000 → proposed 1,000')).toBeVisible();
    await page.getByRole('combobox', { name: 'Lookback period' }).selectOption({ label: 'Last 90 days' });
    await page.getByRole('button', { name: 'Run backtest' }).click();
    const alertsRow = page.locator('table tbody tr', { hasText: 'Alerts' }).first();
    await expect(alertsRow).toContainText('68');
    await expect(alertsRow).toContainText('111');
    await expect(page.getByText(/transactions evaluated/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sample alerts (proposed)' })).toBeVisible();
    await expect(page.getByText(/^Version 1 ·/)).toBeVisible();
  });

  test('publishing creates a new version', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await page.getByRole('spinbutton').first().fill('12000');
    await page.getByRole('button', { name: 'Publish v2' }).click();
    const dlg = page.getByRole('alertdialog');
    if (await dlg.count()) {
      const comment = dlg.getByRole('textbox');
      if (await comment.count()) await comment.fill('Align with updated CTR guidance.');
      await dlg.getByRole('button').last().click();
    }
    await expect(app.toast('Rule published')).toBeVisible();
    await expect(page.locator('.toasts')).toContainText('TM-CASH-01 is now v2');
    await expect(page.getByText(/^Version 2 · last changed .* by Sarah Whitfield/)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('spinbutton').first()).toHaveValue('12000');
  });

  test('discard reverts unsaved threshold changes', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await page.getByRole('spinbutton').first().fill('20000');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByRole('spinbutton').first()).toHaveValue('10000');
  });

  test('navigating away with unsaved changes asks first', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await page.getByRole('spinbutton').first().fill('20000');
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Detection rules' }).click();
    await app.confirmDialog('Discard unsaved changes?').getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(/\/rules$/);
  });

  test('"View alerts" opens the queue filtered by rule code', async ({ page, app }) => {
    await app.open('officer', '/rules/R001');
    await page.getByRole('link', { name: 'View alerts' }).click();
    await expect(page).toHaveURL(/\/alerts\?q=TM-CASH-01/);
  });

  test('multi-parameter rules render every threshold', async ({ page, app }) => {
    await app.open('admin', '/rules/R002');
    for (const label of ['Reporting threshold', 'Band below threshold', 'Minimum deposits', 'Window']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('spinbutton')).toHaveCount(4);
  });
});
