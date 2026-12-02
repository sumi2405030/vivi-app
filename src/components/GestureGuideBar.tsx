import './GestureGuideBar.css';

export function GestureGuideBar() {
  return (
    <div className="gesture-bar" role="region" aria-label="제스처 안내 바">
      <span className="gesture-bar__item">
        <span className="gesture-bar__icon gesture-bar__icon--approve" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path
              d="M7 11v9H4v-9h3Zm3 9h7.2a2 2 0 0 0 1.96-1.6l1.1-5.5A2 2 0 0 0 18.3 10H14V6.2A2.2 2.2 0 0 0 11.8 4L10 10.5V20Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        엄지 척 2초: 승인
      </span>

      <span className="gesture-bar__item">
        <span className="gesture-bar__icon gesture-bar__icon--reject" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <rect
              x="5"
              y="7"
              width="14"
              height="12"
              rx="4"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path d="M9 11h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </span>
        주먹: 거절
      </span>

      <span className="gesture-bar__item">
        <span className="gesture-bar__icon gesture-bar__icon--cancel" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path
              d="M6 12V6m4 6V4m4 8V5m4 9V8m0 6a6 6 0 0 1-12 0v-2"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </span>
        손바닥: 취소
      </span>

      <span className="gesture-bar__item">
        <span className="gesture-bar__icon gesture-bar__icon--next" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 13V4m0 0-3 3m3-3 3 3M7 13h10v4a5 5 0 0 1-10 0v-4Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        검지: 다음
      </span>

      <span className="gesture-bar__note">버튼 · 키보드로도 동일하게 제어하실 수 있습니다.</span>
    </div>
  );
}
