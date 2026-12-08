import { expect, test } from './support/fixtures';

const nameInput = 'Full name of a person or entity…';

test.describe('Name screening', () => {
  test.beforeEach(async ({ app }) => {
    await app.open('analyst', '/screening');
    await expect(app.heading('Sanctions & PEP screening')).toBeVisible();
  });

  test('starts with an explanatory empty state and section tabs', async ({ page }) => {
    await expect(page.getByText('Screen a customer, counterparty or beneficiary')).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Screening sections' });
    for (const t of ['Screen a name', 'Screening history', 'Watchlists']) await expect(tabs.getByRole('link', { name: t })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent screenings' })).toBeVisible();
  });

  test('requires at least two characters', async ({ page }) => {
    await page.getByPlaceholder(nameInput).fill('Y');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await expect(page.getByText('Enter at least 2 characters.')).toBeVisible();
  });

  test('an exact listed name is a strong match ranked first', async ({ page }) => {
    await page.getByPlaceholder(nameInput).fill('Yusuf Silva');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Results for “Yusuf Silva”' })).toBeVisible();
    await expect(page.getByText(/SCR-09026 · 3 potential matches · top score 100/)).toBeVisible();
    await expect(page.getByText('Strong potential match. Do not proceed')).toBeVisible();
    const first = page.locator('.hits button[aria-expanded]').first();
    await expect(first).toContainText('100');
    await expect(first).toContainText('Yusuf Silva');
    await expect(first).toContainText('PEP');
  });

  test('word order does not matter', async ({ page }) => {
    await page.getByPlaceholder(nameInput).fill('Silva Yusuf');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await expect(page.getByText(/top score 100/)).toBeVisible();
  });

  test('expanding a hit shows the list record', async ({ page }) => {
    await page.getByPlaceholder(nameInput).fill('Yusuf Silva');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    const hit = page.locator('.hits button[aria-expanded]').first();
    await hit.click();
    await expect(hit).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('List entry ID')).toBeVisible();
    await expect(page.getByText('WL0003')).toBeVisible();
    await hit.click();
    await expect(page.getByText('List entry ID')).toHaveCount(0);
  });

  test('an unlisted name is cleared automatically', async ({ page }) => {
    await page.getByPlaceholder(nameInput).fill('Zzyzx Quorble');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await expect(page.getByText('No matches above 85%. Screening has been recorded as cleared.')).toBeVisible();
    await expect(page.getByText('No potential matches')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm true match' })).toHaveCount(0);
  });

  test('restricting to OFAC excludes PEP matches', async ({ page }) => {
    for (const s of ['UN Consolidated', 'EU Sanctions', 'UK HMT', 'PEP']) await page.getByRole('button', { name: s, exact: true }).click();
    await expect(page.getByRole('button', { name: 'OFAC SDN', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'PEP', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.getByPlaceholder(nameInput).fill('Yusuf Silva');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await expect(page.getByText(/1 potential match · top score 86/)).toBeVisible();
    await expect(page.locator('.hits')).toContainText('Yusuf Hosseini');
    await expect(page.locator('.hits')).not.toContainText('PEP');
  });

  test('deselecting every list is flagged', async ({ page }) => {
    for (const s of ['OFAC SDN', 'UN Consolidated', 'EU Sanctions', 'UK HMT', 'PEP']) await page.getByRole('button', { name: s, exact: true }).click();
    await expect(page.getByText('Select at least one list.')).toBeVisible();
  });

  test('confirming a true match requires a rationale and records the decision', async ({ page, app }) => {
    await page.getByPlaceholder(nameInput).fill('Yusuf Silva');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm true match' }).click();
    const dlg = app.confirmDialog('Confirm true match');
    await expect(dlg.getByRole('button', { name: 'Confirm true match' })).toBeDisabled();
    await dlg.getByLabel(/Rationale/).fill('DOB and nationality match the PEP record.');
    await dlg.getByRole('button', { name: 'Confirm true match' }).click();
    await expect(app.toast('Decision recorded')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm true match' })).toHaveCount(0);
    await expect(page.getByText('True match').first()).toBeVisible();
  });

  test('escalating does not require a rationale', async ({ page, app }) => {
    await page.getByPlaceholder(nameInput).fill('Yusuf Silva');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await page.getByRole('button', { name: 'Escalate', exact: true }).click();
    await app.confirmDialog('Escalate for review').getByRole('button', { name: 'Escalate for review' }).click();
    await expect(app.toast('Decision recorded')).toBeVisible();
  });

  test('example chips run a screening', async ({ page }) => {
    const chip = page.locator('.examples button').first();
    const text = (await chip.textContent())!.trim();
    await chip.click();
    await expect(page.getByRole('heading', { name: `Results for “${text}”` })).toBeVisible();
  });

  test('deep link with ?name= screens immediately', async ({ page }) => {
    await page.goto('/screening?name=Leila%20Rahman');
    await expect(page.getByRole('heading', { name: 'Results for “Leila Rahman”' })).toBeVisible();
    await expect(page.getByText(/4 potential matches · top score 100/)).toBeVisible();
  });

  test('reset clears the form and results', async ({ page }) => {
    await page.getByPlaceholder(nameInput).fill('Yusuf Silva');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await page.getByRole('button', { name: 'Reset form' }).click();
    await expect(page.getByPlaceholder(nameInput)).toHaveValue('');
  });

  test('country list comes from the public countries API', async ({ page }) => {
    await expect(page.getByLabel('Country (boosts same-country matches)').locator('option', { hasText: 'Åland Islands' })).toHaveCount(1);
  });
});

test.describe('Screening history', () => {
  test('lists seeded runs and filters by decision', async ({ page, app }) => {
    await app.open('analyst', '/screening/history');
    await expect(app.rangeLabel()).toHaveText(/1–20 of 25/);
    const decision = page.getByRole('combobox', { name: 'Decision' });
    for (const [value, n] of [['pending', 11], ['cleared', 9], ['true_match', 4], ['escalated', 1]] as const) {
      await decision.selectOption(value);
      await expect(app.rangeLabel()).toHaveText(new RegExp(`of ${n}$`));
    }
  });

  test('a new screening appears at the top of history', async ({ page, app }) => {
    await app.open('analyst', '/screening');
    await page.getByPlaceholder(nameInput).fill('Zzyzx Quorble');
    await page.getByRole('button', { name: 'Screen', exact: true }).click();
    await expect(page.getByText(/SCR-09026/)).toBeVisible();
    await page.getByRole('navigation', { name: 'Screening sections' }).getByRole('link', { name: 'Screening history' }).click();
    await expect(app.rangeLabel()).toHaveText(/of 26$/);
    await expect(app.rows().first()).toContainText('Zzyzx Quorble');
  });

  test('opening a pending run lets you record a decision', async ({ page, app }) => {
    await app.open('analyst', '/screening/history?decision=pending');
    await app.rows().first().click();
    const modal = app.dialog(/^Screening SCR-/);
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'No match' }).click();
    const dlg = app.confirmDialog('Clear as no match');
    await expect(dlg.getByRole('button', { name: 'Clear as no match' })).toBeDisabled();
    await dlg.getByLabel(/Rationale/).fill('Different date of birth.');
    await dlg.getByRole('button', { name: 'Clear as no match' }).click();
    await expect(app.toast('Decision recorded')).toBeVisible();
    await expect(app.rangeLabel()).toHaveText(/of 10$/);
  });

  test('search finds runs by screened name', async ({ page, app }) => {
    await app.open('analyst', '/screening/history');
    const box = page.getByRole('searchbox', { name: 'Search screenings' });
    await box.fill('zz-nothing-zz');
    await box.press('Enter');
    await expect(page.getByText('No screenings found')).toBeVisible();
  });
});

test.describe('Watchlists', () => {
  test('browses all 180 list entries and filters by source', async ({ page, app }) => {
    await app.open('analyst', '/screening/watchlists');
    await expect(app.rangeLabel()).toHaveText(/of 180$/);
    for (const [source, n] of [['PEP', 47], ['OFAC SDN', 56], ['UN Consolidated', 25], ['EU Sanctions', 29], ['UK HMT', 23]] as const) {
      const card = page.getByRole('button', { name: new RegExp(`^${source}`) });
      await card.click();
      await expect(app.rangeLabel()).toHaveText(new RegExp(`of ${n}$`));
      await card.click();
      await expect(app.rangeLabel()).toHaveText(/of 180$/);
    }
  });

  test('filters by party type and searches aliases', async ({ page, app }) => {
    await app.open('analyst', '/screening/watchlists');
    await page.getByRole('combobox', { name: 'Type' }).selectOption('entity');
    await expect(app.rangeLabel()).toHaveText(/of 39$/);
    await page.getByRole('combobox', { name: 'Type' }).selectOption('');
    await page.getByRole('searchbox', { name: 'Search watchlist' }).fill('Lebedev');
    await expect(app.rangeLabel()).toHaveText(/of 4$/);
    await expect(app.row('Aisha Lebedev')).toBeVisible();
  });

  test('"Test" screens a listed name', async ({ page, app }) => {
    await app.open('analyst', '/screening/watchlists');
    await page.getByRole('searchbox', { name: 'Search watchlist' }).fill('Yusuf Silva');
    await app.row('Yusuf Silva').getByRole('link', { name: 'Test' }).click();
    await expect(page.getByRole('heading', { name: 'Results for “Yusuf Silva”' })).toBeVisible();
  });
});
