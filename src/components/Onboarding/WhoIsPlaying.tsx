import { useMemo } from 'react';
import { SettingsCog } from '../ui/SettingsCog';
import { OnboardingLayout } from './OnboardingLayout';
import { loadGallery } from '../../utils/galleryPersistence';
import type { ChildProfile } from '../../types/profile';
import { YEAR_GROUP_LABELS } from '../../types/profile';
import './whoIsPlaying.css';

interface WhoIsPlayingProps {
  profiles: ChildProfile[];
  onSelectProfile: (id: string) => void;
  onAddChild: () => void;
  onOpenSettings: () => void;
  onOpenGallery: (profileId: string) => void;
}

export function WhoIsPlaying({
  profiles,
  onSelectProfile,
  onAddChild,
  onOpenSettings,
  onOpenGallery,
}: WhoIsPlayingProps) {
  /**
   * How many pictures each child has, so their own work hangs off their own
   * name rather than off whichever profile happens to be active.
   *
   * Counted once per visit, which is enough - this is a route, so it remounts
   * every time anyone arrives back at it.
   */
  const photoCounts = useMemo(
    () => Object.fromEntries(profiles.map((p) => [p.id, loadGallery(p.id).length])),
    [profiles],
  );

  return (
    <OnboardingLayout>
      <SettingsCog onClick={onOpenSettings} />

      <div className="who-step">
        <div className="who-heading">
          <h1 className="font-display">Who's playing today?</h1>
          <p className="subtext">Tap your name to start reading.</p>
        </div>

        <div className="who-cards">
          {profiles.map((profile) => {
            const year = YEAR_GROUP_LABELS[profile.yearGroup];
            const photos = photoCounts[profile.id] ?? 0;

            return (
              /* The card and the gallery link are siblings, not nested.
                 The card is itself a <button>, and a button inside a button is
                 invalid HTML that browsers resolve by silently unnesting it -
                 which would have dropped the gallery link out of the card
                 entirely. */
              <div key={profile.id} className="who-entry">
              <button
                onClick={() => onSelectProfile(profile.id)}
                className="who-card"
              >
                <div className="who-card-content">
                  <p className="name font-display">{profile.name}</p>
                  <p className="year">
                    {year.label} · {year.ageRange}
                  </p>
                </div>

                <svg
                  className="who-card-chevron"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>

              {/* Only once there is something in it. A child who has never
                  finished a session has no pictures, and a link to an empty
                  room is a worse first impression than no link. */}
              {photos > 0 && (
                <button
                  onClick={() => onOpenGallery(profile.id)}
                  className="who-gallery"
                >
                  <span aria-hidden="true">🖼️</span>
                  <span className="who-gallery-label">{profile.name}'s pictures</span>
                  <span className="who-gallery-count">{photos}</span>
                </button>
              )}
              </div>
            );
          })}
        </div>

        <button onClick={onAddChild} className="who-add">
          + Add another child
        </button>
      </div>
    </OnboardingLayout>
  );
}
