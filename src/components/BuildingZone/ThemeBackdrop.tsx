import type { CSSProperties, ReactNode } from 'react';
import type { Theme } from '../../types/profile';

/**
 * The scenery behind the build - one bright, gently moving world per theme.
 *
 * Drawn as SVG rather than painted artwork. The old backdrops were moody
 * concept-art landscapes (dusk docks, sci-fi towers): beautiful, but dark and
 * grown-up, and the grey parts disappeared into them. These are pastel, sunny
 * and simple, with the busy bits kept to the edges and the bottom so the
 * middle stays calm for the creature being built.
 *
 * Motion is slow and ambient - drifting clouds, turning gears, rising bubbles
 * - and switches off entirely for reduced motion (see the `bd-*` classes in
 * index.css). Nothing here moves fast enough to pull eyes off the reading.
 */

/** Per-element animation timing, passed to the CSS as custom properties. */
const t = (duration: string, delay = '0s'): CSSProperties =>
  ({ '--d': duration, '--delay': delay }) as CSSProperties;

/** A gear outline with a hole, as one path (even-odd fill). */
function gearPath(cx: number, cy: number, r: number, teeth: number): string {
  const depth = r * 0.18;
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const corners = [
      [a - step * 0.22, r - depth],
      [a - step * 0.14, r],
      [a + step * 0.14, r],
      [a + step * 0.22, r - depth],
      [a + step * 0.5, r - depth],
    ] as const;
    for (const [ang, rad] of corners) {
      pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
    }
  }
  const h = r * 0.32;
  return `M${pts.join('L')}Z M${cx + h},${cy} a${h},${h} 0 1,0 ${-h * 2},0 a${h},${h} 0 1,0 ${h * 2},0Z`;
}

function Cloud({ x, y, s = 1, style }: { x: number; y: number; s?: number; style?: CSSProperties }) {
  return (
    <g className="bd-drift" style={style}>
      <g transform={`translate(${x} ${y}) scale(${s})`} fill="#FFFFFF" opacity="0.95">
        <ellipse cx="0" cy="10" rx="46" ry="16" />
        <circle cx="-18" cy="0" r="18" />
        <circle cx="10" cy="-8" r="24" />
        <circle cx="32" cy="4" r="15" />
      </g>
    </g>
  );
}

function Sparkle({ x, y, s = 1, color = '#FFFFFF', style }: { x: number; y: number; s?: number; color?: string; style?: CSSProperties }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        className="bd-twinkle"
        style={style}
        d="M0,-9 C1.5,-2 2,-1.5 9,0 C2,1.5 1.5,2 0,9 C-1.5,2 -2,1.5 -9,0 C-2,-1.5 -1.5,-2 0,-9Z"
        fill={color}
      />
    </g>
  );
}

function Scene({ children }: { children: ReactNode }) {
  return (
    // Fitted, never cropped, and anchored to the floor: the props keep a
    // sensible size in any panel shape, and the sky and hills are drawn far
    // past the 400x600 frame so a wide desktop panel or a tall phone one is
    // filled edge to edge rather than letterboxed.
    <svg className="absolute inset-0 w-full h-full" viewBox="0 0 400 600" preserveAspectRatio="xMidYMax meet">
      {children}
    </svg>
  );
}

// --- Robot: a sunny gear garden ------------------------------------------------
function RobotWorld() {
  return (
    <Scene>
      <defs>
        <linearGradient id="bd-robot-sky" x1="0" y1="0" x2="0" y2="600" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#BDE7FF" />
          <stop offset="0.6" stopColor="#E8F7FF" />
          <stop offset="1" stopColor="#FFF6E2" />
        </linearGradient>
      </defs>
      <rect x="-1200" y="-1400" width="2800" height="2000" fill="url(#bd-robot-sky)" />

      {/* Sun, rays turning slowly */}
      <g transform="translate(330 95)">
        <g className="bd-spin" style={t('40s')}>
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x="-4" y="-66" width="8" height="18" rx="4" fill="#FFD96A" transform={`rotate(${i * 36})`} />
          ))}
        </g>
        <circle r="38" fill="#FFE27F" />
        <circle r="30" fill="#FFEB9E" />
      </g>

      <Cloud x={0} y={70} s={1.1} style={t('70s', '-10s')} />
      <Cloud x={0} y={160} s={0.8} style={t('90s', '-55s')} />
      <Cloud x={0} y={240} s={0.6} style={t('80s', '-30s')} />

      {/* A little blimp, bobbing as it drifts */}
      <g className="bd-drift" style={t('110s', '-70s')}>
        <g className="bd-float" style={t('5s')}>
          <g transform="translate(0 205)">
            <ellipse cx="0" cy="0" rx="34" ry="15" fill="#FF9F7A" />
            <path d="M-34,0 L-48,-12 L-46,0 L-48,12Z" fill="#F07C57" />
            <rect x="-10" y="13" width="20" height="8" rx="3" fill="#7C6BE0" />
            <rect x="-18" y="-3" width="36" height="5" rx="2.5" fill="#FFFFFF" opacity="0.6" />
          </g>
        </g>
      </g>

      {[
        [60, 120, 0.9, '2.6s', '0s'],
        [140, 60, 0.6, '3.1s', '-1s'],
        [250, 170, 0.7, '2.2s', '-0.4s'],
        [90, 300, 0.5, '3.4s', '-2s'],
        [300, 280, 0.6, '2.8s', '-1.5s'],
      ].map(([x, y, s, d, delay], i) => (
        <Sparkle key={i} x={x as number} y={y as number} s={s as number} color="#FFFFFF" style={t(d as string, delay as string)} />
      ))}

      {/* Rolling hills */}
      <path d="M-1200,470 L0,470 C80,430 160,450 220,470 C290,492 340,440 400,455 L1600,455 L1600,600 L-1200,600Z" fill="#B9E8B3" />
      <path d="M-1200,520 L0,520 C70,495 150,505 210,525 C280,548 340,510 400,515 L1600,515 L1600,600 L-1200,600Z" fill="#93D68C" />

      {/* Friendly gears in the corners, turning against each other */}
      <g className="bd-spin" style={t('26s')}>
        <path d={gearPath(30, 560, 78, 12)} fill="#FFD27A" fillRule="evenodd" />
      </g>
      <g className="bd-spin-rev" style={t('18s')}>
        <path d={gearPath(130, 590, 46, 9)} fill="#F7B8D2" fillRule="evenodd" />
      </g>
      <g className="bd-spin-rev" style={t('22s')}>
        <path d={gearPath(375, 545, 60, 10)} fill="#A8D8F0" fillRule="evenodd" />
      </g>
    </Scene>
  );
}

