import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

interface Person {
  name: string;
  dob?: string;
  country?: string;
  email: string;
  phone?: string;
  address?: string;
}

async function fillIdentity(page: Page, p: Person): Promise<void> {
  await page.getByLabel('Full legal name *').fill(p.name);
  await page.getByLabel('Date of birth *').fill(p.dob ?? '1986-04-12');
  await page.getByLabel('Country of residence *').selectOption(p.country ?? 'US');
  await page.getByLabel('Email *').fill(p.email);
  await page.getByLabel('Phone *').fill(p.phone ?? '+1 415 555 0100');
  await page.getByLabel('Residential address *').fill(p.address ?? '500 Market Street, San Francisco, CA');
}

async function fillProfile(page: Page, opts: { pep?: boolean; cash?: boolean; volume?: string } = {}): Promise<void> {
  await page.getByLabel('Employer industry *').selectOption('Software');
  await page.getByLabel('Occupation *').selectOption('Software Engineer');
  if (opts.volume) await page.getByLabel('Expected monthly transaction volume (USD) *').fill(opts.volume);
  if (opts.pep) await page.getByRole('checkbox', { name: /Politically exposed person/ }).check();
  if (opts.cash) await page.getByRole('checkbox', { name: /Cash-intensive activity/ }).check();
}

async function fillDocuments(page: Page): Promise<void> {
  await page.getByRole('checkbox', { name: 'Passport or national ID' }).check();
  await page.getByRole('checkbox', { name: 'Proof of address (≤ 3 months)' }).check();
  await page.getByRole('checkbox', { name: /Customer consents to screening/ }).check();
}

const next = (page: Page) => page.getByRole('button', { name: 'Continue' }).click();

