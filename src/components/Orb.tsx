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
        <div className="orb-ring orb-ring--outer" aria-hidden="true" />
        <div className="orb-ring" aria-hidden="true" />
        <div className="orb-core" aria-hidden="true" />
      </div>

      <div className="orb-meta">
        <span className="orb-badge" role="status" aria-live="polite">
          <span className="orb-badge__dot" aria-hidden="true" />
          {stateLabel}
        </span>
        <p className="orb-prompt">{guidanceText}</p>
      </div>
    </section>
  );
}
