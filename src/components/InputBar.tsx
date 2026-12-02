import { useState, type FormEvent, type KeyboardEvent } from 'react';
import './InputBar.css';

interface InputBarProps {
  submitting: boolean;
  isClarifying: boolean;
  isListening: boolean;
  wakeWordEnabled: boolean;
  recognitionSupported: boolean;
  micPermissionDenied: boolean;
  speakEnabled: boolean;
  synthesisSupported: boolean;
  validationMessage: string | null;
  onToggleListening: () => void;
  onStopListening: () => void;
  onToggleWakeWord: () => void;
  onToggleSpeak: () => void;
  onSubmitCommand: (text: string) => Promise<void>;
}

export function InputBar({
  submitting,
  isClarifying,
  isListening,
  wakeWordEnabled,
  recognitionSupported,
  micPermissionDenied,
  speakEnabled,
  synthesisSupported,
  validationMessage,
  onToggleListening,
  onStopListening,
  onToggleWakeWord,
  onToggleSpeak,
  onSubmitCommand,
}: InputBarProps) {
  const [text, setText] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitted = text;
    await onSubmitCommand(submitted);
    if (submitted.trim().length > 0) {
      setText('');
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Escape' && isListening) {
      event.preventDefault();
      onStopListening();
    }
  };

  const micDisabled = submitting || !recognitionSupported || micPermissionDenied;

  return (
    <div className="input-bar-wrap">
      {validationMessage && (
        <p className="input-bar__notice" role="alert">
          {validationMessage}
        </p>
      )}

      <form
        className="input-bar"
        aria-label="명령 입력 바"
        onSubmit={handleSubmit}
        onKeyDown={handleKeyDown}
      >
        <label htmlFor="vivi-command-input" className="sr-only">
          명령 입력
        </label>
        <input
          id="vivi-command-input"
          className="input-bar__field"
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={
            isListening
              ? '음성을 듣고 있습니다...'
              : isClarifying
                ? '질문에 대한 답변을 입력해 주세요'
                : '명령을 입력해 주세요 (예: 오늘 할 일 보여줘)'
          }
          autoComplete="off"
          disabled={submitting}
        />

        <div className="input-bar__actions">
          <button
            type="button"
            className={`input-bar__btn ${
              wakeWordEnabled ? 'input-bar__btn--wake-on' : 'input-bar__btn--wake'
            }`}
            aria-pressed={wakeWordEnabled}
            aria-label={wakeWordEnabled ? '호출어 비비야 대기 끄기' : '호출어 비비야 대기 켜기'}
            disabled={micDisabled}
            onClick={onToggleWakeWord}
            title="켜 두면 '비비야'라고 부를 때 바로 깨어나 대답합니다"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {wakeWordEnabled ? '호출어 켜짐' : '"비비야" 대기'}
          </button>

          <button
            type="button"
            className={`input-bar__btn ${
              isListening ? 'input-bar__btn--listening' : 'input-bar__btn--listen'
            }`}
            aria-pressed={isListening}
            aria-label={isListening ? '음성 듣기 중지' : '음성 듣기 시작'}
            disabled={micDisabled}
            onClick={onToggleListening}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Z"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M19 11a7 7 0 0 1-14 0M12 18v3m-3 0h6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {isListening ? '듣기 중지' : '듣기'}
          </button>

          <button
            type="button"
            className={`input-bar__btn ${
              speakEnabled ? 'input-bar__btn--speaking' : 'input-bar__btn--speak'
            }`}
            aria-pressed={speakEnabled}
            aria-label={speakEnabled ? '응답 읽어 주기 끄기' : '응답 읽어 주기 켜기'}
            disabled={!synthesisSupported}
            onClick={onToggleSpeak}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M11 5 6 9H3v6h3l5 4V5Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {speakEnabled ? '읽기 켜짐' : '읽기 꺼짐'}
          </button>

          <button
            type="submit"
            className="input-bar__btn input-bar__btn--submit"
            disabled={submitting}
          >
            {submitting ? '해석 중...' : '전송'}
          </button>
        </div>
      </form>
    </div>
  );
}
