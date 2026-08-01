/**
 * The child's photo gallery.
 *
 * Every photo saved out of the sticker studio is kept here, so the app can
 * show a child everything they have made rather than handing each picture to
 * the device's download folder and forgetting it. A five-year-old does not
 * browse a downloads folder; they want to open the app and see their stuff.
 *
 * Like builds, a gallery belongs to the *child*, not to a session: no expiry,
 * survives finishing, and the only things that clear it are the child deleting
 * a photo or a grown-up wiping the profile. Nothing leaves the device - saving
 * a copy out is still a deliberate act by whoever is holding the tablet.
 */

const GALLERY_KEY = 'robot-reading-gallery';

/**
 * Bump when the stored shape changes, so old saves are dropped, not misread.
 *
 * 2 added `objectLabel`. Photos written as version 1 have no label at all, and
 * would have rendered a caption reading "undefined" rather than "Pixel Pal".
 */
export const GALLERY_VERSION = 2;

/**
 * How many photos a child keeps.
 *
 * Not a product decision so much as a physical one: these are base64 images in
 * localStorage, sharing a ~5MB origin quota with the profiles, the builds and
 * the session snapshots. At roughly 60KB a photo, a dozen is under a megabyte
 * and leaves the things the app cannot lose plenty of room. When it fills, the
 * oldest photo goes - the newest picture is the one they just made and care
 * about most.
 */
export const MAX_PHOTOS = 12;

export interface GalleryPhoto {
  id: string;
  /** A composed JPEG data URL: the character on its sky. */
  dataUrl: string;
  /** Which object it was stuck on, machine-side - used to name a saved copy. */
  object: string;
  /** The same object as the studio spelled it: "Pixel Pal", not "pixel". */
  objectLabel: string;
  /** The body colour, used as the tile's backing while the image decodes. */
  color: string;
  /** Words the child put on it, if any. */
  words: string[];
  createdAt: number;
}

interface StoredGallery {
  version: number;
  photos: GalleryPhoto[];
}

type AllGalleries = Record<string, StoredGallery>;

function readAll(): AllGalleries {
  try {
    const raw = localStorage.getItem(GALLERY_KEY);
    return raw ? (JSON.parse(raw) as AllGalleries) : {};
  } catch (e) {
    console.error('Failed to read gallery:', e);
    return {};
  }
}

/**
 * Writes, shedding the oldest photos rather than failing outright.
 *
 * Quota is the expected failure here, not the exotic one - images are the only
 * large thing this app stores. Dropping the oldest photo and trying again
 * turns "nothing saved, no idea why" into "your eleven most recent are here",
 * which is the outcome a child would pick if anyone could ask them.
 *
 * Returns what actually made it to disk - which on total failure means going
 * back and reading it, not handing back the list we were hoping to write. The
 * difference matters: the studio uses this answer to decide whether to send a
 * child off to a gallery, and congratulating them for a picture that isn't
 * there is worse than admitting it didn't save.
 */
function writeAll(all: AllGalleries, profileId: string): GalleryPhoto[] {
  const entry = all[profileId];

  for (;;) {
    try {
      localStorage.setItem(GALLERY_KEY, JSON.stringify(all));
      return entry?.photos ?? [];
    } catch (e) {
      if (entry && entry.photos.length > 1) {
        entry.photos = entry.photos.slice(0, -1);
        continue;
      }
      console.error('Failed to save photo:', e);
      return loadGallery(profileId);
    }
  }
}

/** This child's photos, newest first. Empty when there is nothing saved. */
export function loadGallery(profileId: string): GalleryPhoto[] {
  const entry = readAll()[profileId];
  if (!entry || entry.version !== GALLERY_VERSION) return [];
  return entry.photos ?? [];
}

/**
 * Adds a photo to the front.
 *
 * `saved` is whether it is genuinely on disk. It can be false for reasons that
 * have nothing to do with this app - a full origin quota, or Safari private
 * browsing, where localStorage exists and throws on every write - and the
 * caller needs to know rather than assume.
 */
export function addPhoto(
  profileId: string,
  photo: Omit<GalleryPhoto, 'id' | 'createdAt'>,
): { photos: GalleryPhoto[]; saved: boolean } {
  const all = readAll();
  const existing =
    all[profileId]?.version === GALLERY_VERSION ? (all[profileId].photos ?? []) : [];

  const entry: GalleryPhoto = {
    ...photo,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };

  all[profileId] = {
    version: GALLERY_VERSION,
    photos: [entry, ...existing].slice(0, MAX_PHOTOS),
  };

  const photos = writeAll(all, profileId);
  return { photos, saved: photos.some((p) => p.id === entry.id) };
}

export function deletePhoto(profileId: string, photoId: string): GalleryPhoto[] {
  const all = readAll();
  const entry = all[profileId];
  if (!entry) return [];

  entry.photos = (entry.photos ?? []).filter((p) => p.id !== photoId);
  return writeAll(all, profileId);
}

/** Wipes one child's photos - used when their profile is deleted. */
export function clearGallery(profileId: string): void {
  const all = readAll();
  if (!(profileId in all)) return;
  delete all[profileId];
  try {
    localStorage.setItem(GALLERY_KEY, JSON.stringify(all));
  } catch (e) {
    console.error('Failed to clear gallery:', e);
  }
}

/** Wipes every child's photos - used by "delete all data" in parent mode. */
export function clearAllGalleries(): void {
  try {
    localStorage.removeItem(GALLERY_KEY);
  } catch (e) {
    console.error('Failed to clear galleries:', e);
  }
}