// --- Mystical: a rainbow meadow with a castle ----------------------------------
function MysticalWorld() {
  const arcs = ['#FFB3BA', '#FFD8A8', '#FFF1A8', '#BDEBC0', '#B8D8FF', '#D4C2FF'];
  return (
    <Scene>
      <defs>
        <linearGradient id="bd-myst-sky" x1="0" y1="0" x2="0" y2="600" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#E6DAFF" />
          <stop offset="0.55" stopColor="#FFE2EE" />
          <stop offset="1" stopColor="#FFF3DF" />
        </linearGradient>
      </defs>
      <rect x="-1200" y="-1400" width="2800" height="2000" fill="url(#bd-myst-sky)" />

      {/* A soft rainbow, breathing */}
      <g className="bd-glow" style={t('6s')}>
        {arcs.map((c, i) => (
          <path
            key={c}
            d={`M${20 + i * 12},470 A${180 - i * 12},${180 - i * 12} 0 0,1 ${380 - i * 12},470`}
            fill="none"
            stroke={c}
            strokeWidth="13"
            strokeLinecap="round"
          />
        ))}
      </g>

      <Cloud x={0} y={90} s={0.9} style={t('80s', '-20s')} />
      <Cloud x={0} y={190} s={0.7} style={t('95s', '-60s')} />

      {[
        [50, 70, 0.8, '2.4s', '0s'],
        [180, 40, 0.6, '3s', '-1.2s'],
        [320, 80, 0.9, '2.7s', '-0.6s'],
        [260, 230, 0.5, '3.3s', '-2s'],
        [80, 240, 0.6, '2.9s', '-1.6s'],
      ].map(([x, y, s, d, delay], i) => (
        <Sparkle key={i} x={x as number} y={y as number} s={s as number} color="#FFF8C9" style={t(d as string, delay as string)} />
      ))}

      {/* Hills */}
      <path d="M-1200,480 L0,480 C90,440 170,470 240,488 C310,505 350,465 400,470 L1600,470 L1600,600 L-1200,600Z" fill="#D2BFF4" />
      <path d="M-1200,530 L0,530 C80,505 170,520 230,535 C300,552 350,520 400,525 L1600,525 L1600,600 L-1200,600Z" fill="#B7E5C8" />

      {/* A pastel castle on the far hill, flag waving */}
      <g transform="translate(300 400)">
        <rect x="-34" y="20" width="68" height="62" rx="4" fill="#FFD1E1" />
        <rect x="-50" y="0" width="22" height="82" rx="4" fill="#FFC2D7" />
        <rect x="28" y="0" width="22" height="82" rx="4" fill="#FFC2D7" />
        <path d="M-54,2 L-39,-30 L-24,2Z" fill="#B49CF0" />
        <path d="M24,2 L39,-30 L54,2Z" fill="#B49CF0" />
        <path d="M-12,82 L-12,58 A12,12 0 0,1 12,58 L12,82Z" fill="#B49CF0" />
        <rect x="-4" y="-14" width="2.5" height="36" fill="#9A86D8" />
        <g className="bd-sway" style={{ ...t('2.4s'), transformOrigin: '-2px -14px' }}>
          <path d="M-1.5,-14 L20,-8 L-1.5,-2Z" fill="#FF9EB8" />
        </g>
        <rect x="-24" y="12" width="48" height="10" fill="#FFD1E1" />
      </g>

      {/* Magic sparkles drifting up from the meadow */}
      {[
        [40, '7s', '0s'],
        [110, '9s', '-3s'],
        [170, '8s', '-6s'],
        [230, '10s', '-2s'],
        [350, '7.5s', '-4.5s'],
      ].map(([x, d, delay], i) => (
        <g key={i} className="bd-rise" style={t(d as string, delay as string)}>
          <Sparkle x={x as number} y={590} s={0.55} color="#FFFFFF" />
        </g>
      ))}
    </Scene>
  );
}

