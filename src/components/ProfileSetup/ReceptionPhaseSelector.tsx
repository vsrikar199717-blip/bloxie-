import type { PhonicsPhase, ReceptionPhase } from '../../types/profile';
import { PHASE_INFO, recommendReceptionPhase } from '../../types/profile';

interface ReceptionPhaseSelectorProps {
  childName: string;
  selectedPhases: PhonicsPhase[];
  onTogglePhase: (phase: PhonicsPhase) => void;
}

const RECEPTION_PHASES: ReceptionPhase[] = [2, 3, 4];

const TERM_LABEL: Record<ReceptionPhase, string> = {
  2: 'the autumn term',
  3: 'the spring term',
  4: 'the summer term',
};

function RecommendedBadge() {
  return (
    <div className="recommended-badge">
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <polygon
          points="6,1 7.5,4.2 11,4.6 8.5,7 9.1,10.5 6,8.8 2.9,10.5 3.5,7 1,4.6 4.5,4.2"
          fill="white"
        />
      </svg>
      Recommended
    </div>
  );
}

export function ReceptionPhaseSelector({
  childName,
  selectedPhases,
  onTogglePhase,
}: ReceptionPhaseSelectorProps) {
  const recommended = recommendReceptionPhase();

  const handleToggle = (phase: PhonicsPhase) => {
    // Prevent unchecking if it's the only selected phase
    if (selectedPhases.length === 1 && selectedPhases.includes(phase)) {
      return;
    }
    onTogglePhase(phase);
  };

  return (
    <div>
      <div className="reception-phase-heading">
        <h1 className="font-display">Which sounds is {childName || 'your child'} learning?</h1>
        <p className="subtext">
          Most Reception classes are on Phase {recommended} during {TERM_LABEL[recommended]}.
          Tick the one they’re on, plus any earlier phases to revise – you can change this later.
        </p>
      </div>

      <div className="reception-phase-cards">
        {RECEPTION_PHASES.map((phase) => {
          const { title, description } = PHASE_INFO[phase];
          const isSelected = selectedPhases.includes(phase);

          return (
            <button
              key={phase}
              onClick={() => handleToggle(phase)}
              className={`reception-phase-card ${isSelected ? 'selected' : ''}`}
              aria-pressed={isSelected}
            >
              {phase === recommended && <RecommendedBadge />}
              <div className="phase-row-badge">Phase {phase}</div>
              <div style={{ flex: 1, textAlign: 'left' }}>
                <h3>{title}</h3>
                <p className="description">{description}</p>
              </div>
              <div className={`check-indicator ${isSelected ? 'checked' : ''}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
