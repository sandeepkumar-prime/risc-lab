import { expect, STORAGE_KEYS, test, USERS } from './support/fixtures';

test.describe('Authentication', () => {
  test('unauthenticated visitors are sent to the sign-in page with a return URL', async ({ page }) => {
    await page.goto('/cases?status=escalated');
    await expect(page).toHaveURL(/\/login\?returnUrl=/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(decodeURIComponent(new URL(page.url()).searchParams.get('returnUrl') ?? '')).toBe('/cases?status=escalated');
  });

  test('offers one-click personas for each role', async ({ page }) => {
    await page.goto('/login');
    for (const u of [USERS.analyst, USERS.investigator, USERS.officer, USERS.admin]) {
      await expect(page.getByRole('button', { name: new RegExp(`${u.name}.*${u.role}`) })).toBeVisible();
    }
  });

  test('signs in with e-mail and password and lands on the dashboard', async ({ page, app }) => {
    await app.login('analyst');
    await expect(app.heading(/Priya/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Priya Sharma');
    await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('L1 Analyst');
  });

  test('a persona button signs in with one click', async ({ page, app }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Mei Lin/ }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(app.heading(/Mei/)).toBeVisible();
  });

  test('returns to the originally requested page after sign-in', async ({ page, app }) => {
    await page.goto('/alerts/AL-00051');
    await app.login('analyst', /\/alerts\/AL-00051/);
    await expect(app.heading('AL-00051')).toBeVisible();
  });

  test('rejects a wrong password with an inline error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Work email').fill(USERS.analyst.email);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Invalid email or password.');
    await expect(page).toHaveURL(/\/login/);
  });

  test('rejects an unknown user with the same generic error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Work email').fill('nobody@riskguard.demo');
    await page.getByLabel('Password').fill('demo123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Invalid email or password.');
  });

  test('blocks a deactivated account', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Work email').fill(USERS.inactive.email);
    await page.getByLabel('Password').fill('demo123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(/deactivated/i);
    await expect(page).toHaveURL(/\/login/);
  });

  test('validates the form before calling the API', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Work email').fill('not-an-email');
    await page.getByLabel('Password').fill('123');
    await page.getByLabel('Work email').focus();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Password must be at least 6 characters.')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('the session survives a full page reload', async ({ page, app }) => {
    await app.login('officer');
    await page.goto('/cases');
    await page.reload();
    await expect(page).toHaveURL(/\/cases/);
    await expect(app.heading('Cases')).toBeVisible();
    const session = await app.readStorage<{ token: string; user: { id: string } }>(STORAGE_KEYS.session);
    expect(session?.user.id).toBe('U007');
    expect(session?.token).toMatch(/^mock-token\.U007\./);
  });

  test('an expired session forces sign-in again', async ({ page, app }) => {
    await app.login('analyst');
    await page.evaluate(key => {
      const s = JSON.parse(localStorage.getItem(key)!);
      s.expiresAt = '2000-01-01T00:00:00.000Z';
      localStorage.setItem(key, JSON.stringify(s));
    }, STORAGE_KEYS.session);
    await page.goto('/alerts');
    await expect(page).toHaveURL(/\/login/);
  });

  test('a token the API rejects ends the session and explains why', async ({ page, app }) => {
    await app.login('analyst');
    await page.evaluate(key => {
      const s = JSON.parse(localStorage.getItem(key)!);
      s.token = 'mock-token.U999.0';
      localStorage.setItem(key, JSON.stringify(s));
    }, STORAGE_KEYS.session);
    await page.goto('/alerts');
    await expect(page).toHaveURL(/\/login\?.*expired=1/);
    await expect(page.getByText('Your session expired. Please sign in again.')).toBeVisible();
  });

  test('signing out clears the session and protects the app again', async ({ page, app }) => {
    await app.login('investigator');
    await app.logout();
    expect(await app.readStorage(STORAGE_KEYS.session)).toBeNull();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('an already signed-in user visiting /login is sent onwards', async ({ page, app }) => {
    await app.login('analyst');
    await page.goto('/login');
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