test.describe('Customer onboarding wizard', () => {
  test.beforeEach(async ({ app, page }) => {
    await app.open('analyst', '/customers');
    await page.getByRole('link', { name: 'Onboard customer' }).click();
    await expect(app.heading('Onboard a new customer')).toBeVisible();
  });

  test('shows four steps and a live preliminary risk panel', async ({ page }) => {
    for (const s of ['Identity', 'Business profile', 'Documents & account', 'Review']) {
      await expect(page.getByRole('button', { name: new RegExp(s) })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'Preliminary risk' })).toBeVisible();
    await expect(page.getByText('Standard due diligence.')).toBeVisible();
  });

  test('identity step validates every field', async ({ page }) => {
    await next(page);
    await expect(page.getByText('Enter 3–120 characters.')).toBeVisible();
    await expect(page.getByText('Date of birth is required.')).toBeVisible();
    await expect(page.getByText('Select a country.')).toBeVisible();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Enter a valid phone number (7–20 digits).')).toBeVisible();
    await expect(page.getByText('Enter a full address.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Who is the customer?' })).toBeVisible();
  });

  test('rejects minors and future dates of birth', async ({ page }) => {
    const minor = new Date();
    minor.setFullYear(minor.getFullYear() - 16);
    await page.getByLabel('Date of birth *').fill(minor.toISOString().slice(0, 10));
    await next(page);
    await expect(page.getByText('Customer must be at least 18 years old.')).toBeVisible();
  });

  test('detects an e-mail that already belongs to a customer', async ({ page }) => {
    await fillIdentity(page, { name: 'Arash Fernandez Jr', email: 'arash.fernandez@example.com' });
    await page.getByLabel('Phone *').click();
    await expect(page.getByText('A customer with this email already exists.')).toBeVisible();
    await next(page);
    await expect(page.getByRole('heading', { name: 'Who is the customer?' })).toBeVisible();
  });

  test('country list is loaded from the public countries API', async ({ page }) => {
    const options = page.getByLabel('Country of residence *').locator('option');
    await expect(options.filter({ hasText: 'Åland Islands' })).toHaveCount(1);
    await expect(options).toHaveCount(48);
  });

  test('switching to a business changes labels, fields and required documents', async ({ page }) => {
    await page.getByText('Business / legal entity').click();
    await expect(page.getByLabel('Registered company name *')).toBeVisible();
    await expect(page.getByLabel('Date of birth *')).toHaveCount(0);
    await expect(page.getByLabel('Country of incorporation *')).toBeVisible();
    await page.getByLabel('Registered company name *').fill('Harbourline Logistics Ltd');
    await page.getByLabel('Country of incorporation *').selectOption('GB');
    await page.getByLabel('Email *').fill('ops@harbourline.example');
    await page.getByLabel('Phone *').fill('+44 20 7946 0000');
    await page.getByLabel('Registered address *').fill('1 Canada Square, London E14 5AB');
    await next(page);
    await expect(page.getByLabel('Industry *')).toBeVisible();
    await expect(page.getByLabel('Occupation *')).toHaveCount(0);
    await expect(page.getByLabel('Segment *').locator('option')).toHaveText(['SME', 'Corporate / commercial']);
    await page.getByLabel('Industry *').selectOption('Logistics');
    await next(page);
    for (const d of ['Certificate of incorporation', 'Beneficial ownership (UBO) declaration', 'Recent bank statement']) {
      await expect(page.getByRole('checkbox', { name: d })).toBeVisible();
    }
    await expect(page.getByRole('checkbox', { name: 'Passport or national ID' })).toHaveCount(0);
  });

  test('documents step lists what is still missing and requires consent', async ({ page }) => {
    await fillIdentity(page, { name: 'Hannah Whitcombe', email: 'hannah.whitcombe@example.org' });
    await next(page);
    await fillProfile(page);
    await next(page);
    await page.getByRole('checkbox', { name: 'Passport or national ID' }).check();
    await next(page);
    await expect(page.getByText('All required documents must be collected: Proof of address (≤ 3 months).')).toBeVisible();
    await expect(page.getByText('Consent is required to proceed.')).toBeVisible();
  });

  test('declaring PEP status raises the preliminary risk to EDD', async ({ page }) => {
    await fillIdentity(page, { name: 'Hannah Whitcombe', email: 'hannah.whitcombe@example.org' });
    await next(page);
    await expect(page.getByText('Standard due diligence.')).toBeVisible();
    await page.getByRole('checkbox', { name: /Politically exposed person/ }).check();
    await expect(page.getByText('Enhanced due diligence will be required.')).toBeVisible();
  });

  test('back keeps entered data; review summarises everything', async ({ page }) => {
    await fillIdentity(page, { name: 'Hannah Whitcombe', email: 'hannah.whitcombe@example.org' });
    await next(page);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByLabel('Full legal name *')).toHaveValue('Hannah Whitcombe');
    await next(page);
    await fillProfile(page, { volume: '25000' });
    await next(page);
    await fillDocuments(page);
    await next(page);
    await expect(page.getByRole('heading', { name: 'Review & submit' })).toBeVisible();
    const review = page.locator('.review-grid');
    await expect(review).toContainText('Hannah Whitcombe');
    await expect(review).toContainText('hannah.whitcombe@example.org');
    await expect(review).toContainText('United States');
    await expect(review).toContainText('Software');
    await expect(review).toContainText('$25,000');
  });

  test('a clean applicant is approved and becomes customer C10141', async ({ page, app }) => {
    await fillIdentity(page, { name: 'Hannah Whitcombe', email: 'hannah.whitcombe@example.org' });
    await next(page);
    await fillProfile(page);
    await next(page);
    await fillDocuments(page);
    await next(page);
    await page.getByRole('button', { name: 'Screen & onboard' }).click();
    await expect(page.getByRole('heading', { name: 'Customer onboarded' })).toBeVisible();
    await expect(page.getByText('Hannah Whitcombe (C10141) passed screening and an account has been opened.')).toBeVisible();
    await page.getByRole('button', { name: /View customer profile/ }).click();
    await expect(page).toHaveURL(/\/customers\/C10141$/);
    await expect(app.heading(/Hannah Whitcombe/)).toBeVisible();
    await page.goto('/customers');
    await expect(app.rangeLabel()).toHaveText(/of 141$/);
  });

  test('a PEP applicant is opened with enhanced due diligence pending', async ({ page }) => {
    await fillIdentity(page, { name: 'Hannah Whitcombe', email: 'hannah.whitcombe@example.org' });
    await next(page);
    await fillProfile(page, { pep: true });
    await next(page);
    await fillDocuments(page);
    await next(page);
    await page.getByRole('button', { name: 'Screen & onboard' }).click();
    await expect(page.getByRole('heading', { name: 'Enhanced due diligence required' })).toBeVisible();
    await expect(page.getByText(/KYC remains pending until EDD is approved/)).toBeVisible();
  });

  test('a strong sanctions match blocks onboarding', async ({ page }) => {
    await fillIdentity(page, { name: 'Yusuf Hosseini', email: 'y.hosseini@example.org' });
    await next(page);
    await fillProfile(page);
    await next(page);
    await fillDocuments(page);
    await next(page);
    await page.getByRole('button', { name: 'Screen & onboard' }).click();
    await expect(page.getByRole('heading', { name: 'Onboarding blocked' })).toBeVisible();
    await expect(page.getByText(/returned a strong sanctions match/)).toBeVisible();
    await expect(page.getByText('Watchlist matches')).toBeVisible();
    await expect(page.getByText('OFAC SDN', { exact: false }).first()).toBeVisible();
  });

  test('"Onboard another" starts a fresh wizard', async ({ page }) => {
    await fillIdentity(page, { name: 'Hannah Whitcombe', email: 'hannah.whitcombe@example.org' });
    await next(page);
    await fillProfile(page);
    await next(page);
    await fillDocuments(page);
    await next(page);
    await page.getByRole('button', { name: 'Screen & onboard' }).click();
    await page.getByRole('button', { name: 'Onboard another' }).click();
    await expect(page.getByLabel('Full legal name *')).toHaveValue('');
  });

  test('leaving a dirty wizard asks for confirmation', async ({ page, app }) => {
    await page.getByLabel('Full legal name *').fill('Half Finished');
    await app.nav().getByRole('link', { name: 'Dashboard', exact: true }).click();
    const dlg = app.confirmDialog('Discard unsaved changes?');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('a pristine wizard can be left without a prompt', async ({ page, app }) => {
    await page.getByRole('link', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await expect(app.confirmDialog('Discard unsaved changes?')).toHaveCount(0);
  });
});
