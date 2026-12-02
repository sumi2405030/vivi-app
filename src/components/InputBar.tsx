import { useState, type FormEvent } from 'react';
import './InputBar.css';

interface InputBarProps {
  submitting: boolean;
  isClarifying: boolean;
  voiceChatEnabled: boolean;
  isListening: boolean;
  isUserSpeaking: boolean;
  liveTranscript: string;
  recognitionSupported: boolean;
  micPermissionDenied: boolean;
  speakEnabled: boolean;
  synthesisSupported: boolean;
  validationMessage: string | null;
  onToggleVoiceChat: () => void;
  onToggleSpeak: () => void;
  onSubmitCommand: (text: string) => Promise<void>;
}

export function InputBar({
  submitting,
  isClarifying,
  voiceChatEnabled,
  isListening,
  isUserSpeaking,
  liveTranscript,
  recognitionSupported,
  micPermissionDenied,
  speakEnabled,
  synthesisSupported,
  validationMessage,
  onToggleVoiceChat,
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

  const micDisabled = !recognitionSupported || micPermissionDenied;

  return (
    <div className="input-bar-wrap">
      {liveTranscript && (
        <p className="input-bar__live" role="status" aria-live="polite">
          <span className="input-bar__live-dot" aria-hidden="true" />
          끝까지 듣고 있습니다: &ldquo;{liveTranscript}&rdquo;
        </p>
      )}

      {validationMessage && (
        <p className="input-bar__notice" role="alert">
          {validationMessage}
        </p>
      )}

      <form className="input-bar" aria-label="명령 입력 바" onSubmit={handleSubmit}>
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
            isUserSpeaking
              ? '말씀이 끝날 때까지 기다리고 있습니다...'
              : isClarifying
                ? '질문에 대한 답변을 말씀하시거나 입력해 주세요'
                : voiceChatEnabled && isListening
                  ? '지금 바로 말씀하시거나 텍스트로 입력해 주세요'
                  : '명령을 입력해 주세요 (예: 오늘 서울 날씨 알려줘)'
          }
          autoComplete="off"
          disabled={submitting}
        />

        <div className="input-bar__actions">
          <button
            type="button"
            className={`input-bar__btn ${
              voiceChatEnabled
                ? isUserSpeaking
                  ? 'input-bar__btn--listening'
                  : 'input-bar__btn--live'
                : 'input-bar__btn--muted'
            }`}
            aria-pressed={voiceChatEnabled}
            aria-label={voiceChatEnabled ? '실시간 음성 대화 끄기' : '실시간 음성 대화 켜기'}
            disabled={micDisabled}
            onClick={onToggleVoiceChat}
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
            {voiceChatEnabled ? (isUserSpeaking ? '말씀 듣는 중' : '음성 대화 켜짐') : '음성 대화 꺼짐'}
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
            {speakEnabled ? '음성 응답 켜짐' : '음성 응답 꺼짐'}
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
