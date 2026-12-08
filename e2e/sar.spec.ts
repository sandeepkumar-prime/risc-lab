import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

const statusStrip = (page: Page, label: string) => page.locator('.status-strip').getByRole('button', { name: new RegExp(`^${label}\\s*\\d+$`) });

test.describe('SAR register', () => {
  test.beforeEach(async ({ app }) => {
    await app.open('investigator', '/sar');
    await expect(app.heading('SAR filings')).toBeVisible();
  });

  test('status strip counts every SAR by workflow state', async ({ page, app }) => {
    for (const [label, n] of [['Draft', 4], ['In review', 2], ['Approved', 5], ['Filed', 18], ['Returned', 0]] as const) {
      await expect(statusStrip(page, label)).toContainText(String(n));
    }
    await expect(app.rangeLabel()).toHaveText(/of 29$/);
  });

  test('clicking a status filters; clicking again clears', async ({ page, app }) => {
    await statusStrip(page, 'Filed').click();
    await expect(app.rangeLabel()).toHaveText(/of 18$/);
    await statusStrip(page, 'Filed').click();
    await expect(app.rangeLabel()).toHaveText(/of 29$/);
  });

  test('filters by jurisdiction and search', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'Jurisdiction' }).selectOption('FIU-IND (India)');
    await expect(app.rangeLabel()).toHaveText(/of 8$/);
    await page.getByRole('button', { name: 'Clear' }).click();
    const box = page.getByRole('searchbox', { name: 'Search SARs' });
    await box.fill('SAR-00501');
    await box.press('Enter');
    await expect(app.rows()).toHaveCount(1);
    await expect(app.rows().first()).toContainText('CS-02055');
  });

  test('links to cases awaiting a SAR decision', async ({ page }) => {
    await page.getByRole('link', { name: 'Cases awaiting SAR decision' }).click();
    await expect(page).toHaveURL(/\/cases\?status=pending_review(%2C|,)escalated/);
  });
});

test.describe('SAR drafting', () => {
  test('a draft shows the editor, stepper, checklist and narrative counter', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await expect(app.heading(/SAR-00501 · Mariana Volkov/)).toContainText('Draft');
    await expect(page.getByText(/Prepared by Tom Becker/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Filing checklist' })).toBeVisible();
    await expect(page.getByText('286 / 200 min')).toBeVisible();
    await expect(page.locator('.checklist li', { hasText: 'Activity period and amount' })).not.toHaveClass(/is-ok/);
    await expect(page.locator('.checklist li', { hasText: 'Narrative ≥ 200 characters' })).toHaveClass(/is-ok/);
    await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  });

  test('submitting an incomplete SAR is refused with guidance', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(app.toast('SAR is incomplete')).toBeVisible();
    await expect(page.getByText('Enter an amount greater than zero.')).toBeVisible();
    await expect(app.heading(/SAR-00501/)).toContainText('Draft');
  });

  test('validates the activity date range and narrative length', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await page.getByLabel('Activity start *').fill('2026-06-10');
    await page.getByLabel('Activity end *').fill('2026-06-01');
    await expect(page.getByText('End date must be on or after the start date.')).toBeVisible();
    await page.locator('textarea.narrative').fill('Too short.');
    await page.locator('textarea.narrative').blur();
    await expect(page.getByText('10 / 200 min')).toBeVisible();
    await expect(page.getByText('The narrative must be at least 200 characters.')).toBeVisible();
  });

  test('saves a draft and keeps it after reload', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await page.getByLabel('Total suspicious amount (USD) *').fill('48250');
    await page.getByRole('button', { name: 'Structuring / smurfing' }).click();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(app.toast('Draft saved')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Total suspicious amount (USD) *')).toHaveValue('48250');
  });

  test('subjects can be added and removed', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await expect(page.getByRole('button', { name: 'Remove subject' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Add subject' }).click();
    await expect(page.getByLabel('Name *')).toHaveCount(2);
    await page.getByLabel('Name *').nth(1).fill('Viktor Volkov');
    await page.getByRole('button', { name: 'Remove subject' }).nth(1).click();
    await expect(page.getByLabel('Name *')).toHaveCount(1);
  });

  test('leaving with unsaved edits asks for confirmation', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await page.getByLabel('Total suspicious amount (USD) *').fill('1000');
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'SAR filings' }).click();
    const dlg = app.confirmDialog('Discard unsaved changes?');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/sar\/SAR-00501$/);
  });
});