// --- Monster: a minty, bubbly swamp with peeking eyes --------------------------
/** A pair of googly eyes peeking out of a bush, blinking now and then. */
function Eyes({ x, y, d, delay }: { x: number; y: number; d: string; delay: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="bd-blink" style={t(d, delay)}>
        <circle cx="-9" cy="0" r="8" fill="#FFFFFF" />
        <circle cx="9" cy="0" r="8" fill="#FFFFFF" />
        <circle cx="-7.5" cy="1.5" r="3.6" fill="#2B2A32" />
        <circle cx="10.5" cy="1.5" r="3.6" fill="#2B2A32" />
      </g>
    </g>
  );
}

function MonsterWorld() {

  return (
    <Scene>
      <defs>
        <linearGradient id="bd-monster-sky" x1="0" y1="0" x2="0" y2="600" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#D3F5E6" />
          <stop offset="0.6" stopColor="#F1FBEA" />
          <stop offset="1" stopColor="#FFF5C9" />
        </linearGradient>
        <pattern id="bd-dots" width="34" height="34" patternUnits="userSpaceOnUse">
          <circle cx="8" cy="8" r="3" fill="#FFFFFF" opacity="0.4" />
          <circle cx="25" cy="25" r="2" fill="#FFFFFF" opacity="0.3" />
        </pattern>
      </defs>
      <rect x="-1200" y="-1400" width="2800" height="2000" fill="url(#bd-monster-sky)" />
      <rect x="-1200" y="-1400" width="2800" height="2000" fill="url(#bd-dots)" />

      {/* A cheerful sun with a face */}
      <g transform="translate(70 90)">
        <g className="bd-float" style={t('6s')}>
        <circle r="34" fill="#FFE07A" />
        <circle cx="-10" cy="-4" r="3.5" fill="#6B4E2E" />
        <circle cx="10" cy="-4" r="3.5" fill="#6B4E2E" />
        <path d="M-11,8 Q0,18 11,8" stroke="#6B4E2E" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      </g>

      <Cloud x={0} y={150} s={0.8} style={t('85s', '-40s')} />

      {/* Blobby hills, wobbling like jelly */}
      <g className="bd-wobble" style={{ ...t('7s'), transformOrigin: '200px 600px' }}>
        <path d="M-1200,470 L0,470 C40,420 100,430 140,465 C175,495 210,420 270,430 C330,440 360,470 400,450 L1600,450 L1600,600 L-1200,600Z" fill="#CBB0F5" />
      </g>
      <path d="M-1200,530 L0,530 C60,500 110,525 170,520 C240,514 280,490 340,505 C370,512 390,522 400,520 L1600,520 L1600,600 L-1200,600Z" fill="#8FDDC6" />

      {/* Bushes with someone peeking out */}
      <g>
        <circle cx="70" cy="505" r="34" fill="#7BCFA8" />
        <circle cx="100" cy="515" r="26" fill="#6CC49C" />
        <circle cx="330" cy="500" r="36" fill="#7BCFA8" />
        <circle cx="300" cy="514" r="24" fill="#6CC49C" />
        <circle cx="200" cy="560" r="30" fill="#6CC49C" />
      </g>
      <Eyes x={74} y={495} d="5s" delay="0s" />
      <Eyes x={332} y={490} d="6.5s" delay="-2s" />
      <Eyes x={200} y={552} d="4.2s" delay="-1s" />

      {/* Bubbles drifting up */}
      {[
        [40, 10, '9s', '0s'],
        [120, 7, '11s', '-4s'],
        [190, 12, '10s', '-7s'],
        [260, 8, '12s', '-2s'],
        [350, 11, '9.5s', '-5.5s'],
      ].map(([x, r, d, delay], i) => (
        <g key={i} className="bd-rise" style={t(d as string, delay as string)}>
          <circle cx={x as number} cy={590} r={r as number} fill="#FFFFFF" fillOpacity="0.35" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx={(x as number) - (r as number) * 0.35} cy={590 - (r as number) * 0.35} r={(r as number) * 0.25} fill="#FFFFFF" />
        </g>
      ))}
    </Scene>
  );
}

const WORLDS: Record<Theme, () => ReactNode> = {
  robot: RobotWorld,
  mystical: MysticalWorld,
  monster: MonsterWorld,
};

export function ThemeBackdrop({ theme }: { theme: Theme }) {
  const World = WORLDS[theme];
  if (!World) return null;

  return (
    // data-backdrop marks this as scenery, not something the child built, so a
    // capture can leave it out. A sticker has to be the creature alone.
    <div data-backdrop="true" className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      <World />
    </div>
  );
}
