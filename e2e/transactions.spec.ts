import { readFileSync } from 'fs';
import { expect, test } from './support/fixtures';

test.describe('Transaction explorer', () => {
  test.beforeEach(async ({ app }) => {
    await app.open('analyst', '/transactions');
    await expect(app.heading('Transactions')).toBeVisible();
  });

  test('shows totals for the full ledger and 25 rows per page', async ({ page, app }) => {
    await expect(page.getByText('Matching transactions').locator('..')).toContainText('2,656');
    await expect(page.getByRole('button', { name: /Flagged by monitoring/ })).toContainText('522');
    await expect(page.getByText('Total inflow')).toBeVisible();
    await expect(page.getByText('Total outflow')).toBeVisible();
    await expect(page.getByText(/^Net /)).toBeVisible();
    await expect(app.rangeLabel()).toHaveText(/1–25 of 2,656/);
    await expect(app.rows()).toHaveCount(25);
    await expect(app.rows().first()).toContainText('T000466');
  });

  test('channel chips filter and combine', async ({ page, app }) => {
    const channels = page.getByRole('group', { name: 'Channels' });
    await channels.getByRole('button', { name: 'CASH', exact: true }).click();
    await expect(channels.getByRole('button', { name: 'CASH', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(app.rangeLabel()).toHaveText(/of 333$/);
    await channels.getByRole('button', { name: 'CRYPTO', exact: true }).click();
    await expect(app.rangeLabel()).toHaveText(/of 401$/);
    await channels.getByRole('button', { name: 'CASH', exact: true }).click();
    await expect(app.rangeLabel()).toHaveText(/of 68$/);
  });

  test('direction and monitoring-flag selects filter the ledger', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Direction' }).selectOption('in');
    await expect(app.rangeLabel()).toHaveText(/of 1,226$/);
    await page.getByRole('combobox', { name: 'Direction' }).selectOption('out');
    await expect(app.rangeLabel()).toHaveText(/of 1,430$/);
    await page.getByRole('combobox', { name: 'Direction' }).selectOption('');
    await page.getByRole('combobox', { name: 'Monitoring flag' }).selectOption('false');
    await expect(app.rangeLabel()).toHaveText(/of 2,134$/);
  });

  test('the flagged KPI card toggles a flagged-only view', async ({ page, app }) => {
    const card = page.getByRole('button', { name: /Flagged by monitoring/ });
    await card.click();
    await expect(page).toHaveURL(/flagged=true/);
    await expect(app.rangeLabel()).toHaveText(/of 522$/);
    await expect(card).toContainText('Showing flagged only');
    await card.click();
    await expect(app.rangeLabel()).toHaveText(/of 2,656$/);
  });

  test('advanced filters: amount range and counterparty country', async ({ page, app }) => {
    await page.getByRole('button', { name: /More filters/ }).click();
    await expect(page.getByRole('button', { name: /More filters/ })).toHaveAttribute('aria-expanded', 'true');
    await page.getByLabel('Min amount (USD)').fill('100000');
    await page.getByLabel('Min amount (USD)').press('Tab');
    await expect(app.rangeLabel()).toHaveText(/of 220$/);
    await page.getByLabel('Max amount (USD)').fill('500000');
    await page.getByLabel('Max amount (USD)').press('Tab');
    await expect(app.rangeLabel()).toHaveText(/of 218$/);
    await page.getByRole('button', { name: /^Clear \(2\)$/ }).click();
    await page.getByLabel('Counterparty country').selectOption('IR');
    await expect(app.rangeLabel()).toHaveText(/of 45$/);
  });

  test('quick date ranges narrow the period', async ({ page, app }) => {
    await page.getByRole('group', { name: 'Quick date ranges' }).getByRole('button', { name: 'Last 7 days' }).click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}/);
    const text = (await app.rangeLabel().textContent()) ?? '';
    const total = Number(text.split(' of ')[1].replace(/,/g, ''));
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(2656);
  });

  test('sorting by amount puts the largest transaction first', async ({ page, app }) => {
    await page.locator('th', { hasText: 'Amount' }).getByRole('button').click();
    await expect(page).toHaveURL(/sort=amount/);
    await expect(app.rows().first()).toContainText('T000959');
    await expect(app.rows().first()).toContainText('Cobalt Trading LLC');
  });

  test('clicking a row opens the transaction details', async ({ page, app }) => {
    await app.rows().first().click();
    const modal = app.dialog('Transaction T000466');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Lotus Holdings Ltd');
    await expect(modal).toContainText('Pacific Rim Traders');
    await expect(modal.getByText('Counterparty country')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
  });

  test('details link to screening the counterparty', async ({ page, app }) => {
    await page.goto('/transactions?flagged=true');
    await app.rows().first().click();
    const modal = app.dialog(/^Transaction T\d+/);
    await expect(modal).toContainText('Flagged by monitoring');
    await modal.getByRole('link', { name: 'Screen counterparty' }).click();
    await expect(page).toHaveURL(/\/screening\?name=/);
    await expect(page.getByRole('heading', { name: /Results for/ })).toBeVisible();
  });

  test('customer deep link scopes the ledger and can be cleared', async ({ page, app }) => {
    await page.goto('/transactions?customerId=C10001');
    await expect(page.getByText('Showing transactions for customer')).toBeVisible();
    await expect(app.rangeLabel()).toHaveText(/1–24 of 24/);
    await page.getByRole('button', { name: 'Show all customers' }).click();
    await expect(app.rangeLabel()).toHaveText(/of 2,656$/);
  });

  test('searching for nonsense shows an empty state with a reset', async ({ page }) => {
    const box = page.getByRole('searchbox', { name: 'Search transactions' });
    await box.fill('qqq-no-such-tx');
    await box.press('Enter');
    await expect(page.getByText('No transactions match')).toBeVisible();
    await expect(page.getByRole('button', { name: /Export/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText('No transactions match')).toHaveCount(0);
  });

  test('exports the current view as CSV', async ({ page, app }) => {
    await page.goto('/transactions?customerId=C10001');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/^transactions-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync((await download.path())!, 'utf8').trim().split('\n');
    expect(csv[0]).toBe('id,date,customerId,customerName,direction,channel,amount,currency,counterparty,counterpartyCountry,flagged,description');
    expect(csv.length).toBe(25);
    expect(csv.slice(1).every(l => l.includes('"C10001"'))).toBe(true);
    await expect(app.toast('Export ready')).toBeVisible();
  });
});
