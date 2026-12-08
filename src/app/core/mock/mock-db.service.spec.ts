import { MockDbService } from './mock-db.service';

/** Persistence contract: localStorage key, debounce, flush on page hide and reset. */
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('MockDbService persistence', () => {
  const KEY = 'riskguard.mockdb';
  const SETTINGS = 'riskguard.mocksettings';

  beforeEach(() => {
    localStorage.removeItem(KEY);
    localStorage.setItem(SETTINGS, JSON.stringify({ minLatency: 0, maxLatency: 0, failureRate: 0, persist: true }));
  });

  afterEach(() => {
    localStorage.removeItem(KEY);
    localStorage.removeItem(SETTINGS);
  });

  it('debounces writes to localStorage', async () => {
    const db = new MockDbService();
    db.state.customers[0].name = 'Renamed Customer';
    db.save();
    expect(localStorage.getItem(KEY)).toBe(null);
    await wait(350);
    expect(JSON.parse(localStorage.getItem(KEY)!).customers[0].name).toBe('Renamed Customer');
  });

  it('flushes a pending write immediately', async () => {
    const db = new MockDbService();
    db.state.customers[0].name = 'Flushed Customer';
    db.save();
    db.flush();
    expect(JSON.parse(localStorage.getItem(KEY)!).customers[0].name).toBe('Flushed Customer');
    await wait(350);
  });

  it('flushes pending writes when the page is hidden (reload, tab close)', async () => {
    const db = new MockDbService();
    db.state.customers[0].name = 'Saved On Pagehide';
    db.save();
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(localStorage.getItem(KEY)!).customers[0].name).toBe('Saved On Pagehide');
    await wait(350);
  });

  it('restores persisted state in a new instance', async () => {
    const first = new MockDbService();
    first.state.customers[0].name = 'Survives Reload';
    first.save();
    first.flush();
    expect(new MockDbService().state.customers[0].name).toBe('Survives Reload');
  });

  it('reset discards persisted data and any pending write', async () => {
    const db = new MockDbService();
    db.state.customers[0].name = 'Should Be Discarded';
    db.save();
    db.reset();
    await wait(350);
    expect(localStorage.getItem(KEY)).toBe(null);
    expect(db.state.customers[0].name).not.toBe('Should Be Discarded');
  });

  it('does not write when persistence is off', async () => {
    const db = new MockDbService();
    db.updateSettings({ persist: false });
    db.save();
    await wait(350);
    db.flush();
    expect(localStorage.getItem(KEY)).toBe(null);
  });
});
