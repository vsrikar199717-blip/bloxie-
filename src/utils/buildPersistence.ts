import type { PartTransform, RestoredParts } from '../hooks/usePartSystem';
import type { Theme } from '../types/profile';

/**
 * The child's creation, kept between sessions.
 *
 * This is deliberately separate from sessionPersistence. A session snapshot
 * answers "were you interrupted mid-read?" - it expires after a day and is
 * thrown away the moment a session ends. Harriet asked for something quite
 * different: "like in Minecraft", log back in and your build is still there.
 *
 * So a build belongs to the *child*, not to the session. It has no expiry, it
 * survives finishing, and the only things that clear it are the child choosing
 * to start again or switching to a different character world.
 */

const BUILDS_KEY = 'robot-reading-builds';

/** Bump when the stored shape changes, so old saves are dropped, not misread. */
export const BUILD_VERSION = 1;

export interface StoredBuild {
  version: number;
  /** Which character world the build belongs to - parts are theme-specific. */
  theme: Theme;
  parts: RestoredParts;
  /**
   * How each part was turned, sized and flipped, keyed by part id.
   *
   * These lived only in the building zone's local state, so nothing had ever
   * persisted them - not even the mid-session snapshot. Without them a
   * restored build comes back with every part straightened and resized, which
   * is not the thing the child made.
   */
  transforms: Record<string, PartTransform>;
  savedAt: number;
}

type AllBuilds = Record<string, StoredBuild>;

function readAll(): AllBuilds {
  try {
    const raw = localStorage.getItem(BUILDS_KEY);
    return raw ? (JSON.parse(raw) as AllBuilds) : {};
  } catch (e) {
    console.error('Failed to read builds:', e);
    return {};
  }
}

function writeAll(all: AllBuilds): void {
  try {
    localStorage.setItem(BUILDS_KEY, JSON.stringify(all));
  } catch (e) {
    // Quota or private mode. The build in memory keeps working; only the
    // between-sessions promise is broken, and there is nothing useful to say
    // to a five-year-old about it.
    console.error('Failed to save build:', e);
  }
}

export function saveBuild(
  profileId: string,
  theme: Theme,
  parts: RestoredParts,
  transforms: Record<string, PartTransform>,
): void {
  const all = readAll();
  all[profileId] = {
    version: BUILD_VERSION,
    theme,
    parts,
    transforms,
    savedAt: Date.now(),
  };
  writeAll(all);
}

/**
 * The saved build for this child, or null when there is nothing to restore.
 *
 * A build with no parts awarded yet is not worth restoring - it would just
 * re-seat an empty canvas and pin the character family for no reason.
 */
export function loadBuild(profileId: string): StoredBuild | null {
  const build = readAll()[profileId];
  if (!build) return null;
  if (build.version !== BUILD_VERSION) return null;
  if (!build.parts?.awardedParts?.length) return null;
  return build;
}

export function clearBuild(profileId: string): void {
  const all = readAll();
  if (!(profileId in all)) return;
  delete all[profileId];
  writeAll(all);
}
