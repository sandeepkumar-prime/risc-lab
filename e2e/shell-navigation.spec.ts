import { expect, Persona, STORAGE_KEYS, test } from './support/fixtures';

const ALL_LINKS = ['Dashboard', 'Alerts', 'Transactions', 'Screening', 'Cases', 'Customers', 'SAR filings', 'Detection rules', 'Administration'];

const VISIBLE: Record<Exclude<Persona, 'inactive' | 'analyst2' | 'investigator2'>, string[]> = {
  analyst: ['Dashboard', 'Alerts', 'Transactions', 'Screening', 'Cases', 'Customers'],
  investigator: ['Dashboard', 'Alerts', 'Transactions', 'Screening', 'Cases', 'Customers', 'SAR filings'],
  officer: ALL_LINKS,
  admin: ALL_LINKS,
};

test.describe('Role-based navigation', () => {
  for (const [persona, links] of Object.entries(VISIBLE) as [keyof typeof VISIBLE, string[]][]) {
    test(`${persona} sees exactly the permitted sidebar links`, async ({ app }) => {
      await app.login(persona);
      const nav = app.nav();
      for (const label of ALL_LINKS) {
        const link = nav.getByRole('link', { name: label, exact: true });
        if (links.includes(label)) await expect(link).toBeVisible();
        else await expect(link).toHaveCount(0);
      }
    });
  }

  const forbidden: [Persona, string][] = [
    ['analyst', '/sar'],
    ['analyst', '/rules'],
    ['analyst', '/admin/audit'],
    ['investigator', '/rules/R001'],
    ['investigator', '/admin'],
  ];
  for (const [persona, path] of forbidden) {
    test(`${persona} deep-linking to ${path} is redirected with an explanation`, async ({ page, app }) => {
      await app.open(persona, path);
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(app.toast('Access restricted')).toBeVisible();
    });
  }

  test('every sidebar link opens its page with the right heading and document title', async ({ page, app }) => {
    await app.login('admin');
    const expected: [string, RegExp, RegExp][] = [
      ['Alerts', /\/alerts/, /^Alerts$/],
      ['Transactions', /\/transactions/, /^Transactions$/],
      ['Screening', /\/screening/, /Sanctions & PEP screening/],
      ['Cases', /\/cases/, /^Cases$/],
      ['Customers', /\/customers/, /^Customers$/],
      ['SAR filings', /\/sar/, /SAR/],
      ['Detection rules', /\/rules/, /Detection rules/],
      ['Administration', /\/admin/, /Administration/],
      ['Dashboard', /\/dashboard/, /Good (morning|afternoon|evening), Arjun/],
    ];
    for (const [label, url, heading] of expected) {
      await app.nav().getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(url);
      await expect(app.heading(heading)).toBeVisible();
      await expect(page).toHaveTitle(/· RiskGuard$/);
    }
  });

  test('the active sidebar link is highlighted', async ({ page, app }) => {
    await app.open('analyst', '/customers');
    await expect(app.nav().getByRole('link', { name: 'Customers', exact: true })).toHaveClass(/active/);
    await expect(app.nav().getByRole('link', { name: 'Alerts', exact: true })).not.toHaveClass(/active/);
    await expect(page).toHaveTitle('Customers · RiskGuard');
  });

  test('unknown routes show a friendly not-found page', async ({ page, app }) => {
    await app.open('analyst', '/this/does/not/exist');
    await expect(page.getByText('Page not found')).toBeVisible();
    await expect(page).toHaveTitle('Not found · RiskGuard');
    await page.getByRole('link', { name: 'Back to dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('the root URL redirects to the dashboard', async ({ page, app }) => {
    await app.login('analyst');
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard/);
  });
});

test.describe('Top bar', () => {
  test('global search finds customers, alerts and cases and navigates to them', async ({ page, app }) => {
    await app.login('analyst');
    const search = page.getByRole('searchbox', { name: 'Global search' });
    await search.fill('Arash');
    await expect(page.getByText('Customers', { exact: true }).last()).toBeVisible();
    await page.getByRole('link', { name: /Arash Fernandez/ }).first().click();
    await expect(page).toHaveURL(/\/customers\/C10001/);
    await expect(app.heading(/Arash Fernandez/)).toBeVisible();
  });

  test('global search by ID jumps straight to a case', async ({ page, app }) => {
    await app.login('analyst');
    await page.getByRole('searchbox', { name: 'Global search' }).fill('CS-02051');
    await page.getByRole('link', { name: /CS-02051/ }).click();
    await expect(page).toHaveURL(/\/cases\/CS-02051/);
  });

  test('global search reports when nothing matches', async ({ page, app }) => {
    await app.login('analyst');
    await page.getByRole('searchbox', { name: 'Global search' }).fill('zzqqxx');
    await expect(page.getByText('No matches for “zzqqxx”')).toBeVisible();
  });

  test('notifications show unread items, open their target and can be marked read', async ({ page, app }) => {
    await app.login('analyst');
    const bell = page.getByRole('button', { name: 'Notifications' });
    await expect(bell).toContainText('5');
    await bell.click();
    await expect(page.getByText('Watchlist updated')).toBeVisible();
    await expect(page.getByText('Case awaiting review')).toHaveCount(2);
    await expect(page.getByText('Critical alert')).toHaveCount(3);
    await page.getByRole('button', { name: 'Mark all read' }).click();
    await expect(bell).not.toContainText('5');
    await page.getByRole('button', { name: /Case awaiting review/ }).first().click();
    await expect(page).toHaveURL(/\/cases\/CS-\d{5}/);
  });

  test('theme toggle switches to dark mode and is remembered', async ({ page, app }) => {
    await app.login('analyst');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(k => localStorage.getItem(k), STORAGE_KEYS.theme)).toBe('dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('account menu shows identity and shortcuts to my work', async ({ page, app }) => {
    await app.login('investigator');
    await page.getByRole('button', { name: 'Account menu' }).click();
    await expect(page.getByText('mei.lin@riskguard.demo')).toBeVisible();
    await page.getByRole('link', { name: 'My active cases' }).click();
    await expect(page).toHaveURL(/\/cases\?.*assignee=me/);
    await expect(page).toHaveURL(/status=active/);
  });

  test('sidebar can be collapsed and expanded', async ({ page, app }) => {
    await app.login('analyst');
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  });
});
