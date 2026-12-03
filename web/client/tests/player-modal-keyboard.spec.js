/**
 * Keyboard-shortcut tests for PlayerModal (jersey caret fix — PR coverage gate).
 *
 * Covers the four onKeyDown branches added in the jersey caret regression fix:
 *   1. Enter on #pm-number  → triggers handleSave (submits the form)
 *   2. Escape on #pm-number → triggers onClose  (dismisses the modal)
 *   3. Enter on #pm-name   → triggers handleSave (submits the form)
 *   4. Escape on #pm-name  → triggers onClose  (dismisses the modal)
 *
 * Run from web/client/:
 *   npx playwright test tests/player-modal-keyboard.spec.js --browser=chromium
 *
 * Or against any URL:
 *   BASE_URL=http://localhost:4328 npx playwright test --browser=chromium tests/player-modal-keyboard.spec.js
 *
 * All API calls are intercepted — no running Express server or real data required.
 */

// @ts-check
const { test, expect } = require('@playwright/test');

const BASE_URL = process.env.BASE_URL || 'http://localhost:4328';

const MOCK_TEAMS = JSON.stringify([{ id: 1, name: 'Test Team' }]);
const MOCK_VIDEOS = JSON.stringify([]);
const MOCK_EVENT_TYPES = JSON.stringify([]);
const MOCK_COMPETITIONS = JSON.stringify([]);

// A saved player returned by POST /api/players so the modal closes cleanly.
const SAVED_PLAYER = JSON.stringify({
  id: 99,
  name: 'Test Player',
  number: 7,
  position: 'F',
  team_id: 1,
});

test.describe('PlayerModal — onKeyDown branches', () => {
  test.beforeEach(async ({ page }) => {
    // Suppress video.js errors from stub — irrelevant to modal tests.
    await page.addInitScript(() => {
      HTMLVideoElement.prototype.play = function () {
        return Promise.resolve();
      };
    });

    // Mock all API endpoints consumed by App, VideoReview and PlayerManagement.
    await page.route('**/api/teams**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_TEAMS })
    );
    await page.route('**/api/videos**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_VIDEOS })
    );
    await page.route('**/api/event-types**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_EVENT_TYPES })
    );
    await page.route('**/api/competitions**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_COMPETITIONS })
    );
    await page.route('**/api/events**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    );
    // Start with an empty player list; fulfilled later after the POST succeeds.
    await page.route('**/api/players**', (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: SAVED_PLAYER,
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    // Load the app and switch to the Players tab.
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    // App auto-selects the first team; wait for the tab strip to render.
    await page.waitForSelector('button:has-text("Players")', { timeout: 8000 });
    await page.click('button:has-text("Players")');
    // Wait for the "+ Add Player" button to appear.
    await page.waitForSelector('button:has-text("+ Add Player")', { timeout: 6000 });
  });

  // ─── helper: open Add Player modal ────────────────────────────────────────
  async function openModal(page) {
    await page.click('button:has-text("+ Add Player")');
    // Modal overlay must appear.
    await page.waitForSelector('.modal-overlay', { timeout: 4000 });
    // Number input gets auto-focus (50 ms timeout in useEffect).
    await page.waitForTimeout(100);
  }

  // ─── Branch 1: Enter on #pm-number ────────────────────────────────────────
  test('Enter on number input submits the form (handleSave)', async ({ page }) => {
    await openModal(page);

    // Fill name so validation passes (number is optional).
    await page.fill('#pm-name', 'Test Player');
    await page.fill('#pm-number', '7');

    // Track whether the POST request was made.
    let saveRequested = false;
    page.on('request', (req) => {
      if (req.url().includes('/api/players') && req.method() === 'POST') {
        saveRequested = true;
      }
    });

    // Press Enter from the number input (it has focus from useEffect).
    await page.focus('#pm-number');
    await page.keyboard.press('Enter');

    // Give the async handleSave a moment to complete.
    await page.waitForTimeout(400);

    // Modal must be dismissed (overlay gone).
    const overlay = await page.$('.modal-overlay');
    expect(overlay).toBeNull();

    // The save API call must have fired.
    expect(saveRequested).toBe(true);
  });

  // ─── Branch 2: Escape on #pm-number ───────────────────────────────────────
  test('Escape on number input dismisses the modal (onClose)', async ({ page }) => {
    await openModal(page);

    // Escape from the number input — no name required, just close.
    await page.focus('#pm-number');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Modal overlay must be gone.
    const overlay = await page.$('.modal-overlay');
    expect(overlay).toBeNull();
  });

  // ─── Branch 3: Enter on #pm-name ──────────────────────────────────────────
  test('Enter on name input submits the form (handleSave)', async ({ page }) => {
    await openModal(page);

    // Fill name via the name input itself.
    await page.fill('#pm-name', 'Test Player');

    let saveRequested = false;
    page.on('request', (req) => {
      if (req.url().includes('/api/players') && req.method() === 'POST') {
        saveRequested = true;
      }
    });

    // Press Enter from the name input.
    await page.focus('#pm-name');
    await page.keyboard.press('Enter');

    await page.waitForTimeout(400);

    // Modal must be dismissed.
    const overlay = await page.$('.modal-overlay');
    expect(overlay).toBeNull();

    // Save must have been called.
    expect(saveRequested).toBe(true);
  });

  // ─── Branch 4: Escape on #pm-name ─────────────────────────────────────────
  test('Escape on name input dismisses the modal (onClose)', async ({ page }) => {
    await openModal(page);

    // Escape from the name input.
    await page.focus('#pm-name');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Modal overlay must be gone.
    const overlay = await page.$('.modal-overlay');
    expect(overlay).toBeNull();
  });

  // ─── Regression guard: Enter without a name shows validation error ─────────
  test('Enter on name input without a name shows validation error (not close)', async ({ page }) => {
    await openModal(page);

    // Name is empty — handleSave should set an error, not dismiss.
    await page.focus('#pm-name');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);

    // Modal must still be open.
    const overlay = await page.$('.modal-overlay');
    expect(overlay).not.toBeNull();

    // Error text must be visible.
    const errorText = await page.textContent('.modal-overlay p');
    expect(errorText).toMatch(/name/i);
  });
});
