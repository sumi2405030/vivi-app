import './AwayMaskOverlay.css';

interface AwayMaskOverlayProps {
  visible: boolean;
  onTurnOffCamera: () => void;
}

export function AwayMaskOverlay({ visible, onTurnOffCamera }: AwayMaskOverlayProps) {
  if (!visible) {
    return null;
  }

  return (
    <div
      className="away-mask-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="away-mask-title"
    >
      <div className="away-mask-card">
        <span className="away-mask-card__badge">자리 이탈 보호 (가림)</span>
        <h2 id="away-mask-title" className="away-mask-card__title">
          60초 동안 자리가 비어 화면을 가렸습니다
        </h2>
        <p className="away-mask-card__desc">
          음성 응답도 일시 중지되었습니다. 목록 데이터는 안전하게 보관 중이며, 화면 앞으로 돌아오시면
          자동으로 가림이 해제됩니다.
        </p>
        <button type="button" className="away-mask-card__btn" onClick={onTurnOffCamera}>
          카메라 끄기
        </button>
      </div>
    </div>
  );
}
