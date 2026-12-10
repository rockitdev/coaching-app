'use strict';

/**
 * Pure filename helpers for canonical video naming.
 *
 * These functions are intentionally free of DB / filesystem dependencies so
 * they can be unit-tested in isolation.  The collision-check callbacks
 * (inDb / onDisk) are injected by the caller.
 */

const path = require('path');

/**
 * Sanitize a team name for use in a filename.
 * Collapses runs of non-alphanumeric chars to a single '-', trims edges.
 */
function sanitizeTeamName(name) {
  return String(name).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Validate and return a game date string in YYYY-MM-DD format, or null.
 *
 * Only the strict YYYY-MM-DD pattern is accepted — this prevents path
 * traversal sequences (e.g. "../evil") from leaking into filenames.
 */
function sanitizeGameDate(raw) {
  if (typeof raw !== 'string') return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? raw.trim() : null;
}

/**
 * Remove a leading timestamp prefix (e.g. "1733500000000_") from a basename.
 */
function stripTimestampPrefix(basename) {
  return String(basename).replace(/^\d+_/, '');
}

/**
 * Sanitize a sub-season / competition name for use in a filename.
 * Same rules as sanitizeTeamName.
 */
function sanitizeSubSeason(name) {
  return String(name).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Compute a canonical video basename, de-collided via caller-supplied checks.
 * Returns the final basename (no directory path).
 *
 * Convention:
 *   team + subSeason + date → '<TeamName>-<SubSeason>-<YYYY-MM-DD>[.<ext>]'
 *   team + date             → '<TeamName>-<YYYY-MM-DD>[.<ext>]'
 *   team only               → '<TeamName>-<sanitized-original-basename-without-timestamp>[.<ext>]'
 *   date only               → 'game-<YYYY-MM-DD>[.<ext>]'
 *   neither                 → 'upload-<Date.now()>[.<ext>]'
 *
 * Collisions (same base already returned true by inDb or onDisk) append
 * '-2', '-3', etc.
 *
 * @param {object} opts
 * @param {string|null}  opts.teamName       - Team name (may be null/empty)
 * @param {string|null}  opts.subSeason      - Competition/sub-season name (may be null/empty)
 * @param {string|null}  opts.gameDate       - Raw game date from request body
 * @param {string}       opts.originalBasename - Original upload filename
 * @param {string}       opts.ext            - Lowercase file extension without dot
 * @param {function}     opts.inDb           - (name) => bool — collision check
 * @param {function}     opts.onDisk         - (name) => bool — collision check
 */
function canonicalVideoName({ teamName, subSeason, gameDate, originalBasename, ext, inDb, onDisk }) {
  // Sanitize the date — rejects any traversal sequences or unexpected chars.
  const safeDate = sanitizeGameDate(gameDate);

  // Sanitize sub-season — treat empty/null as absent.
  const safeSubSeason = subSeason ? sanitizeSubSeason(subSeason) || null : null;

  // Build the extension suffix: omit the dot entirely when ext is empty to
  // avoid a trailing dot (e.g. "TASA-2026-11-15." → "TASA-2026-11-15").
  const extSuffix = ext ? `.${ext}` : '';

  let base;

  if (teamName && safeDate) {
    const teamPart = sanitizeTeamName(teamName);
    base = safeSubSeason
      ? `${teamPart}-${safeSubSeason}-${safeDate}`
      : `${teamPart}-${safeDate}`;
  } else if (teamName) {
    const withoutTs = stripTimestampPrefix(path.basename(originalBasename, extSuffix));
    const sanitized = withoutTs.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    base = `${sanitizeTeamName(teamName)}-${sanitized}`;
  } else if (safeDate) {
    base = `game-${safeDate}`;
  } else {
    // No team, no date — unique by timestamp, no de-collision needed.
    return `upload-${Date.now()}${extSuffix}`;
  }

  const primary = `${base}${extSuffix}`;
  if (!inDb(primary) && !onDisk(primary)) return primary;

  for (let i = 2; i < 10000; i++) {
    const candidate = `${base}-${i}${extSuffix}`;
    if (!inDb(candidate) && !onDisk(candidate)) return candidate;
  }

  // Extreme fallback (practically unreachable).
  return `${base}-${Date.now()}${extSuffix}`;
}

module.exports = { sanitizeTeamName, sanitizeSubSeason, sanitizeGameDate, stripTimestampPrefix, canonicalVideoName };
