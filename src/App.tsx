import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiRequestError,
  fetchCurrentUser,
  loginWithEmail,
  logoutSession,
  signupWithEmail,
} from './api/auth';
import { executePlanApi, fetchWeather, interpretCommandApi } from './api/workspace';
import './App.css';
import { AssistantStage } from './components/AssistantStage';
import { AuthPanel, type AuthMode } from './components/AuthPanel';
import { AwayMaskOverlay } from './components/AwayMaskOverlay';
import { CameraConsentModal } from './components/CameraConsentModal';
import { GestureGuideBar } from './components/GestureGuideBar';
import { InputBar } from './components/InputBar';
import { Orb, type ViviVisualState } from './components/Orb';
import { Starfield } from './components/Starfield';
import { TimelinePanel, type CrudTab } from './components/TimelinePanel';
import { useEventStream } from './hooks/useEventStream';
import { useHandGesture } from './hooks/useHandGesture';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';
import type {
  AssistantPlan,
  ChatEntry,
  MorningBriefingSummary,
  WeatherData,
} from './types/assistant';
import type { AuthScreenState, AuthUser } from './types/auth';
import type { GestureAction } from './utils/gesture';

export function App() {
  const [authState, setAuthState] = useState<AuthScreenState>('checking');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [activePlan, setActivePlan] = useState<AssistantPlan | null>(null);
  const [activeQuestion, setActiveQuestion] = useState<string | null>(null);
  const [interpreting, setInterpreting] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [inputNotice, setInputNotice] = useState<string | null>(null);
  const [timelineTab, setTimelineTab] = useState<CrudTab>('tasks');
  const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);
  const [focusedStepIndex, setFocusedStepIndex] = useState(0);
  const [cameraConsented, setCameraConsented] = useState(false);
  const [awayDetectionEnabled, setAwayDetectionEnabled] = useState(true);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [briefingSummary, setBriefingSummary] = useState<MorningBriefingSummary>({
    todayEventCount: 0,
    nextTodayEventTitle: null,
    pendingTaskCount: 0,
    totalTaskCount: 0,
  });

  const speakReplyRef = useRef<(text: string) => void>(() => {});
  const gestureHandlersRef = useRef<{
    approve: () => Promise<void>;
    reject: () => Promise<void>;
    cancel: () => void;
    next: () => void;
  }>({
    approve: async () => {},
    reject: async () => {},
    cancel: () => {},
    next: () => {},
  });

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const currentUser = await fetchCurrentUser();
        if (!active) return;
        setUser(currentUser);
        setAuthState('logged_in');
      } catch (error) {
        if (!active) return;
        setUser(null);
        if (error instanceof ApiRequestError && error.code === 'SESSION_EXPIRED') {
          setAuthState('session_expired');
          setErrorMessage(error.message);
        } else {
          setAuthState('logged_out');
        }
      }
    }

    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  const loadWeather = useCallback(async (city: string): Promise<{ ok: boolean; reply: string }> => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const data = await fetchWeather(city);
      setWeather(data);
      return {
        ok: true,
        reply: `${data.city}의 현재 날씨는 ${data.condition_text}, 기온은 ${data.temperature_c}°C입니다.`,
      };
    } catch (error) {
      const fallbackMsg =
        error instanceof ApiRequestError
          ? error.message
          : '날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
      setWeatherError(fallbackMsg);
      return { ok: false, reply: fallbackMsg };
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authState !== 'logged_in') {
      return;
    }
    void loadWeather('Seoul');
  }, [authState, loadWeather]);

  const handleCommandSubmit = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        const notice = '명령 내용을 입력해 주세요.';
        setInputNotice(notice);
        speakReplyRef.current(notice);
        return;
      }

      setInputNotice(null);

      // 제스처 대체 음성·텍스트 명령: 승인 / 거절 / 취소 / 다음
      if (activePlan) {
        if (
          activePlan.status === 'awaiting_approval' &&
          /^(승인|승인해\s*줘|승인하기|확인)$/.test(trimmed)
        ) {
          await gestureHandlersRef.current.approve();
          return;
        }
        if (
          activePlan.status === 'awaiting_approval' &&
          /^(거절|거절해\s*줘|거절하기)$/.test(trimmed)
        ) {
          await gestureHandlersRef.current.reject();
          return;
        }
        if (/^(취소|취소해\s*줘|취소하기)$/.test(trimmed)) {
          gestureHandlersRef.current.cancel();
          return;
        }
        if (/^(다음|다음\s*항목|다음\s*단계)$/.test(trimmed)) {
          gestureHandlersRef.current.next();
          return;
        }
      }

      const contextPlanId = activePlan?.status === 'clarifying' ? activePlan.id : null;

      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, sender: 'user', text: trimmed },
      ]);
      setInterpreting(true);

      try {
        const res = await interpretCommandApi(trimmed, contextPlanId);
        setActivePlan(res.plan);
        setActiveQuestion(res.question ?? null);

        if (res.plan.intent === 'list_tasks') setTimelineTab('tasks');
        else if (res.plan.intent === 'list_memos') setTimelineTab('memos');
        else if (res.plan.intent === 'list_events') setTimelineTab('events');

        if (res.plan.intent === 'get_weather') {
          const targetCity =
            typeof res.plan.slots?.city === 'string' && res.plan.slots.city.trim()
              ? res.plan.slots.city
              : 'Seoul';
          const weatherOutcome = await loadWeather(targetCity);
          setMessages((prev) => [
            ...prev,
            { id: `v_${Date.now()}`, sender: 'vivi', text: weatherOutcome.reply },
          ]);
          speakReplyRef.current(weatherOutcome.reply);
        } else {
          setMessages((prev) => [
            ...prev,
            { id: `v_${Date.now()}`, sender: 'vivi', text: res.reply_text },
          ]);
          speakReplyRef.current(res.question ?? res.reply_text);
        }
      } catch (error) {
        if (error instanceof ApiRequestError) {
          if (error.code === 'SESSION_EXPIRED' || error.status === 401) {
            setUser(null);
            setAuthState('session_expired');
            setErrorMessage(error.message);
            return;
          }
          setInputNotice(error.message);
          setMessages((prev) => [
            ...prev,
            { id: `v_${Date.now()}`, sender: 'vivi', text: error.message },
          ]);
          speakReplyRef.current(error.message);
        } else {
          const fallback = '명령 해석 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
          setInputNotice(fallback);
          speakReplyRef.current(fallback);
        }
      } finally {
        setInterpreting(false);
      }
    },
    [activePlan],
  );

  const voiceStopRef = useRef<() => void>(() => {});

  const handGesture = useHandGesture({
    enabled: authState === 'logged_in',
    awayDetectionEnabled,
    onAwayMasked: () => {
      voiceStopRef.current();
    },
    onGestureConfirmed: (gesture: GestureAction) => {
      if (gesture === 'approve') {
        void gestureHandlersRef.current.approve();
      } else if (gesture === 'reject') {
        void gestureHandlersRef.current.reject();
      } else if (gesture === 'cancel') {
        gestureHandlersRef.current.cancel();
      } else if (gesture === 'next') {
        gestureHandlersRef.current.next();
      }
    },
  });

  const handleWakeWord = useCallback(() => {
    const wakeMsg = '네, 비비입니다. 무엇을 도와드릴까요?';
    setInputNotice(null);
    setMessages((prev) => [...prev, { id: `v_${Date.now()}`, sender: 'vivi', text: wakeMsg }]);
    speakReplyRef.current(wakeMsg);
  }, []);

  const voice = useVoiceAssistant({
    onTranscript: handleCommandSubmit,
    onWakeWord: handleWakeWord,
    voiceBlocked: handGesture.isMasked,
  });
  speakReplyRef.current = voice.speakReply;
  voiceStopRef.current = voice.stopListening;

  const sseStatus = useEventStream({
    enabled: authState === 'logged_in',
    onPlanCreated: (incomingPlan) => {
      setActivePlan(incomingPlan);
      if (incomingPlan.status === 'clarifying') {
        const questionText =
          typeof incomingPlan.slots?.raw_text === 'string'
            ? '확인이 필요한 항목이 있습니다. 답변을 입력해 주세요.'
            : null;
        if (questionText) {
          setActiveQuestion(questionText);
        }
      } else {
        setActiveQuestion(null);
      }
    },
    onPlanUpdated: (updatedPlan) => {
      if (updatedPlan.status === 'rejected') {
        setActivePlan((prev) => (prev?.id === updatedPlan.id ? null : prev));
        setActiveQuestion(null);
      } else {
        setActivePlan(updatedPlan);
      }
    },
    onDataChanged: () => {
      setTimelineRefreshKey((prev) => prev + 1);
    },
    onAuthLost: () => {
      setUser(null);
      setActivePlan(null);
      setActiveQuestion(null);
      setAuthState('session_expired');
      setErrorMessage('인증이 만료되었습니다. 다시 로그인해 주세요.');
    },
  });

  const handleModeChange = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setErrorMessage(null);
    setAuthState(nextMode === 'signup' ? 'signing_up' : 'logged_out');
  };

  const handleAuthSubmit = async (email: string, password: string) => {
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const authenticatedUser =
        authMode === 'signup'
          ? await signupWithEmail(email, password)
          : await loginWithEmail(email, password);

      setUser(authenticatedUser);
      setAuthState('logged_in');
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('네트워크 상태를 확인하신 뒤 다시 시도해 주세요.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    voice.stopListening();
    handGesture.stopCamera();
    try {
      await logoutSession();
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'SESSION_EXPIRED') {
        setErrorMessage(error.message);
      }
    } finally {
      setUser(null);
      setMessages([]);
      setActivePlan(null);
      setActiveQuestion(null);
      setFocusedStepIndex(0);
      setCameraConsented(false);
      setConsentModalOpen(false);
      setInputNotice(null);
      setWeather(null);
      setWeatherError(null);
      voice.clearVoiceNotice();
      setAuthMode('login');
      setAuthState('logged_out');
      setSubmitting(false);
    }
  };

  const handleDismissPlan = () => {
    setActivePlan(null);
    setActiveQuestion(null);
    setFocusedStepIndex(0);
    setInputNotice(null);
  };

  const handleCancelPlan = () => {
    // 손바닥 취소 / 취소 버튼 / 취소 음성: 사이드 동작 없이 대기로 복귀
    if (voice.isListening) {
      voice.stopListening();
    }
    if (!activePlan) return;
    setActivePlan(null);
    setActiveQuestion(null);
    setFocusedStepIndex(0);
    setInputNotice(null);
    const cancelMsg = '요청을 취소하고 대기 상태로 돌아왔습니다.';
    setMessages((prev) => [...prev, { id: `v_${Date.now()}`, sender: 'vivi', text: cancelMsg }]);
    voice.speakReply(cancelMsg);
  };

  const handleNextStep = () => {
    if (!activePlan) return;
    const stepCount = activePlan.steps.length;
    if (stepCount > 0) {
      setFocusedStepIndex((prev) => (prev + 1) % stepCount);
    } else {
      setTimelineTab((prev) =>
        prev === 'tasks'
          ? 'memos'
          : prev === 'memos'
            ? 'events'
            : prev === 'events'
              ? 'decisions'
              : prev === 'decisions'
                ? 'logs'
                : 'tasks',
      );
    }
  };

  const handleApprovePlan = async () => {
    if (!activePlan || activePlan.status !== 'awaiting_approval' || executing) return;
    setExecuting(true);
    setInputNotice(null);

    try {
      const res = await executePlanApi(activePlan.id, true);
      setActivePlan(res.plan);
      setActiveQuestion(null);
      setTimelineRefreshKey((prev) => prev + 1);
      if (res.result?.resource) {
        setTimelineTab(res.result.resource);
      }
      setMessages((prev) => [
        ...prev,
        { id: `v_${Date.now()}`, sender: 'vivi', text: res.reply_text },
      ]);
      voice.speakReply(res.reply_text);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.code === 'SESSION_EXPIRED' || error.status === 401) {
          setUser(null);
          setAuthState('session_expired');
          setErrorMessage(error.message);
          return;
        }
        setInputNotice(error.message);
        setTimelineRefreshKey((prev) => prev + 1);
        setActivePlan(null);
        setMessages((prev) => [
          ...prev,
          { id: `v_${Date.now()}`, sender: 'vivi', text: error.message },
        ]);
        voice.speakReply(error.message);
      } else {
        setInputNotice('계획 실행 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setExecuting(false);
    }
  };

  const handleRejectPlan = async () => {
    if (!activePlan || activePlan.status !== 'awaiting_approval' || executing) return;
    setExecuting(true);
    setInputNotice(null);

    try {
      const res = await executePlanApi(activePlan.id, false, 'reject');
      setActivePlan(null);
      setActiveQuestion(null);
      setTimelineRefreshKey((prev) => prev + 1);
      setMessages((prev) => [
        ...prev,
        { id: `v_${Date.now()}`, sender: 'vivi', text: res.reply_text },
      ]);
      voice.speakReply(res.reply_text);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setInputNotice(error.message);
      } else {
        setInputNotice('계획 거절 처리 중 오류가 발생했습니다.');
      }
    } finally {
      setExecuting(false);
    }
  };

  gestureHandlersRef.current = {
    approve: handleApprovePlan,
    reject: handleRejectPlan,
    cancel: handleCancelPlan,
    next: handleNextStep,
  };

  const handleCameraButtonClick = () => {
    if (handGesture.cameraActive) {
      handGesture.stopCamera();
      return;
    }
    if (!cameraConsented) {
      setConsentModalOpen(true);
      return;
    }
    void handGesture.startCamera();
  };

  const handleAcceptCameraConsent = () => {
    setCameraConsented(true);
    setConsentModalOpen(false);
    void handGesture.startCamera();
  };

  const activeValidationMessage = inputNotice ?? voice.voiceNotice ?? handGesture.cameraError;

  const workspaceOrbState: ViviVisualState = voice.isListening
    ? 'listen'
    : executing
      ? 'approve'
      : interpreting
        ? 'think'
        : activeValidationMessage
          ? 'alert'
          : activePlan?.status === 'clarifying'
            ? 'think'
            : activePlan?.status === 'awaiting_approval'
              ? 'approve'
              : activePlan?.status === 'completed'
                ? 'done'
                : 'idle';

  const workspaceOrbLabel = voice.isListening
    ? '듣는 중'
    : executing
      ? '실행 중'
      : interpreting
        ? '해석 중'
        : activeValidationMessage
          ? '안내 확인'
          : activePlan?.status === 'clarifying'
            ? '질문 대기'
            : activePlan?.status === 'awaiting_approval'
              ? '승인 대기'
              : activePlan?.status === 'completed'
                ? '조회 확인'
                : '대기 중';

  const workspaceOrbGuidance = voice.isListening
    ? '말씀을 듣고 있습니다. 완료되시면 잠시 기다리시거나 듣기 버튼을 다시 눌러 주세요.'
    : executing
      ? '승인하신 계획을 안전하게 실행하고 있습니다.'
      : interpreting
        ? '명령을 규칙 기반으로 해석하고 있습니다.'
        : activePlan?.status === 'clarifying'
          ? '확인이 필요한 항목이 있습니다. 아래 질문 카드에 답해 주세요.'
          : activePlan?.status === 'awaiting_approval'
            ? '계획 카드를 확인하신 뒤 승인 또는 거절을 선택해 주세요.'
            : voice.wakeWordEnabled
              ? '호출어 대기 중입니다. "비비야"라고 부르시거나 아래 입력창으로 말씀해 주세요.'
              : '무엇을 도와드릴까요? "비비야" 대기 또는 듣기 버튼·입력창으로 말씀해 주세요.';

  const authOrbState: ViviVisualState =
    authState === 'checking'
      ? 'think'
      : errorMessage || authState === 'session_expired'
        ? 'alert'
        : 'idle';

  const authOrbLabel =
    authState === 'checking'
      ? '세션 확인 중'
      : authState === 'signing_up'
        ? '회원가입'
        : authState === 'session_expired'
          ? '세션 만료'
          : '로그인 대기';

  const authOrbGuidance =
    authState === 'checking'
      ? '로그인 세션을 확인하고 있습니다.'
      : '본인 데이터 보호를 위해 로그인 또는 회원가입을 진행해 주세요.';

  const rootOrbState = authState === 'logged_in' ? workspaceOrbState : authOrbState;

  return (
    <>
      <Starfield />

      <div className="vivi-layout" data-vivi-state={rootOrbState}>
        <header className="vivi-header">
          <div className="vivi-brand">
            <span className="vivi-brand__code">VIVI</span>
            <span className="vivi-brand__name">비비 개인 비서</span>
          </div>

          <div className="vivi-header__right">
            <div
              className={`vivi-camera-status ${
                handGesture.cameraActive ? 'vivi-camera-status--active' : ''
              }`}
              role="status"
              aria-live="polite"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v2.5l3.5-2.1A1 1 0 0 1 22 8.26v7.48a1 1 0 0 1-1.5.86L17 14.5V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
              <span
                className={`vivi-camera-status__dot ${
                  handGesture.cameraActive ? 'vivi-camera-status__dot--active' : ''
                }`}
                aria-hidden="true"
              />
              {handGesture.cameraActive
                ? '카메라 켜짐 (브라우저 내 처리)'
                : '카메라 꺼짐 (브라우저 내 처리 원칙)'}
            </div>

            {authState === 'logged_in' && (
              <button
                type="button"
                className={`vivi-camera-btn ${
                  handGesture.cameraActive ? 'vivi-camera-btn--off' : ''
                }`}
                onClick={handleCameraButtonClick}
                disabled={handGesture.cameraLoading}
              >
                {handGesture.cameraLoading
                  ? '카메라 준비 중...'
                  : handGesture.cameraActive
                    ? '카메라 끄기'
                    : '카메라 켜기'}
              </button>
            )}

            {authState === 'logged_in' && (
              <button
                type="button"
                role="switch"
                aria-checked={awayDetectionEnabled}
                className={`vivi-away-toggle ${
                  awayDetectionEnabled ? 'vivi-away-toggle--on' : ''
                }`}
                onClick={() => setAwayDetectionEnabled((prev) => !prev)}
                title="얼굴 존재 여부를 확인해 60초 자리 비움 시 화면을 가립니다 (설정 끄기 시 카메라 종료)"
              >
                자리 비움 감지: {awayDetectionEnabled ? '켜짐' : '꺼짐'}
              </button>
            )}

            {authState === 'logged_in' && user && (
              <>
                <span
                  className={`vivi-sse-status ${
                    sseStatus === 'connected' ? 'vivi-sse-status--connected' : ''
                  }`}
                  role="status"
                  aria-live="polite"
                >
                  <span className="vivi-sse-status__dot" aria-hidden="true" />
                  {sseStatus === 'connected' ? '실시간 연결됨' : '연결 중'}
                </span>
                <span className="vivi-user-email">{user.email}</span>
                <button
                  type="button"
                  className="vivi-logout-btn"
                  onClick={() => void handleLogout()}
                  disabled={submitting}
                >
                  로그아웃
                </button>
              </>
            )}
          </div>
        </header>

        {authState === 'logged_in' ? (
          <>
            <main
              className={
                handGesture.isMasked ? 'vivi-main vivi-masked-blur' : 'vivi-main'
              }
              aria-hidden={handGesture.isMasked}
            >
              <AssistantStage
                orbState={workspaceOrbState}
                orbLabel={workspaceOrbLabel}
                orbGuidance={workspaceOrbGuidance}
                weather={weather}
                weatherLoading={weatherLoading}
                weatherError={weatherError}
                briefingSummary={briefingSummary}
                messages={messages}
                activePlan={activePlan}
                activeQuestion={activeQuestion}
                focusedStepIndex={focusedStepIndex}
                executing={executing}
                cameraActive={handGesture.cameraActive}
                cameraVideoRef={handGesture.videoRef}
                gestureState={handGesture.gestureState}
                candidateGesture={handGesture.candidateGesture}
                gestureProgressPct={handGesture.holdProgressPct}
                onApprovePlan={handleApprovePlan}
                onRejectPlan={handleRejectPlan}
                onCancelPlan={handleCancelPlan}
                onNextStep={handleNextStep}
                onDismissPlan={handleDismissPlan}
                onQuickCommand={handleCommandSubmit}
                onRetryWeather={() => void loadWeather(weather?.query_city ?? 'Seoul')}
              />
              <TimelinePanel
                activeTab={timelineTab}
                onTabChange={setTimelineTab}
                userEmail={user?.email}
                refreshKey={timelineRefreshKey}
                onSummaryChange={setBriefingSummary}
              />
            </main>

            <footer
              className={
                handGesture.isMasked ? 'vivi-footer vivi-masked-blur' : 'vivi-footer'
              }
              aria-hidden={handGesture.isMasked}
            >
              <InputBar
                submitting={interpreting}
                isClarifying={activePlan?.status === 'clarifying'}
                isListening={voice.isListening}
                wakeWordEnabled={voice.wakeWordEnabled}
                recognitionSupported={voice.recognitionSupported}
                micPermissionDenied={voice.micPermissionDenied}
                speakEnabled={voice.speakEnabled}
                synthesisSupported={voice.synthesisSupported}
                validationMessage={activeValidationMessage}
                onToggleListening={() => {
                  setInputNotice(null);
                  voice.toggleListening();
                }}
                onStopListening={voice.stopListening}
                onToggleWakeWord={voice.toggleWakeWord}
                onToggleSpeak={voice.toggleSpeak}
                onSubmitCommand={handleCommandSubmit}
              />
              <GestureGuideBar />
            </footer>
          </>
        ) : authState === 'checking' ? (
          <main className="vivi-main">
            <Orb state="think" stateLabel={authOrbLabel} guidanceText={authOrbGuidance} />
          </main>
        ) : (
          <>
            <main className="vivi-auth-stage">
              <Orb state={authOrbState} stateLabel={authOrbLabel} guidanceText={authOrbGuidance} />
              <AuthPanel
                mode={authMode}
                sessionExpired={authState === 'session_expired'}
                submitting={submitting}
                errorMessage={errorMessage}
                onModeChange={handleModeChange}
                onSubmit={handleAuthSubmit}
              />
            </main>
            <footer className="vivi-footer" aria-hidden="true" />
          </>
        )}
      </div>

      <CameraConsentModal
        open={consentModalOpen}
        onAccept={handleAcceptCameraConsent}
        onDecline={() => setConsentModalOpen(false)}
      />

      <AwayMaskOverlay
        visible={authState === 'logged_in' && handGesture.isMasked}
        onTurnOffCamera={handGesture.stopCamera}
      />
    </>
  );
}

export default App;
