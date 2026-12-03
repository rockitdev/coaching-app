/**
 * Panel interaction tests for the Review & Tag event-detail slide-out sheet.
 *
 * Covers three behaviours introduced in the slide-out panel PR:
 *   1. detail-open toggle — clicking the Edit button on an event row adds the
 *      `detail-open` class to .rt-events-panel, sliding in the detail page.
 *   2. auto-open useEffect — if the panel is collapsed and lastTagId is set
 *      (e.g. via the Edit button), the panel re-opens automatically.
 *   3. back / close button — clicking "← Events" clears lastTagId and removes
 *      the `detail-open` class, returning to the list page.
 *
 * Run from web/client/:
 *   npx playwright test tests/panel-interaction.spec.js --browser=chromium
 *
 * Or against any URL:
 *   BASE_URL=http://localhost:4328 npx playwright test --browser=chromium tests/panel-interaction.spec.js
 *
 * The test mocks /api/* so it does not require a running Express server or
 * real video files.  API route patterns use ** wildcards so query-string
 * variants are matched automatically.
 */

// @ts-check
const { test, expect } = require('@playwright/test');

const BASE_URL = process.env.BASE_URL || 'http://localhost:4328';

// One team is required: App.tsx auto-selects teams[0] which then triggers
// VideoReview to load videos for that teamId.
const MOCK_TEAMS = JSON.stringify([
  { id: 1, name: 'Test Team' },
]);

const MOCK_VIDEOS = JSON.stringify([
  {
    id: 1,
    file_path: 'stub-game.mp4',
    game_date: '2026-10-24',
    competition_name: 'TASA',
    competition_id: 1,
    team_id: 1,
  },
]);

const MOCK_EVENT_TYPES = JSON.stringify([
  { id: 1, name: 'Goal', is_custom: false },
  { id: 2, name: 'Shot', is_custom: false },
]);

// One tagged event so the event list shows Edit / delete action buttons.
const MOCK_EVENTS = JSON.stringify([
  {
    id: 42,
    event_type_id: 1,
    event_type_name: 'Goal',
    timestamp: 65,
    team: 'us',
    period: 1,
    strength: 'EV',
    players: [],
  },
]);

test.describe('Review & Tag — event-detail slide-out panel', () => {
  test.beforeEach(async ({ page }) => {
    // Suppress video.js play errors from the stub — not relevant to panel tests.
    await page.addInitScript(() => {
      HTMLVideoElement.prototype.play = function () {
        return Promise.resolve();
      };
    });

    // Mock all API endpoints used by App and VideoReview.
    // Use ** wildcards so query-string variants (e.g. ?teamId=1) are matched.
    await page.route('**/api/teams**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_TEAMS })
    );
    await page.route('**/api/videos**', (route) => {
      const url = route.request().url();
      if (url.match(/\/api\/videos\/\d+\/thumbnails/)) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_VIDEOS });
    });
    await page.route('**/api/event-types**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_EVENT_TYPES })
    );
    await page.route('**/api/players**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    );
    await page.route('**/api/competitions**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    );
    // Events are fetched as /api/events?videoId=1 (not /api/videos/1/events)
    await page.route('**/api/events**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MOCK_EVENTS })
    );
    await page.route('**/videos/stub-game.mp4', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'video/mp4',
        headers: { 'Accept-Ranges': 'bytes' },
        body: Buffer.alloc(0),
      })
    );

    // Open the app and navigate to Review & Tag mode.
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    // App auto-selects the first team; wait for the game card to appear.
    await page.waitForSelector('.vr-game-card', { timeout: 8000 });
    await page.click('.vr-game-card');
    await page.waitForTimeout(400);
    await page.click('button:has-text("Review & Tag")');
    // Wait for the event list to render (events panel + at least one event row).
    await page.waitForSelector('.rt-events-panel', { timeout: 8000 });
    await page.waitForSelector('.rt-ev-action', { timeout: 8000 });
  });

  test('Edit button adds detail-open class to events panel (toggle)', async ({ page }) => {
    // Before clicking Edit the panel must NOT have the detail-open class.
    const before = await page.$eval('.rt-events-panel', (el) =>
      el.classList.contains('detail-open')
    );
    expect(before).toBe(false);

    // Click the Edit button (first .rt-ev-action that is not the delete button).
    await page.click('.rt-ev-action:not(.rt-ev-delete)');
    await page.waitForTimeout(200);

    // After clicking the panel MUST have detail-open.
    const after = await page.$eval('.rt-events-panel', (el) =>
      el.classList.contains('detail-open')
    );
    expect(after).toBe(true);
  });

  test('auto-open useEffect: setEventsOpen(true) is called when lastTagId is set', async ({ page }) => {
    // Open the detail sheet to confirm the toggle works.
    await page.click('.rt-ev-action:not(.rt-ev-delete)');
    await page.waitForTimeout(150);
    expect(
      await page.$eval('.rt-events-panel', (el) => el.classList.contains('detail-open'))
    ).toBe(true);

    // Return to list via back button, then collapse the whole panel.
    await page.click('.rt-sheet-back-btn');
    await page.waitForTimeout(150);
    await page.click('.rt-events-close');
    await page.waitForTimeout(150);

    // Panel should be unmounted (eventsOpen === false).
    expect(await page.$('.rt-events-panel')).toBeNull();

    // Reopen the panel, then click Edit — the useEffect should keep it open
    // even though it was just manually re-opened.
    await page.click('.rt-panel-toggle');
    await page.waitForSelector('.rt-events-panel', { timeout: 4000 });
    await page.click('.rt-ev-action:not(.rt-ev-delete)');
    await page.waitForTimeout(200);

    // The useEffect (if lastTagId !== null → setEventsOpen(true)) must have fired.
    expect(
      await page.$eval('.rt-events-panel', (el) => el.classList.contains('detail-open'))
    ).toBe(true);
  });

  test('auto-open useEffect: collapsed panel re-opens when Edit is clicked', async ({ page }) => {
    // Collapse the events panel.
    await page.click('.rt-events-close');
    await page.waitForTimeout(200);
    expect(await page.$('.rt-events-panel')).toBeNull();

    // The panel toggle re-opens it; then immediately click Edit.
    await page.click('.rt-panel-toggle');
    await page.waitForSelector('.rt-events-panel', { timeout: 4000 });

    // Click Edit — useEffect (lastTagId set → setEventsOpen(true)) must keep
    // the panel open with detail-open class.
    await page.click('.rt-ev-action:not(.rt-ev-delete)');
    await page.waitForTimeout(200);

    expect(
      await page.$eval('.rt-events-panel', (el) => el.classList.contains('detail-open'))
    ).toBe(true);
  });

  test('back button (← Events) closes detail sheet and returns to list', async ({ page }) => {
    // Open the detail sheet.
    await page.click('.rt-ev-action:not(.rt-ev-delete)');
    await page.waitForTimeout(200);
    expect(
      await page.$eval('.rt-events-panel', (el) => el.classList.contains('detail-open'))
    ).toBe(true);

    // Click the ← Events back button in the sheet header.
    await page.click('.rt-sheet-back-btn');
    await page.waitForTimeout(200);

    // detail-open class must be gone.
    const detailOpen = await page.$eval('.rt-events-panel', (el) =>
      el.classList.contains('detail-open')
    );
    expect(detailOpen).toBe(false);

    // The list page must be visible (the event item for id=42 should still render).
    const eventItem = await page.$('.rt-event-item');
    expect(eventItem).not.toBeNull();
  });
});
