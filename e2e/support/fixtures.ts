import { test as base, expect, Locator, Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';

export { expect };

export const PASSWORD = 'demo123';

/** Seeded personas. Names, roles and e-mails are part of the migration contract. */
export const USERS = {
  analyst: { id: 'U001', name: 'Priya Sharma', email: 'priya.sharma@riskguard.demo', role: 'L1 Analyst' },
  analyst2: { id: 'U002', name: 'Daniel Okafor', email: 'daniel.okafor@riskguard.demo', role: 'L1 Analyst' },
  investigator: { id: 'U004', name: 'Mei Lin', email: 'mei.lin@riskguard.demo', role: 'Investigator' },
  investigator2: { id: 'U005', name: 'Carlos Mendes', email: 'carlos.mendes@riskguard.demo', role: 'Investigator' },
  inactive: { id: 'U006', name: 'Tom Becker', email: 'tom.becker@riskguard.demo', role: 'Investigator' },
  officer: { id: 'U007', name: 'Sarah Whitfield', email: 'sarah.whitfield@riskguard.demo', role: 'Compliance Officer' },
  admin: { id: 'U008', name: 'Arjun Mehta', email: 'arjun.mehta@riskguard.demo', role: 'Administrator' },
} as const;
export type Persona = keyof typeof USERS;

export const STORAGE_KEYS = {
  db: 'riskguard.mockdb',
  settings: 'riskguard.mocksettings',
  session: 'riskguard.session',
  theme: 'riskguard.theme',
} as const;

const FIXTURES = join(__dirname, '..', 'fixtures');
export const COUNTRIES_URL = 'https://cdn.jsdelivr.net/npm/world-countries@5/countries.json';
export const FX_URL = 'https://open.er-api.com/v6/latest/USD';

export type PublicApiMode = 'fixture' | 'offline';

export interface Options {
  /** `fixture` serves recorded responses for the public APIs, `offline` makes them fail. */
  publicApis: PublicApiMode;
  /** Opt out of the automatic "no uncaught errors" assertion for tests that inject faults. */
  allowConsoleErrors: boolean;
}

export class App {
  constructor(readonly page: Page) {}

  /** Signs in through the login form, exactly as a user would. */
  async login(persona: Persona, landing: string | RegExp = /\/dashboard/): Promise<void> {
    const u = USERS[persona];
    if (!/\/login/.test(this.page.url())) await this.page.goto('/login');
    await this.page.getByLabel('Work email').fill(u.email);
    await this.page.getByLabel('Password').fill(PASSWORD);
    await this.page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(this.page).toHaveURL(landing);
    await expect(this.page.getByRole('button', { name: 'Account menu' })).toBeVisible();
  }

  /** Signs in, then deep-links to `path`. */
  async open(persona: Persona, path: string): Promise<void> {
    await this.login(persona);
    await this.page.goto(path);
  }

  async logout(): Promise<void> {
    await this.page.getByRole('button', { name: 'Account menu' }).click();
    await this.page.getByRole('button', { name: 'Sign out' }).click();
    await expect(this.page).toHaveURL(/\/login/);
  }

  heading(name: string | RegExp): Locator {
    return this.page.getByRole('heading', { level: 1, name });
  }

  nav(): Locator {
    return this.page.getByRole('navigation', { name: 'Main' });
  }

  /** Toasts are rendered in a polite live region; match by any visible text. */
  toast(text: string | RegExp): Locator {
    return this.page.locator('.toasts').getByText(text).first();
  }

  dialog(name: string | RegExp): Locator {
    return this.page.getByRole('dialog', { name });
  }

  confirmDialog(name: string | RegExp): Locator {
    return this.page.getByRole('alertdialog', { name });
  }

  /** Data rows of the first table on the page (header row excluded). */
  rows(scope: Locator | Page = this.page): Locator {
    return scope.locator('table tbody tr');
  }

  row(text: string | RegExp): Locator {
    return this.page.locator('table tbody tr').filter({ hasText: text });
  }

  /** The "a–b of n" range label rendered by every paginated list. */
  rangeLabel(): Locator {
    return this.page.getByText(/^\s*\d+–\d+ of [\d,]+\s*$/).first();
  }

  async readStorage<T = unknown>(key: string): Promise<T | null> {
    return this.page.evaluate(k => {
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : null;
    }, key);
  }

  async writeStorage(key: string, value: unknown): Promise<void> {
    await this.page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [key, value] as const);
  }
}

export const test = base.extend<Options & { app: App }>({
  publicApis: ['fixture', { option: true }],
  allowConsoleErrors: [false, { option: true }],

  page: async ({ page, publicApis, allowConsoleErrors }, use, testInfo) => {
    if (publicApis === 'fixture') {
      await page.route(COUNTRIES_URL, r => r.fulfill({ contentType: 'application/json', body: readFileSync(join(FIXTURES, 'countries.json'), 'utf8') }));
      await page.route(FX_URL, r => r.fulfill({ contentType: 'application/json', body: readFileSync(join(FIXTURES, 'fx-latest-usd.json'), 'utf8') }));
    } else {
      await page.route(COUNTRIES_URL, r => r.abort('internetdisconnected'));
      await page.route(FX_URL, r => r.abort('internetdisconnected'));
    }

    // Zero mock latency and no random faults, unless a test has already chosen settings.
    await page.addInitScript(key => {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify({ minLatency: 0, maxLatency: 0, failureRate: 0, persist: true }));
      }
    }, STORAGE_KEYS.settings);

    const errors: string[] = [];
    page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
    page.on('console', m => {
      if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push(`console: ${m.text()}`);
    });

    await use(page);

    if (!allowConsoleErrors && testInfo.status === testInfo.expectedStatus) {
      expect(errors, 'the app must not throw or log errors during normal use').toEqual([]);
    }
  },

  app: async ({ page }, use) => {
    await use(new App(page));
  },
});
