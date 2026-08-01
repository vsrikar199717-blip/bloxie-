import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  deletePhoto,
  loadGallery,
  MAX_PHOTOS,
  type GalleryPhoto,
} from '../../utils/galleryPersistence';
import { downloadImage } from '../../utils/screenshot';

/**
 * Everything this child has made, in one place.
 *
 * Photos used to go straight to the device's download folder and vanish from
 * the app's point of view. That is fine for the grown-up who wanted a copy and
 * useless for the child who made it: a five-year-old does not browse a
 * downloads folder, so the reward evaporated the moment the modal closed.
 *
 * The same component is the /gallery screen and the panel the sticker studio
 * opens on top of itself after a save. Rendering it in place rather than
 * navigating matters there - the studio sits inside a live session, and
 * routing away from it would tear the session down to look at a picture.
 */

interface GalleryProps {
  profileId: string;
  childName: string;
  onClose: () => void;
  /** Renders above whatever is already on screen, dimming it. */
  overlay?: boolean;
}

/** "Today" beats a date for a child, and a date beats nothing for a grown-up. */
function when(timestamp: number): string {
  const day = new Date(timestamp);
  day.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const days = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function Gallery({ profileId, childName, onClose, overlay = false }: GalleryProps) {
  // Read once on mount and keep the list in state from there. Deletes hand
  // back the new list, so there is never a reason to go back to storage.
  const [photos, setPhotos] = useState<GalleryPhoto[]>(() => loadGallery(profileId));
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const open = useMemo(() => photos.find((p) => p.id === openId) ?? null, [photos, openId]);

  const closeViewer = useCallback(() => {
    setOpenId(null);
    setConfirmingDelete(false);
  }, []);

  /**
   * Escape backs out one layer at a time: the big picture first, then the
   * gallery itself. This is full-screen and can be opened over a live session,
   * so a grown-up needs a way out that isn't hunting for the ✕.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openId) closeViewer();
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId, closeViewer, onClose]);

  const handleSaveCopy = useCallback(
    (photo: GalleryPhoto) => {
      downloadImage(
        photo.dataUrl,
        `${childName.replace(/\s+/g, '-').toLowerCase()}-${photo.object}.jpg`,
      );
    },
    [childName],
  );

  const handleDelete = useCallback(
    (photo: GalleryPhoto) => {
      setPhotos(deletePhoto(profileId, photo.id));
      closeViewer();
    },
    [profileId, closeViewer],
  );

  return (
    <div
      className={`font-display fixed inset-0 flex flex-col bg-[#FFFDF3] ${
        overlay ? 'z-[70]' : 'z-40'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 md:px-8 py-4 border-b border-black/[.06]">
        <div className="min-w-0">
          <h1 className="text-lg md:text-2xl font-bold text-[#2B2A32] truncate">
            {childName}'s gallery
          </h1>
          <p className="text-[13px] text-[#9A94A2]">
            {photos.length === 0
              ? 'Nothing here yet'
              : `${photos.length} ${photos.length === 1 ? 'picture' : 'pictures'}`}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Close gallery"
          className="flex-shrink-0 w-9 h-9 rounded-full border border-black/10 grid place-items-center text-[#6B6675] hover:bg-black/[.04] transition active:scale-95"
        >
          ✕
        </button>
      </div>

      {/* The pictures */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 py-5">
        {photos.length === 0 ? (
          /* An empty gallery says how to fill it. "No photos" would leave a
             child with nowhere to go from a screen they just opened. */
          <div className="h-full grid place-items-center text-center px-6">
            <div className="max-w-[380px]">
              <div className="text-5xl mb-4" aria-hidden="true">
                🖼️
              </div>
              <p className="text-lg font-bold text-[#2B2A32] mb-1.5">
                Your pictures will live here
              </p>
              <p className="text-sm text-[#8A8594] leading-relaxed">
                Finish a reading session, build your character, then save a photo in the
                sticker studio. It'll show up right here.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
              {photos.map((photo) => (
                <button
                  key={photo.id}
                  onClick={() => setOpenId(photo.id)}
                  className="group text-left rounded-2xl overflow-hidden bg-white border border-black/10 hover:border-[#2B2A32]/30 transition active:scale-[.98]"
                >
                  <div
                    className="aspect-[4/3] w-full overflow-hidden"
                    style={{ background: photo.color }}
                  >
                    <img
                      src={photo.dataUrl}
                      alt={
                        photo.words.length > 0
                          ? `A ${photo.objectLabel} with ${photo.words.join(', ')} on it`
                          : `A ${photo.objectLabel} you made`
                      }
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="px-3 py-2">
                    <p className="text-[13px] font-semibold text-[#2B2A32] truncate">
                      {photo.objectLabel}
                    </p>
                    <p className="text-[12px] text-[#9A94A2] truncate">
                      {photo.words.length > 0 ? photo.words.join(' · ') : when(photo.createdAt)}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {photos.length >= MAX_PHOTOS && (
              <p className="mt-5 text-center text-[12px] text-[#B0AAB8]">
                Your {MAX_PHOTOS} newest pictures are kept here. Save a copy of any you want
                to keep for good.
              </p>
            )}
          </>
        )}
      </div>

      {/* One picture, big */}
      {open && (
        <div
          className="fixed inset-0 z-10 bg-[#2B2A32]/80 flex flex-col items-center justify-center p-4 md:p-8 gap-4"
          onClick={closeViewer}
        >
          <img
            src={open.dataUrl}
            alt={`A ${open.objectLabel} made by ${childName}`}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[68vh] rounded-2xl object-contain shadow-[0_20px_50px_rgba(0,0,0,.4)]"
          />

          <div
            className="flex flex-wrap items-center justify-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={closeViewer}
              className="px-4 py-2 rounded-full border border-white/30 text-[13px] font-semibold text-white/90 hover:bg-white/10 transition active:scale-95"
            >
              Back
            </button>
            <button
              onClick={() => handleSaveCopy(open)}
              className="px-4 py-2 rounded-full bg-white text-[13px] font-bold text-[#2B2A32] transition hover:bg-white/90 active:scale-95"
            >
              Save a copy
            </button>
            {/* Two taps to delete. The grid is thumbnails of things a child is
                proud of, and there is no undo behind this. */}
            {confirmingDelete ? (
              <button
                onClick={() => handleDelete(open)}
                className="px-4 py-2 rounded-full bg-[#D6453C] text-[13px] font-bold text-white transition active:scale-95"
              >
                Really delete?
              </button>
            ) : (
              <button
                onClick={() => setConfirmingDelete(true)}
                className="px-4 py-2 rounded-full border border-white/30 text-[13px] font-semibold text-white/90 hover:bg-white/10 transition active:scale-95"
              >
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
