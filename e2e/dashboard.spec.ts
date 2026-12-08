import { expect, test } from './support/fixtures';

test.describe('Dashboard', () => {
  test.beforeEach(async ({ app }) => {
    await app.login('analyst');
  });

  test('greets the signed-in user by first name', async ({ app }) => {
    await expect(app.heading(/^Good (morning|afternoon|evening), Priya$/)).toBeVisible();
  });

  test('shows the headline KPIs from the seeded dataset', async ({ page }) => {
    const kpi = (label: string) => page.getByRole('link', { name: new RegExp(label) });
    await expect(kpi('Open alerts')).toContainText('108');
    await expect(kpi('Active cases')).toContainText('25');
    await expect(kpi('High-risk customers')).toContainText('13');
    await expect(kpi('SARs filed')).toContainText('18');
  });

  test('renders every analytics panel', async ({ page }) => {
    for (const title of ['Alert volume', 'Customer risk', 'Alerts by scenario', 'Case pipeline', 'Top rules (30 days)', 'SLA at risk', 'Recent activity']) {
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
    }
  });

  test('customer risk distribution matches the seed', async ({ page }) => {
    const panel = page.locator('section, article, div.card').filter({ has: page.getByRole('heading', { name: 'Customer risk' }) }).last();
    await expect(panel).toContainText('140');
    for (const [label, n] of [['Low', 99], ['Medium', 28], ['High', 6], ['Critical', 7]] as const) {
      await expect(panel.getByText(label, { exact: true })).toBeVisible();
      await expect(panel).toContainText(String(n));
    }
  });

  test('case pipeline counts each workflow stage', async ({ page }) => {
    const panel = page.locator('section, article, div.card').filter({ has: page.getByRole('heading', { name: 'Case pipeline' }) }).last();
    for (const [label, n] of [['Pending review', 12], ['Investigating', 6], ['Escalated', 7], ['Closed', 12]] as const) {
      await expect(panel.getByText(label, { exact: true })).toBeVisible();
      await expect(panel).toContainText(String(n));
    }
  });

  test('the open-alerts KPI drills into the filtered alert queue', async ({ page, app }) => {
    await page.getByRole('link', { name: /Open alerts/ }).click();
    await expect(page).toHaveURL(/\/alerts\?status=open/);
    await expect(app.rangeLabel()).toHaveText(/1–20 of 108/);
  });

  test('the high-risk KPI drills into customers filtered to high and critical', async ({ page, app }) => {
    await page.getByRole('link', { name: /High-risk customers/ }).click();
    await expect(page).toHaveURL(/\/customers\?riskLevel=high(%2C|,)critical/);
    await expect(app.rangeLabel()).toHaveText(/of 13$/);
  });

  test('"My queue" opens my open alerts', async ({ page, app }) => {
    await page.getByRole('link', { name: 'My queue' }).click();
    await expect(page).toHaveURL(/assignee=me/);
    await expect(app.rangeLabel()).toHaveText(/of 14$/);
  });

  test('SLA panel links to the alert queue sorted by due date', async ({ page }) => {
    await page.getByRole('link', { name: 'View all' }).first().click();
    await expect(page).toHaveURL(/sort=dueAt/);
    await expect(page).toHaveURL(/dir=asc/);
  });

  test('refresh reloads without losing data', async ({ page }) => {
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByRole('link', { name: /Open alerts/ })).toContainText('108');
  });

  test('analysts see rule codes as plain text, officers as links to the rule editor', async ({ page, app }) => {
    const topRules = page.locator('section, div.card').filter({ has: page.getByRole('heading', { name: 'Top rules (30 days)' }) }).last();
    await expect(topRules.getByText('TM-CASH-01')).toBeVisible();
    await expect(topRules.getByRole('link', { name: 'TM-CASH-01' })).toHaveCount(0);
    await app.logout();
    await app.login('officer');
    const officerRules = page.locator('section, div.card').filter({ has: page.getByRole('heading', { name: 'Top rules (30 days)' }) }).last();
    await officerRules.getByRole('link', { name: 'TM-CASH-01' }).click();
    await expect(page).toHaveURL(/\/rules\/R\d{3}/);
  });
});