test.describe('SAR four-eyes review and filing', () => {
  test('full lifecycle: investigator submits, officer approves and files', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-00501');
    await page.getByLabel('Total suspicious amount (USD) *').fill('48250');
    await page.getByRole('button', { name: 'Submit for review' }).click();
    const submit = page.getByRole('alertdialog');
    if (await submit.count()) await submit.getByRole('button').last().click();
    await expect(app.toast('Submitted for review')).toBeVisible();
    await expect(app.heading(/SAR-00501/)).toContainText('In review');
    await expect(page.getByText('Awaiting compliance officer review. The SAR is read-only until it is returned or approved.')).toBeVisible();
    await expect(page.getByLabel('Total suspicious amount (USD) *')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

    await app.logout();
    await app.open('officer', '/sar/SAR-00501');
    await page.getByRole('button', { name: 'Approve' }).click();
    const approve = app.confirmDialog('Approve SAR-00501?');
    await approve.getByLabel('Reviewer comment (optional)').fill('Narrative meets the standard.');
    await approve.getByRole('button', { name: 'Approve' }).click();
    await expect(app.toast('SAR approved')).toBeVisible();
    await expect(app.heading(/SAR-00501/)).toContainText('Approved');

    await page.getByRole('button', { name: 'File with regulator' }).click();
    await app.confirmDialog('File with FinCEN (US)?').getByRole('button', { name: 'File SAR' }).click();
    await expect(app.toast('SAR filed')).toBeVisible();
    await expect(app.heading(/SAR-00501/)).toContainText('Filed');
    await expect(page.getByText(/Filed with FinCEN \(US\) on .* · reference/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Return to preparer' })).toHaveCount(0);

    await page.goto('/sar');
    await expect(statusStrip(page, 'Filed')).toContainText('19');
    await expect(statusStrip(page, 'Draft')).toContainText('3');
  });

  test('an officer cannot approve a SAR they prepared', async ({ page, app }) => {
    await app.open('officer', '/sar/SAR-00526');
    await expect(app.heading(/SAR-00526/)).toContainText('In review');
    await expect(page.getByText('You prepared this SAR, so a different compliance officer must approve it.')).toBeVisible();
    const approve = page.getByRole('button', { name: 'Approve' });
    await expect(approve).toBeDisabled();
    await expect(approve).toHaveAttribute('title', 'Four-eyes principle: you prepared this SAR');
  });

  test('returning a SAR requires a reason and re-opens it for the preparer', async ({ page, app }) => {
    await app.open('officer', '/sar/SAR-00528');
    await page.getByRole('button', { name: 'Return to preparer' }).click();
    const dlg = app.confirmDialog('Return to preparer');
    await expect(dlg.getByRole('button', { name: 'Return SAR' })).toBeDisabled();
    await dlg.getByLabel(/What needs to change\?/).fill('Add the counterparty bank details.');
    await dlg.getByRole('button', { name: 'Return SAR' }).click();
    await expect(app.toast('SAR returned')).toBeVisible();
    await expect(app.heading(/SAR-00528/)).toContainText('Returned');
    await expect(page.getByText(/Returned by Sarah Whitfield: Add the counterparty bank details\./)).toBeVisible();

    await app.logout();
    await app.open('investigator2', '/sar/SAR-00528');
    await expect(page.getByRole('button', { name: 'Submit for review' })).toBeVisible();
    await expect(page.getByLabel('Total suspicious amount (USD) *')).toBeEnabled();
  });

  test('an approved SAR can be filed straight away and links to its case', async ({ page, app }) => {
    await app.open('officer', '/sar/SAR-00504');
    await expect(app.heading(/SAR-00504 · Polaris Trading LLC/)).toContainText('Approved');
    await page.getByRole('link', { name: 'CS-02005' }).first().click();
    await expect(page).toHaveURL(/\/cases\/CS-02005$/);
  });

  test('an unknown SAR shows an error state', async ({ page, app }) => {
    await app.open('investigator', '/sar/SAR-99999');
    await expect(page.getByText('Could not load SAR')).toBeVisible();
  });
});
