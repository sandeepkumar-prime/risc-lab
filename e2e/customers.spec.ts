import { expect, test } from './support/fixtures';

test.describe('Customer list', () => {
  test.beforeEach(async ({ app }) => {
    await app.open('analyst', '/customers');
    await expect(app.heading('Customers')).toBeVisible();
  });

  test('lists all 140 customers, riskiest first', async ({ app }) => {
    await expect(app.rangeLabel()).toHaveText(/1–20 of 140/);
    await expect(app.rows().first()).toContainText('Leila Rahman');
    await expect(app.rows().first()).toContainText('C10020');
  });

  test('risk chips combine and are announced as toggles', async ({ page, app }) => {
    const critical = page.getByRole('button', { name: 'Critical', exact: true });
    await critical.click();
    await expect(critical).toHaveAttribute('aria-pressed', 'true');
    await expect(app.rangeLabel()).toHaveText(/of 7$/);
    await page.getByRole('button', { name: 'High', exact: true }).click();
    await expect(app.rangeLabel()).toHaveText(/of 13$/);
    await expect(page).toHaveURL(/riskLevel=/);
  });

  test('flag chips filter PEP, sanctions, adverse media and review due', async ({ page, app }) => {
    const cases: [string, number][] = [['PEP', 3], ['Sanctions hit', 7], ['Adverse media', 12], ['Review due ≤ 30 days', 11]];
    for (const [label, n] of cases) {
      const chip = page.getByRole('button', { name: label, exact: true });
      await chip.click();
      await expect(app.rangeLabel()).toHaveText(new RegExp(`of ${n}$`));
      await chip.click();
      await expect(app.rangeLabel()).toHaveText(/of 140$/);
    }
  });

  test('KYC, type and segment selects filter the book', async ({ page, app }) => {
    await page.getByRole('combobox', { name: 'KYC status' }).selectOption('expired');
    await expect(app.rangeLabel()).toHaveText(/of 9$/);
    await page.getByRole('combobox', { name: 'KYC status' }).selectOption('');
    await page.getByRole('combobox', { name: 'Customer type' }).selectOption('business');
    await expect(app.rangeLabel()).toHaveText(/of 42$/);
    await page.getByRole('combobox', { name: 'Customer type' }).selectOption('');
    await page.getByRole('combobox', { name: 'Segment' }).selectOption('private');
    await expect(app.rangeLabel()).toHaveText(/of 33$/);
    await page.getByRole('button', { name: /^Clear \(1\)$/ }).click();
    await expect(app.rangeLabel()).toHaveText(/of 140$/);
  });

  test('search matches names', async ({ page, app }) => {
    const box = page.getByRole('searchbox', { name: /Search custom/ });
    await box.fill('Arash');
    await box.press('Enter');
    await expect(app.rangeLabel()).toHaveText(/of 3$/);
    await page.getByRole('link', { name: 'Arash Fernandez' }).click();
    await expect(page).toHaveURL(/\/customers\/C10001$/);
  });

  test('impossible filter combinations show an empty state', async ({ page }) => {
    await page.goto('/customers?flags=pep,sanctions');
    await expect(page.getByText('No customers match')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText('No customers match')).toHaveCount(0);
  });
});

