import './CameraConsentModal.css';

interface CameraConsentModalProps {
  open: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export function CameraConsentModal({ open, onAccept, onDecline }: CameraConsentModalProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="consent-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-consent-title"
    >
      <div className="consent-dialog">
        <h2 id="camera-consent-title" className="consent-dialog__title">
          제스처 카메라 사용 안내 및 동의
        </h2>

        <ul className="consent-dialog__list">
          <li>카메라 영상은 브라우저 안에서만 처리되며 서버로 전송하지 않습니다.</li>
          <li>영상 파일이나 화면 캡처, 얼굴 이미지·좌표를 저장하지 않습니다.</li>
          <li>
            손가락 펴짐 여부와 자리 비움 보호를 위한 얼굴 존재 여부만 판단하며 좌표는 저장·로그하지
            않습니다.
          </li>
          <li>얼굴 인식, 감정 분석, 나이·성별 추정, 사용자 식별 기능은 사용하지 않습니다.</li>
        </ul>

        <p className="consent-dialog__note">
          카메라를 켜지 않으셔도 화면 버튼과 음성 명령으로 모든 기능을 동일하게 사용하실 수 있습니다.
        </p>

        <div className="consent-dialog__actions">
          <button type="button" className="consent-dialog__btn" onClick={onDecline}>
            동의하지 않음 (버튼·음성 사용)
          </button>
          <button
            type="button"
            className="consent-dialog__btn consent-dialog__btn--confirm"
            onClick={onAccept}
          >
            동의하고 카메라 켜기
          </button>
        </div>
      </div>
    </div>
  );
}
