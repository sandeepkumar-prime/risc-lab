import { expect, test } from './support/fixtures';

test.describe('Case list', () => {
  test('defaults to active cases in a table', async ({ page, app }) => {
    await app.open('investigator', '/cases');
    await expect(app.heading('Cases')).toBeVisible();
    await expect(app.rangeLabel()).toHaveText(/1–20 of 25/);
  });

  test('status filter covers every workflow state', async ({ page, app }) => {
    await app.open('investigator', '/cases');
    const status = page.getByRole('combobox', { name: 'Status' });
    const expected: [string, number][] = [['pending_review', 12], ['investigating', 6], ['escalated', 7], ['closed', 12], ['sar_filed', 18]];
    for (const [value, n] of expected) {
      await status.selectOption(value);
      await expect(app.rangeLabel()).toHaveText(new RegExp(`of ${n}$`));
    }
  });

  test('search by case ID finds a single case', async ({ page, app }) => {
    await app.open('investigator', '/cases?status=all');
    const box = page.getByRole('searchbox', { name: 'Search cases' });
    await box.fill('CS-02051');
    await box.press('Enter');
    await expect(app.rows()).toHaveCount(1);
    await app.rows().first().getByRole('link', { name: 'CS-02051' }).click();
    await expect(page).toHaveURL(/\/cases\/CS-02051$/);
  });

  test('board view groups cases into workflow columns', async ({ page, app }) => {
    await app.open('investigator', '/cases');
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Board' }).click();
    await expect(page).toHaveURL(/view=board/);
    for (const col of ['Pending review', 'Investigating', 'Escalated']) {
      await expect(page.getByText(col, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByRole('combobox', { name: 'Status' })).toHaveCount(0);
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' }).click();
    await expect(page.getByRole('combobox', { name: 'Status' })).toBeVisible();
  });

  test('analysts cannot open new cases from the list', async ({ page, app }) => {
    await app.open('analyst', '/cases');
    await expect(app.heading('Cases')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New case' })).toHaveCount(0);
  });
});

test.describe('Opening a case', () => {
  test('validates required fields before creating', async ({ page, app }) => {
    await app.open('investigator', '/cases/new');
    await expect(app.heading('Open a new case')).toBeVisible();
    await page.getByLabel('Title *').fill('short');
    await page.getByLabel('Summary of concern *').fill('too short');
    await page.getByRole('button', { name: 'Create case' }).click();
    await expect(page.getByText('Select the customer under investigation.')).toBeVisible();
    await expect(page.getByText('Title must be 8–120 characters.')).toBeVisible();
    await expect(page.getByText('Provide at least 20 characters describing the concern.')).toBeVisible();
    await expect(page).toHaveURL(/\/cases\/new$/);
  });

  test('creates a case for a customer with linked open alerts', async ({ page, app }) => {
    await app.open('investigator', '/cases');
    await page.getByRole('link', { name: 'New case' }).click();
    await page.getByPlaceholder('Search by name or customer ID…').fill('C10063');
    await page.getByRole('button', { name: /James Rossi/ }).click();
    await expect(page.getByText('C10063', { exact: false }).first()).toBeVisible();
    await page.getByRole('checkbox', { name: /AL-00051/ }).check();
    await expect(page.getByText(/Link open alerts \(1 selected/)).toBeVisible();
    await page.getByLabel('Title *').fill('Repeated large cash deposits');
    await page.getByLabel('Case type').selectOption('aml');
    await page.getByLabel('Priority').selectOption('high');
    await page.getByLabel('Investigator').selectOption('U004');
    await page.getByLabel('Summary of concern *').fill('Customer deposited cash above reporting thresholds on several occasions.');
    await page.getByRole('button', { name: 'Create case' }).click();
    await expect(page).toHaveURL(/\/cases\/CS-02056$/);
    await expect(app.toast('Case created')).toBeVisible();
    await expect(app.heading('CS-02056')).toBeVisible();
    await expect(page.getByText('Repeated large cash deposits').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /AL-00051/ })).toBeVisible();
  });

  test('warns before discarding a half-filled form', async ({ page, app }) => {
    await app.open('investigator', '/cases/new');
    await page.getByLabel('Title *').fill('Something worth keeping');
    await app.nav().getByRole('link', { name: 'Alerts', exact: true }).click();
    const dlg = app.confirmDialog('Discard unsaved changes?');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/cases\/new$/);
    await expect(page.getByLabel('Title *')).toHaveValue('Something worth keeping');
    await app.nav().getByRole('link', { name: 'Alerts', exact: true }).click();
    await app.confirmDialog('Discard unsaved changes?').getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(/\/alerts/);
  });
});

test.describe('Case investigation workflow', () => {
  test('shows the case header, stepper, tabs and subject', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await expect(app.heading('CS-02051')).toContainText('Investigating');
    for (const tab of ['Overview', 'Transactions', 'Notes', 'Evidence', 'Timeline']) {
      await expect(page.getByRole('tab', { name: new RegExp(tab) })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Subject' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Regulatory filing' })).toBeVisible();
    await expect(page.getByText('No suspicious activity report has been drafted for this case.')).toBeVisible();
  });

  test('investigator submits for QA review; officer escalates; status and timeline update', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('button', { name: 'Submit for QA review' }).click();
    const dlg = app.confirmDialog('Submit for QA review');
    await dlg.getByLabel(/Comment/).fill('Evidence pack complete.');
    await dlg.getByRole('button', { name: 'Submit for QA review' }).click();
    await expect(app.toast('Case updated')).toBeVisible();
    await expect(app.heading('CS-02051')).toContainText('Pending review');

    await app.logout();
    await app.open('officer', '/cases/CS-02051');
    await page.getByRole('button', { name: 'Escalate for SAR' }).click();
    await app.confirmDialog('Escalate for SAR').getByRole('button', { name: 'Escalate for SAR' }).click();
    await expect(app.heading('CS-02051')).toContainText('Escalated');
    await page.getByRole('tab', { name: /Timeline/ }).click();
    await expect(page.getByText(/Evidence pack complete\./)).toBeVisible();
  });

  test('closing requires a comment', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('button', { name: 'Close (no action)' }).click();
    const dlg = app.confirmDialog('Close (no action)');
    const confirm = dlg.getByRole('button', { name: 'Close (no action)' });
    await expect(confirm).toBeDisabled();
    await dlg.getByLabel(/Comment/).fill('No suspicious pattern after review.');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(app.heading('CS-02051')).toContainText('Closed');
    await expect(page.getByRole('button', { name: 'Submit for QA review' })).toHaveCount(0);
  });

  test('cancelling a transition changes nothing', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('button', { name: 'Submit for QA review' }).click();
    await app.confirmDialog('Submit for QA review').getByRole('button', { name: 'Cancel' }).click();
    await expect(app.heading('CS-02051')).toContainText('Investigating');
  });

  test('QA decisions are locked for investigators (four-eyes)', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02053');
    await expect(app.heading('CS-02053')).toContainText('Pending review');
    for (const label of ['Return to investigator', 'Escalate for SAR', 'Approve closure']) {
      const btn = page.getByRole('button', { name: label });
      await expect(btn).toBeDisabled();
      await expect(btn).toHaveAttribute('title', /Requires/);
    }
  });

  test('officer returns a case to the investigator with a mandatory comment', async ({ page, app }) => {
    await app.open('officer', '/cases/CS-02053');
    await page.getByRole('button', { name: 'Return to investigator' }).click();
    const dlg = app.confirmDialog('Return to investigator');
    await dlg.getByLabel(/Comment/).fill('Please add source-of-funds evidence.');
    await dlg.getByRole('button', { name: 'Return to investigator' }).click();
    await expect(app.heading('CS-02053')).toContainText('Investigating');
  });

  test('notes are added to the case', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('tab', { name: /Notes/ }).click();
    await page.getByRole('textbox').last().fill('Requested bank statements from the customer.');
    await page.getByRole('button', { name: 'Add note' }).click();
    await expect(page.getByText('Requested bank statements from the customer.')).toBeVisible();
  });

  test('evidence can be uploaded and removed', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('tab', { name: /Evidence/ }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'bank-statement-march.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
    await expect(app.toast('Evidence uploaded')).toBeVisible();
    await expect(page.getByText('bank-statement-march.pdf').first()).toBeVisible();
    await page.getByRole('button', { name: 'Remove bank-statement-march.pdf' }).click();
    const confirm = page.getByRole('alertdialog');
    if (await confirm.count()) await confirm.getByRole('button').last().click();
    await expect(page.getByRole('button', { name: 'Remove bank-statement-march.pdf' })).toHaveCount(0);
  });

  test('rejects evidence over 10 MB', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('tab', { name: /Evidence/ }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'huge-export.zip', mimeType: 'application/zip', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
    await expect(app.toast('File too large')).toBeVisible();
  });

  test('reassigns the investigator and changes priority', async ({ page, app }) => {
    await app.open('officer', '/cases/CS-02051');
    await page.getByLabel('Investigator').selectOption('U005');
    await expect(app.toast(/updated|assigned/i)).toBeVisible();
    await page.getByLabel('Priority').selectOption('critical');
    await page.reload();
    await expect(page.getByLabel('Investigator')).toHaveValue('U005');
    await expect(page.getByLabel('Priority')).toHaveValue('critical');
  });

  test('drafting a SAR from a case opens the new draft', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02051');
    await page.getByRole('button', { name: 'Draft SAR' }).click();
    await expect(page).toHaveURL(/\/sar\/SAR-\d{5}$/);
    await expect(app.toast('SAR draft created')).toBeVisible();
  });

  test('a case with a SAR links to the filing', async ({ page, app }) => {
    await app.open('investigator', '/cases/CS-02005');
    await page.getByRole('link', { name: 'SAR-00504' }).click();
    await expect(page).toHaveURL(/\/sar\/SAR-00504$/);
  });

  test('analysts see the SAR ID but cannot open it', async ({ page, app }) => {
    await app.open('analyst', '/cases/CS-02005');
    await expect(page.getByText('SAR-00504')).toBeVisible();
    await expect(page.getByRole('link', { name: 'SAR-00504' })).toHaveCount(0);
  });

  test('an unknown case shows an error state', async ({ page, app }) => {
    await app.open('analyst', '/cases/CS-99999');
    await expect(page.getByText('Could not load case')).toBeVisible();
  });
});
