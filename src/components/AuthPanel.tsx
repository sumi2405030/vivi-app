import { useState, type FormEvent } from 'react';
import './AuthPanel.css';

export type AuthMode = 'login' | 'signup';

interface AuthPanelProps {
  mode: AuthMode;
  sessionExpired: boolean;
  submitting: boolean;
  errorMessage: string | null;
  onModeChange: (nextMode: AuthMode) => void;
  onSubmit: (email: string, password: string) => Promise<void>;
}

export function AuthPanel({
  mode,
  sessionExpired,
  submitting,
  errorMessage,
  onModeChange,
  onSubmit,
}: AuthPanelProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onSubmit(email, password);
  };

  return (
    <section className="auth-panel" aria-label={mode === 'login' ? '로그인' : '회원가입'}>
      <div className="auth-panel__tabs" role="tablist" aria-label="인증 방식 선택">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          className={`auth-panel__tab ${mode === 'login' ? 'auth-panel__tab--active' : ''}`}
          onClick={() => onModeChange('login')}
          disabled={submitting}
        >
          로그인
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          className={`auth-panel__tab ${mode === 'signup' ? 'auth-panel__tab--active' : ''}`}
          onClick={() => onModeChange('signup')}
          disabled={submitting}
        >
          회원가입
        </button>
      </div>

      <div className="auth-panel__header">
        <h1 className="auth-panel__title">
          {mode === 'login' ? '비비에 로그인해 주세요' : '비비 계정을 만들어 주세요'}
        </h1>
        <p className="auth-panel__subtitle">
          {sessionExpired
            ? '인증이 만료되었습니다. 안전을 위해 다시 로그인해 주세요.'
            : mode === 'login'
              ? '개인 일정과 기록은 로그인 후 안전하게 확인하실 수 있습니다.'
              : '가입 후 본인만의 비비 워크스페이스를 바로 이용하실 수 있습니다.'}
        </p>
      </div>

      <form className="auth-panel__form" onSubmit={handleSubmit} noValidate>
        <div className="auth-panel__field">
          <label htmlFor="auth-email" className="auth-panel__label">
            이메일
          </label>
          <input
            id="auth-email"
            className="auth-panel__input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="test1@example.com"
            autoComplete="email"
            disabled={submitting}
          />
        </div>

        <div className="auth-panel__field">
          <label htmlFor="auth-password" className="auth-panel__label">
            비밀번호
          </label>
          <input
            id="auth-password"
            className="auth-panel__input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="비밀번호를 입력해 주세요"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            disabled={submitting}
          />
          {mode === 'signup' && (
            <p className="auth-panel__hint">비밀번호는 최소 8자 이상으로 설정해 주세요.</p>
          )}
        </div>

        {errorMessage && (
          <p className="auth-panel__error" role="alert">
            {errorMessage}
          </p>
        )}

        <button type="submit" className="auth-panel__submit" disabled={submitting}>
          {submitting
            ? '처리 중입니다...'
            : mode === 'login'
              ? '로그인하기'
              : '회원가입하기'}
        </button>
      </form>
    </section>
  );
}
