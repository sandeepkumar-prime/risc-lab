import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('Mobile layout', () => {
  test('sign-in page fits the screen and works', async ({ page, app }) => {
    await page.goto('/login');
    await expectNoHorizontalScroll(page);
    await app.login('analyst');
  });

  test('sidebar is hidden behind a menu button', async ({ page, app }) => {
    await app.login('analyst');
    const alertsLink = app.nav().getByRole('link', { name: 'Alerts', exact: true });
    await expect(alertsLink).not.toBeInViewport();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(alertsLink).toBeInViewport();
    await alertsLink.click();
    await expect(page).toHaveURL(/\/alerts/);
    await expect(alertsLink).not.toBeInViewport();
  });

  for (const path of ['/dashboard', '/alerts', '/alerts/AL-00051', '/transactions', '/screening', '/cases', '/cases/CS-02051', '/customers', '/customers/C10001', '/customers/onboard', '/sar', '/sar/SAR-00501', '/rules', '/rules/R001', '/admin', '/admin/audit', '/admin/system']) {
    test(`${path} has no horizontal page scroll`, async ({ page, app }) => {
      await app.open('admin', path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoHorizontalScroll(page);
    });
  }

  test('alert triage is possible on a phone', async ({ page, app }) => {
    await app.open('analyst', '/alerts/AL-00051');
    await page.getByRole('button', { name: 'Close as false positive' }).click();
    await app.dialog('Close as false positive').getByRole('button', { name: 'Close alert' }).click();
    await expect(app.heading('AL-00051')).toContainText('Closed – false positive');
  });
});
