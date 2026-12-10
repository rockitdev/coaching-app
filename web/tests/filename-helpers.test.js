'use strict';

/**
 * Unit tests for web/filename-helpers.js
 *
 * Run with:
 *   node --test web/tests/filename-helpers.test.js
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeTeamName,
  sanitizeSubSeason,
  sanitizeGameDate,
  stripTimestampPrefix,
  canonicalVideoName,
} = require('../filename-helpers');

// ---------------------------------------------------------------------------
// sanitizeTeamName
// ---------------------------------------------------------------------------
describe('sanitizeTeamName', () => {
  test('replaces spaces with dashes', () => {
    assert.equal(sanitizeTeamName('TASA U11'), 'TASA-U11');
  });

  test('collapses multiple non-alphanumeric chars to one dash', () => {
    assert.equal(sanitizeTeamName('Ice  & Coal!!'), 'Ice-Coal');
  });

  test('trims leading/trailing dashes', () => {
    assert.equal(sanitizeTeamName(' -Team- '), 'Team');
  });

  test('leaves alphanumeric-only strings unchanged', () => {
    assert.equal(sanitizeTeamName('TASAHawks'), 'TASAHawks');
  });

  test('strips path traversal sequences', () => {
    // ../evil should become nothing useful
    const result = sanitizeTeamName('../evil');
    assert.ok(!result.includes('/'), 'must not contain /');
    assert.ok(!result.includes('.'), 'must not contain .');
  });

  test('handles empty string', () => {
    assert.equal(sanitizeTeamName(''), '');
  });
});

// ---------------------------------------------------------------------------
// sanitizeGameDate
// ---------------------------------------------------------------------------
describe('sanitizeGameDate', () => {
  test('accepts valid YYYY-MM-DD', () => {
    assert.equal(sanitizeGameDate('2026-11-15'), '2026-11-15');
  });

  test('rejects path traversal attempt', () => {
    assert.equal(sanitizeGameDate('../evil'), null);
  });

  test('rejects slash injection', () => {
    assert.equal(sanitizeGameDate('2026/11/15'), null);
  });

  test('rejects date with extra chars', () => {
    assert.equal(sanitizeGameDate('2026-11-15T00:00:00'), null);
  });

  test('rejects empty string', () => {
    assert.equal(sanitizeGameDate(''), null);
  });

  test('rejects null', () => {
    assert.equal(sanitizeGameDate(null), null);
  });

  test('trims surrounding whitespace before validation', () => {
    assert.equal(sanitizeGameDate('  2026-11-15  '), '2026-11-15');
  });

  test('rejects non-string', () => {
    assert.equal(sanitizeGameDate(20261115), null);
  });
});

// ---------------------------------------------------------------------------
// stripTimestampPrefix
// ---------------------------------------------------------------------------
describe('stripTimestampPrefix', () => {
  test('removes numeric timestamp prefix', () => {
    assert.equal(stripTimestampPrefix('1733500000000_game.mp4'), 'game.mp4');
  });

  test('leaves names without timestamp prefix unchanged', () => {
    assert.equal(stripTimestampPrefix('game.mp4'), 'game.mp4');
  });

  test('only strips prefix at start', () => {
    assert.equal(stripTimestampPrefix('1733500000000_game_1733500000000_foo'), 'game_1733500000000_foo');
  });
});

// ---------------------------------------------------------------------------
// sanitizeSubSeason
// ---------------------------------------------------------------------------
describe('sanitizeSubSeason', () => {
  test('replaces spaces with dashes', () => {
    assert.equal(sanitizeSubSeason('Round 1'), 'Round-1');
  });

  test('collapses multiple non-alphanumeric chars to one dash', () => {
    assert.equal(sanitizeSubSeason('Play-offs!!'), 'Play-offs');
  });

  test('trims leading/trailing dashes', () => {
    assert.equal(sanitizeSubSeason(' -Playoffs- '), 'Playoffs');
  });

  test('handles empty string', () => {
    assert.equal(sanitizeSubSeason(''), '');
  });
});

// ---------------------------------------------------------------------------
// canonicalVideoName — no-collision helpers
// ---------------------------------------------------------------------------
const neverInDb   = () => false;
const neverOnDisk = () => false;

describe('canonicalVideoName — team + subSeason + date', () => {
  test('produces TeamName-SubSeason-YYYY-MM-DD.ext', () => {
    const name = canonicalVideoName({
      teamName: 'TASA U11',
      subSeason: 'Regular season',
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-U11-Regular-season-2026-11-15.mp4');
  });

  test('sub-season with special chars is sanitized', () => {
    const name = canonicalVideoName({
      teamName: 'TASA',
      subSeason: 'Play-offs (Round 1)',
      gameDate: '2026-12-01',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-Play-offs-Round-1-2026-12-01.mp4');
  });

  test('null subSeason falls back to team + date format', () => {
    const name = canonicalVideoName({
      teamName: 'TASA U11',
      subSeason: null,
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-U11-2026-11-15.mp4');
  });

  test('empty-string subSeason falls back to team + date format', () => {
    const name = canonicalVideoName({
      teamName: 'TASA',
      subSeason: '',
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-2026-11-15.mp4');
  });
});

describe('canonicalVideoName — team + date (no subSeason)', () => {
  test('produces TeamName-YYYY-MM-DD.ext', () => {
    const name = canonicalVideoName({
      teamName: 'TASA U11',
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-U11-2026-11-15.mp4');
  });

  test('path traversal in gameDate is blocked — no slash or dot-dot in result', () => {
    const name = canonicalVideoName({
      teamName: 'TASA',
      gameDate: '../../../etc/passwd',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    // Invalid date → treated as no-date, falls into team-only branch
    assert.ok(!name.includes('/'), 'must not contain /');
    assert.ok(!name.includes('..'), 'must not contain ..');
    // Should be team-only format
    assert.ok(name.startsWith('TASA-'), `expected TASA- prefix, got: ${name}`);
  });
});

describe('canonicalVideoName — team only', () => {
  test('strips timestamp prefix from original basename', () => {
    const name = canonicalVideoName({
      teamName: 'TASA',
      gameDate: null,
      originalBasename: '1733500000000_scrimmage.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-scrimmage.mp4');
  });
});

describe('canonicalVideoName — date only', () => {
  test('produces game-YYYY-MM-DD.ext', () => {
    const name = canonicalVideoName({
      teamName: null,
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'game-2026-11-15.mp4');
  });
});

describe('canonicalVideoName — no team, no date', () => {
  test('produces upload-<timestamp>.ext', () => {
    const before = Date.now();
    const name = canonicalVideoName({
      teamName: null,
      gameDate: null,
      originalBasename: 'video.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    const after = Date.now();
    assert.ok(name.startsWith('upload-'), `expected upload- prefix, got: ${name}`);
    assert.ok(name.endsWith('.mp4'), `expected .mp4 suffix, got: ${name}`);
    const ts = parseInt(name.replace('upload-', '').replace('.mp4', ''), 10);
    assert.ok(ts >= before && ts <= after, 'timestamp should be in [before, after]');
  });
});

describe('canonicalVideoName — extension-less files (trailing dot fix)', () => {
  test('no trailing dot when ext is empty string', () => {
    const name = canonicalVideoName({
      teamName: 'TASA',
      gameDate: '2026-11-15',
      originalBasename: 'gamefile',
      ext: '',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.ok(!name.endsWith('.'), `must not end with dot, got: ${name}`);
    assert.equal(name, 'TASA-2026-11-15');
  });

  test('no trailing dot on date-only path with no ext', () => {
    const name = canonicalVideoName({
      teamName: null,
      gameDate: '2026-11-15',
      originalBasename: 'gamefile',
      ext: '',
      inDb: neverInDb,
      onDisk: neverOnDisk,
    });
    assert.ok(!name.endsWith('.'), `must not end with dot, got: ${name}`);
    assert.equal(name, 'game-2026-11-15');
  });
});

describe('canonicalVideoName — collision de-duplication', () => {
  test('appends -2 when primary is taken', () => {
    const taken = new Set(['TASA-2026-11-15.mp4']);
    const name = canonicalVideoName({
      teamName: 'TASA',
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: (n) => taken.has(n),
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-2026-11-15-2.mp4');
  });

  test('appends -3 when -2 also taken', () => {
    const taken = new Set(['TASA-2026-11-15.mp4', 'TASA-2026-11-15-2.mp4']);
    const name = canonicalVideoName({
      teamName: 'TASA',
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: (n) => taken.has(n),
      onDisk: neverOnDisk,
    });
    assert.equal(name, 'TASA-2026-11-15-3.mp4');
  });

  test('disk collision also triggers de-dupe', () => {
    const name = canonicalVideoName({
      teamName: 'TASA',
      gameDate: '2026-11-15',
      originalBasename: 'game.mp4',
      ext: 'mp4',
      inDb: neverInDb,
      onDisk: (n) => n === 'TASA-2026-11-15.mp4',
    });
    assert.equal(name, 'TASA-2026-11-15-2.mp4');
  });
});
