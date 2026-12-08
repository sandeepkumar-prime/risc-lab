import { expect, test } from './support/fixtures';

test.describe('Alert queue', () => {
  test.beforeEach(async ({ app }) => {
    await app.open('analyst', '/alerts');
    await expect(app.heading('Alerts')).toBeVisible();
  });

  test('defaults to open alerts, 20 per page, newest first', async ({ page, app }) => {
    await expect(page.getByRole('combobox', { name: 'Status' })).toHaveValue('open');
    await expect(app.rangeLabel()).toHaveText(/1–20 of 108/);
    await expect(app.rows()).toHaveCount(20);
    await expect(app.rows().first()).toContainText('AL-00051');
  });

  test('filters by priority and reflects the filter in the URL', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Priority' }).selectOption('critical');
    await expect(page).toHaveURL(/priority=critical/);
    await expect(app.rangeLabel()).toHaveText(/of 53$/);
    await page.getByRole('combobox', { name: 'Priority' }).selectOption('medium');
    await expect(app.rangeLabel()).toHaveText(/1–8 of 8/);
  });

  test('filters by scenario', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Scenario' }).selectOption({ label: 'Structuring' });
    await expect(app.rangeLabel()).toHaveText(/1–7 of 7/);
  });

  test('filters by assignee: me and unassigned', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Assignee' }).selectOption('me');
    await expect(app.rangeLabel()).toHaveText(/of 14$/);
    await page.getByRole('combobox', { name: 'Assignee' }).selectOption('unassigned');
    await expect(app.rangeLabel()).toHaveText(/of 17$/);
  });

  test('status "All statuses" includes closed and escalated alerts', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Status' }).selectOption('all');
    await expect(app.rangeLabel()).toHaveText(/of 249$/);
    await page.getByRole('combobox', { name: 'Status' }).selectOption('escalated');
    await expect(app.rangeLabel()).toHaveText(/of 23$/);
    await page.getByRole('combobox', { name: 'Status' }).selectOption('closed_fp');
    await expect(app.rangeLabel()).toHaveText(/of 85$/);
  });

  test('free-text search narrows results and can be cleared', async ({ page, app }) => {
    const box = page.getByRole('searchbox', { name: 'Search alerts' });
    await box.fill('AL-00051');
    await box.press('Enter');
    await expect(app.rows()).toHaveCount(1);
    await expect(app.rows().first()).toContainText('James Rossi');
    await page.getByRole('button', { name: /^Clear \(\d\)$/ }).click();
    await expect(app.rangeLabel()).toHaveText(/of 108$/);
  });

  test('shows an empty state when nothing matches', async ({ page }) => {
    const box = page.getByRole('searchbox', { name: 'Search alerts' });
    await box.fill('no-such-alert-xyz');
    await box.press('Enter');
    await expect(page.getByText('No alerts match these filters')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText('No alerts match these filters')).toHaveCount(0);
  });

  test('sorting by a column header updates order and URL', async ({ page, app }) => {
    await page.goto('/alerts?sort=amount&dir=desc');
    await expect(app.rows().first()).toContainText('AL-00084');
    await expect(app.rows().nth(1)).toContainText('AL-00085');
    const header = page.locator('th', { hasText: 'Amount' });
    await expect(header).toHaveAttribute('aria-sort', 'descending');
    await header.getByRole('button', { name: 'Amount' }).click();
    await expect(page).toHaveURL(/dir=asc/);
    await expect(header).toHaveAttribute('aria-sort', 'ascending');
    await expect(app.rows().first()).not.toContainText('AL-00084');
  });

  test('paginates forwards and backwards and changes page size', async ({ page, app }) => {
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(app.rangeLabel()).toHaveText(/21–40 of 108/);
    await expect(page).toHaveURL(/page=2/);
    await page.getByRole('button', { name: 'Previous page' }).click();
    await expect(app.rangeLabel()).toHaveText(/1–20 of 108/);
    await page.getByRole('combobox', { name: 'Rows per page' }).selectOption('50');
    await expect(app.rangeLabel()).toHaveText(/1–50 of 108/);
    await expect(app.rows()).toHaveCount(50);
  });

  test('filters survive a reload because they live in the URL', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Priority' }).selectOption('high');
    await page.getByRole('button', { name: 'Next page' }).click();
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Priority' })).toHaveValue('high');
    await expect(app.rangeLabel()).toHaveText(/21–40 of 47/);
  });

  test('bulk-assigns selected alerts to an analyst', async ({ page, app }) => {
    await page.getByRole('checkbox', { name: 'Select AL-00051' }).check();
    await page.getByRole('checkbox', { name: 'Select AL-00084' }).check();
    await expect(page.getByText('2 selected')).toBeVisible();
    await page.getByRole('button', { name: 'Assign…' }).click();
    const modal = app.dialog('Assign selected alerts');
    await modal.getByRole('combobox', { name: 'Assignee' }).selectOption('U003');
    await modal.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(app.toast(/assigned|Assignment/i)).toBeVisible();
    await page.getByRole('combobox', { name: 'Assignee' }).first().selectOption('U003');
    await expect(app.row('AL-00051')).toBeVisible();
    await expect(app.row('AL-00084')).toBeVisible();
  });

  test('select-all selects only open alerts on the current page', async ({ page }) => {
    await page.getByRole('checkbox', { name: 'Select all open alerts' }).check();
    await expect(page.getByText('20 selected')).toBeVisible();
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await expect(page.getByText(/\d+ selected/)).toHaveCount(0);
  });

  test('clicking an alert ID opens its detail page', async ({ page, app }) => {
    await page.getByRole('link', { name: 'AL-00051', exact: true }).click();
    await expect(page).toHaveURL(/\/alerts\/AL-00051$/);
    await expect(app.heading('AL-00051')).toBeVisible();
  });
});