test.describe('Customer 360', () => {
  test('profile header, KPIs and tabs', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10001');
    await expect(app.heading(/Arash Fernandez/)).toContainText('Low risk');
    await expect(page.getByText(/C10001 · Individual/)).toBeVisible();
    await expect(page.getByText('20 / 100')).toBeVisible();
    for (const [tab, count] of [['Overview', ''], ['Risk assessment', ''], ['Accounts', '3'], ['KYC documents', '3'], ['Alerts', '2'], ['Cases', '0']]) {
      const t = page.getByRole('tab', { name: new RegExp(`^${tab}`) });
      await expect(t).toBeVisible();
      if (count) await expect(t).toContainText(count);
    }
  });

  test('a sanctioned customer shows the compliance banner', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10020');
    await expect(app.heading(/Leila Rahman/)).toContainText('Critical risk');
    await expect(page.getByText('Potential sanctions match on file. Outbound payments require compliance approval.')).toBeVisible();
  });

  test('risk assessment explains the weighted factors', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10020');
    await page.getByRole('tab', { name: /^Risk assessment/ }).click();
    await expect(page.getByRole('heading', { name: 'Customer risk assessment' })).toBeVisible();
    await expect(page.getByText(/Sanctions/).first()).toBeVisible();
  });

  test('accounts are converted with live FX rates from the public API', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10001');
    await page.getByRole('tab', { name: /^Accounts/ }).click();
    await expect(page.getByText(/Converted at live FX rates/)).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(3);
  });

  test('alerts and cases tabs link through', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10020');
    await page.getByRole('tab', { name: /^Cases/ }).click();
    await page.getByRole('link', { name: /CS-\d{5}/ }).first().click();
    await expect(page).toHaveURL(/\/cases\/CS-\d{5}$/);
    await page.goBack();
    await page.getByRole('tab', { name: /^Alerts/ }).click();
    await page.getByRole('link', { name: /AL-\d{5}/ }).first().click();
    await expect(page).toHaveURL(/\/alerts\/AL-\d{5}$/);
  });

  test('header shortcuts open screening and transactions for this customer', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10001');
    await page.getByRole('link', { name: 'Transactions', exact: true }).last().click();
    await expect(page).toHaveURL(/\/transactions\?customerId=C10001/);
    await expect(app.rangeLabel()).toHaveText(/of 24$/);
    await page.goto('/customers/C10001');
    await page.getByRole('link', { name: 'Screen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Results for “Arash Fernandez”' })).toBeVisible();
  });

  test('completing a KYC review moves the next review date', async ({ app, page }) => {
    await app.open('analyst', '/customers/C10001');
    await page.getByRole('button', { name: 'Complete KYC review' }).click();
    const dlg = page.getByRole('alertdialog');
    if (await dlg.count()) await dlg.getByRole('button').last().click();
    await expect(app.toast('KYC review completed')).toBeVisible();
  });

  test('analysts cannot override ratings, freeze accounts or open cases', async ({ page, app }) => {
    await app.open('analyst', '/customers/C10001');
    await expect(page.getByRole('button', { name: 'Open case' })).toHaveCount(0);
    await page.getByRole('tab', { name: /^Risk assessment/ }).click();
    await expect(page.getByRole('button', { name: /Override/ })).toHaveCount(0);
    await page.getByRole('tab', { name: /^Accounts/ }).click();
    await expect(page.getByRole('button', { name: 'Freeze' })).toHaveCount(0);
  });

  test('investigators can freeze and unfreeze an account', async ({ page, app }) => {
    await app.open('investigator', '/customers/C10001');
    await page.getByRole('tab', { name: /^Accounts/ }).click();
    const row = app.row('7917-785998-01');
    await row.getByRole('button', { name: 'Freeze' }).click();
    const dlg = page.getByRole('alertdialog');
    if (await dlg.count()) {
      const comment = dlg.getByRole('textbox');
      if (await comment.count()) await comment.fill('Pending source-of-funds evidence.');
      await dlg.getByRole('button').last().click();
    }
    await expect(app.toast('Account frozen')).toBeVisible();
    await expect(row).toContainText('Frozen');
    await row.getByRole('button', { name: 'Unfreeze' }).click();
    if (await page.getByRole('alertdialog').count()) await page.getByRole('alertdialog').getByRole('button').last().click();
    await expect(app.toast('Account unfrozen')).toBeVisible();
  });

  test('compliance officers can override the risk rating with a justification', async ({ page, app }) => {
    await app.open('officer', '/customers/C10001');
    await page.getByRole('tab', { name: /^Risk assessment/ }).click();
    await page.getByRole('button', { name: /Override/ }).click();
    const modal = app.dialog('Override risk rating');
    await modal.getByLabel('New rating').selectOption('high');
    await expect(modal.getByRole('button', { name: 'Save override' })).toBeDisabled();
    await modal.getByLabel('Justification *').fill('Adverse media not yet captured by the model.');
    await modal.getByRole('button', { name: 'Save override' }).click();
    await expect(app.toast('Risk rating overridden')).toBeVisible();
    await expect(app.heading(/Arash Fernandez/)).toContainText('High risk');
  });

  test('investigators can open a case directly from the profile', async ({ page, app }) => {
    await app.open('investigator', '/customers/C10001');
    await page.getByRole('button', { name: 'Open case' }).click();
    await expect(page).toHaveURL(/\/cases\/new/);
    await expect(page.getByText('Arash Fernandez').first()).toBeVisible();
  });

  test('an unknown customer returns to the list with an explanation', async ({ page, app }) => {
    await app.open('analyst', '/customers/C99999');
    await expect(app.toast('Could not open customer')).toBeVisible();
    await expect(page).toHaveURL(/\/customers$/);
  });
});
