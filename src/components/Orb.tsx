import './Orb.css';

export type ViviVisualState = 'idle' | 'listen' | 'think' | 'approve' | 'done' | 'alert';

interface OrbProps {
  state: ViviVisualState;
  stateLabel: string;
  guidanceText: string;
}

export function Orb({ state, stateLabel, guidanceText }: OrbProps) {
  return (
    <section className="orb-stage" aria-label="비비 상태 표시 영역">
      <div className="orb-shell" data-vivi-state={state}>
        <svg className="orb-reticle" viewBox="0 0 240 240" fill="none" aria-hidden="true">
          <circle
            cx="120"
            cy="120"
            r="112"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="1"
            strokeDasharray="3 7"
          />
          <circle
            cx="120"
            cy="120"
            r="98"
            stroke="currentColor"
            strokeOpacity="0.52"
            strokeWidth="1.5"
            strokeDasharray="48 18 14 22"
          />
          <line x1="120" y1="2" x2="120" y2="14" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.5" />
          <line x1="120" y1="226" x2="120" y2="238" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.5" />
          <line x1="2" y1="120" x2="14" y2="120" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.5" />
          <line x1="226" y1="120" x2="238" y2="120" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.5" />
        </svg>

        <div className="orb-ring orb-ring--outer" aria-hidden="true" />
        <div className="orb-ring orb-ring--arc" aria-hidden="true" />
        <div className="orb-ring" aria-hidden="true" />
        <div className="orb-core" aria-hidden="true">
          <span className="orb-core__iris" />
          <span className="orb-core__specular" />
        </div>
      </div>

      <div className="orb-meta">
        <span className="orb-telemetry">VIVI OPTICAL CORE // ONLINE</span>
        <span className="orb-badge" role="status" aria-live="polite">
          <span className="orb-badge__dot" aria-hidden="true" />
          {stateLabel}
        </span>
        <p className="orb-prompt">{guidanceText}</p>
      </div>
    </section>
  );
}