test.describe('Alert investigation', () => {
  test('shows why the alert fired, the customer and the triggering activity', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await expect(app.heading('AL-00051')).toContainText('New');
    await expect(page.getByText('Large cash transaction · James Rossi')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Why this alert fired' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Customer' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Transactions/ })).toContainText('1');
    await page.getByRole('tab', { name: /Transactions/ }).click();
    await expect(page.locator('table tbody tr')).toHaveCount(1);
    await page.getByRole('tab', { name: /History/ }).click();
    await expect(page.getByRole('tab', { name: /History/ })).toHaveAttribute('aria-selected', 'true');
  });

  test('breadcrumb returns to the queue', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Alerts' }).click();
    await expect(page).toHaveURL(/\/alerts$/);
  });

  test('"Assign to me" takes ownership', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Assign to me' }).click();
    await expect(app.toast('Assignment updated')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assign to me' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Assignee' })).toHaveValue('U001');
  });

  test('reassigns through the assignment panel', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('combobox', { name: 'Assignee' }).selectOption('U002');
    await expect(app.toast('Assignment updated')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Assignee' })).toHaveValue('U002');
  });

  test('closing as false positive requires a reason and locks the alert', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Close as false positive' }).click();
    const modal = app.dialog('Close as false positive');
    await expect(modal.getByLabel('Disposition reason *')).toBeVisible();
    await modal.getByPlaceholder(/Explain what you reviewed/).fill('Verified payroll deposit; documented source of funds.');
    await modal.getByRole('button', { name: 'Close alert' }).click();
    await expect(app.toast('Alert closed')).toBeVisible();
    await expect(app.heading('AL-00051')).toContainText('Closed – false positive');
    await expect(page.getByRole('button', { name: 'Close as false positive' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Assignee' })).toBeDisabled();
    await page.getByRole('tab', { name: /History/ }).click();
    await expect(page.getByText(/false positive/i).first()).toBeVisible();
  });

  test('closing as true positive uses its own reason list', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Close as true positive' }).click();
    const modal = app.dialog('Close as true positive');
    const fpModalReasons = await modal.getByLabel('Disposition reason *').locator('option').allTextContents();
    expect(fpModalReasons.length).toBeGreaterThan(0);
    await modal.getByRole('button', { name: 'Close alert' }).click();
    await expect(app.heading('AL-00051')).toContainText('Closed – true positive');
  });

  test('cancelling the close dialog leaves the alert open', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Close as false positive' }).click();
    await app.dialog('Close as false positive').getByRole('button', { name: 'Cancel' }).click();
    await expect(app.dialog('Close as false positive')).toHaveCount(0);
    await expect(app.heading('AL-00051')).toContainText('New');
  });

  test('escalating to a new case creates it and navigates there', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Escalate to case' }).click();
    const modal = app.dialog('Escalate to investigation');
    await expect(modal.getByRole('button', { name: 'Escalate', exact: true })).toBeEnabled();
    await modal.getByLabel('Case title *').fill('Cash deposits above threshold – James Rossi');
    await modal.getByRole('button', { name: 'Escalate', exact: true }).click();
    await expect(page).toHaveURL(/\/cases\/CS-02056$/);
    await expect(app.toast('Alert escalated')).toBeVisible();
    await expect(app.heading('CS-02056')).toBeVisible();
    await expect(page.getByText('Cash deposits above threshold – James Rossi').first()).toBeVisible();
    await page.goto('/alerts/AL-00051');
    await expect(app.heading('AL-00051')).toContainText('Escalated');
    await expect(page.getByRole('link', { name: 'Open case CS-02056' })).toBeVisible();
  });

  test('the escalate button is disabled until a case title is entered', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Escalate to case' }).click();
    const modal = app.dialog('Escalate to investigation');
    await modal.getByLabel('Case title *').fill('   ');
    await expect(modal.getByRole('button', { name: 'Escalate', exact: true })).toBeDisabled();
  });

  test('analyst notes are saved and listed', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('tab', { name: /Notes/ }).click();
    await expect(page.getByText('No notes yet')).toBeVisible();
    await page.getByRole('textbox').last().fill('Called branch: deposit relates to sale of vehicle.');
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.getByText('Called branch: deposit relates to sale of vehicle.')).toBeVisible();
    await expect(page.getByRole('tab', { name: /Notes/ })).toContainText('1');
    await page.reload();
    await page.getByRole('tab', { name: /Notes/ }).click();
    await expect(page.getByText('Called branch: deposit relates to sale of vehicle.')).toBeVisible();
  });

  test('an escalated alert links to its case and offers no triage actions', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00007');
    await expect(app.heading('AL-00007')).toContainText('Escalated');
    await expect(page.getByRole('button', { name: 'Escalate to case' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Open case CS-02001' }).click();
    await expect(page).toHaveURL(/\/cases\/CS-02001$/);
  });

  test('an unknown alert shows a recoverable error state', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-99999');
    await expect(page.getByText('Could not load alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});
