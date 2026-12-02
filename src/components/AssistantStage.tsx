import { useEffect, useRef, useState } from 'react';
import './AssistantStage.css';
import type {
  AssistantPlan,
  ChatEntry,
  MorningBriefingSummary,
  WeatherData,
} from '../types/assistant';
import type { GestureAction, GestureState } from '../utils/gesture';
import { MorningBriefingCard } from './MorningBriefingCard';
import { Orb, type ViviVisualState } from './Orb';

const HOLD_APPROVE_MS = 2000;

interface AssistantStageProps {
  orbState: ViviVisualState;
  orbLabel: string;
  orbGuidance: string;
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  briefingSummary: MorningBriefingSummary;
  messages: ChatEntry[];
  activePlan: AssistantPlan | null;
  activeQuestion: string | null;
  focusedStepIndex: number;
  executing: boolean;
  cameraActive: boolean;
  cameraVideoRef: React.RefObject<HTMLVideoElement | null>;
  gestureState: GestureState;
  candidateGesture: GestureAction | null;
  gestureProgressPct: number;
  onApprovePlan: () => Promise<void>;
  onRejectPlan: () => Promise<void>;
  onCancelPlan: () => void;
  onNextStep: () => void;
  onDismissPlan: () => void;
  onQuickCommand: (text: string) => Promise<void>;
  onRetryWeather: () => void;
}

const QUICK_PROMPTS = [
  '오늘 서울 날씨 알려줘',
  'JWT가 뭐야?',
  '지금 몇 시야?',
  '강남 맛집 찾아줘',
  '회의 감사 메일 답장 초안 써줘',
  '내일 오후 3시 팀 회의',
];

const INTENT_LABELS: Record<string, string> = {
  create_event: '일정 등록',
  list_events: '일정 조회',
  update_event: '일정 변경',
  delete_event: '일정 삭제',
  create_task: '할 일 추가',
  list_tasks: '할 일 조회',
  complete_task: '할 일 완료',
  update_task: '할 일 변경',
  delete_task: '할 일 삭제',
  create_memo: '메모 저장',
  list_memos: '메모 조회',
  update_memo: '메모 변경',
  delete_memo: '메모 삭제',
  get_weather: '날씨 조회',
  web_search: '웹 · 맛집 검색',
  draft_email: '메일 답장 초안',
  answer_question: '지식 · 질문 답변',
  chat_reply: '대화 응답',
  clarify: '추가 확인 질문',
};

const RISK_LABELS: Record<AssistantPlan['risk_level'], string> = {
  low: '위험도: 낮음',
  medium: '위험도: 보통',
  high: '위험도: 높음',
};

const GESTURE_LABELS: Record<GestureAction, string> = {
  approve: '엄지 척 (승인)',
  reject: '주먹 (거절)',
  cancel: '손바닥 (취소)',
  next: '검지 (다음)',
};

export function AssistantStage({
  orbState,
  orbLabel,
  orbGuidance,
  weather,
  weatherLoading,
  weatherError,
  briefingSummary,
  messages,
  activePlan,
  activeQuestion,
  focusedStepIndex,
  executing,
  cameraActive,
  cameraVideoRef,
  gestureState,
  candidateGesture,
  gestureProgressPct,
  onApprovePlan,
  onRejectPlan,
  onCancelPlan,
  onNextStep,
  onDismissPlan,
  onQuickCommand,
  onRetryWeather,
}: AssistantStageProps) {
  const [holdProgress, setHoldProgress] = useState(0);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);

  useEffect(() => {
    setCopiedDraft(false);
  }, [activePlan?.id]);

  const stopHold = () => {
    if (holdTimerRef.current !== null) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
    setHoldProgress(0);
  };

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        clearInterval(holdTimerRef.current);
      }
    };
  }, [activePlan?.id]);

  const startHold = () => {
    if (executing) return;
    stopHold();
    holdCompletedRef.current = false;
    holdStartRef.current = Date.now();

    holdTimerRef.current = setInterval(() => {
      if (holdStartRef.current === null) return;
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, Math.round((elapsed / HOLD_APPROVE_MS) * 100));
      setHoldProgress(pct);

      if (elapsed >= HOLD_APPROVE_MS) {
        holdCompletedRef.current = true;
        stopHold();
        void onApprovePlan();
      }
    }, 60);
  };

  const handleApproveClick = () => {
    if (holdCompletedRef.current) {
      holdCompletedRef.current = false;
      return;
    }
    void onApprovePlan();
  };

  return (
    <div className="assistant-stage">
      <Orb state={orbState} stateLabel={orbLabel} guidanceText={orbGuidance} />

      <MorningBriefingCard
        weather={weather}
        weatherLoading={weatherLoading}
        weatherError={weatherError}
        summary={briefingSummary}
        onRetryWeather={onRetryWeather}
      />

      {!activePlan && (
        <div className="quick-chips" role="group" aria-label="빠른 명령 예시">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="quick-chip"
              onClick={() => void onQuickCommand(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {cameraActive && (
        <section className="camera-preview" aria-label="제스처 인식용 로컬 카메라">
          <video
            ref={cameraVideoRef}
            className="camera-preview__video"
            autoPlay
            muted
            playsInline
            aria-label="제스처 인식용 로컬 카메라 미리보기 (저장 및 전송 없음)"
          />
          <div className="camera-preview__meta">
            <p className="camera-preview__title">브라우저 내 제스처 인식 활성 (미전송 · 미저장)</p>
            <p className="camera-preview__status">
              {candidateGesture
                ? `인식 중: ${GESTURE_LABELS[candidateGesture]} (${gestureProgressPct}%)`
                : gestureState === 'ignored'
                  ? '0.5초 미만 동작은 무시되었습니다.'
                  : '한 손을 카메라에 보여 주세요 (엄지 척 2초 승인)'}
            </p>
            {candidateGesture === 'approve' && gestureProgressPct > 0 && (
              <div
                className="assistant-card__hold-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={gestureProgressPct}
                aria-label="엄지 척 2초 승인 진행률"
              >
                <div
                  className="assistant-card__hold-fill"
                  style={{ width: `${gestureProgressPct}%` }}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {messages.length > 0 && (
        <div className="chat-stream" role="log" aria-label="대화 내역" aria-live="polite">
          {messages.map((entry) => (
            <div
              key={entry.id}
              className={`chat-bubble ${
                entry.sender === 'user' ? 'chat-bubble--user' : 'chat-bubble--vivi'
              }`}
            >
              {entry.text}
            </div>
          ))}
        </div>
      )}

      {activePlan && activePlan.status === 'clarifying' && (
        <section className="assistant-card assistant-card--question" aria-label="질문 카드">
          <div className="assistant-card__head">
            <span className="assistant-card__badge assistant-card__badge--question">
              질문 먼저
            </span>
            <span className="assistant-card__risk">명확화 대기</span>
          </div>
          <p className="assistant-card__body">
            {activeQuestion ?? '세부 내용을 조금 더 구체적으로 알려 주세요.'}
          </p>
          <div className="assistant-card__footer">
            <p className="assistant-card__notice">
              아래 입력창에 답변을 입력하시면 이어서 계획을 구성합니다.
            </p>
            <button type="button" className="assistant-card__btn" onClick={onDismissPlan}>
              질문 취소
            </button>
          </div>
        </section>
      )}

      {activePlan && activePlan.status !== 'clarifying' && (
        <section
          className={`assistant-card ${
            activePlan.status === 'completed'
              ? 'assistant-card--done'
              : 'assistant-card--plan'
          }`}
          aria-label="계획 카드"
        >
          <div className="assistant-card__head">
            <span
              className={`assistant-card__badge ${
                activePlan.status === 'completed'
                  ? 'assistant-card__badge--done'
                  : 'assistant-card__badge--plan'
              }`}
            >
              {activePlan.status === 'completed'
                ? `완료 · ${INTENT_LABELS[activePlan.intent] ?? activePlan.intent}`
                : (INTENT_LABELS[activePlan.intent] ?? activePlan.intent)}
            </span>
            <span className="assistant-card__risk">{RISK_LABELS[activePlan.risk_level]}</span>
          </div>

          {activePlan.steps.length > 0 && (
            <ol className="assistant-card__steps" aria-label="실행 단계 목록">
              {activePlan.steps.map((step, index) => (
                <li
                  key={step.order}
                  className={
                    index === focusedStepIndex ? 'assistant-card__step--focused' : undefined
                  }
                >
                  {step.description}
                </li>
              ))}
            </ol>
          )}

          {activePlan.intent === 'web_search' ? (
            <div className="assistant-card__rich">
              <p className="assistant-card__body">
                검색어: <strong>{String(activePlan.slots.query ?? '')}</strong>
              </p>
              <div className="assistant-card__actions">
                {typeof activePlan.slots.search_url === 'string' && (
                  <a
                    className="assistant-card__btn assistant-card__btn--approve assistant-card__link"
                    href={activePlan.slots.search_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Google에서 바로 열기
                  </a>
                )}
                {typeof activePlan.slots.naver_url === 'string' && (
                  <a
                    className="assistant-card__btn assistant-card__link"
                    href={activePlan.slots.naver_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Naver에서 바로 열기
                  </a>
                )}
              </div>
            </div>
          ) : activePlan.intent === 'draft_email' ? (
            <div className="assistant-card__rich">
              <p className="assistant-card__draft-subject">
                제목: {String(activePlan.slots.subject ?? '')}
              </p>
              <pre className="assistant-card__slots">{String(activePlan.slots.body ?? '')}</pre>
              <div className="assistant-card__actions">
                <button
                  type="button"
                  className="assistant-card__btn assistant-card__btn--approve"
                  onClick={() => {
                    const text = `제목: ${String(activePlan.slots.subject ?? '')}\n\n${String(activePlan.slots.body ?? '')}`;
                    void navigator.clipboard?.writeText(text).then(() => setCopiedDraft(true));
                  }}
                >
                  {copiedDraft ? '초안 복사 완료' : '메일 초안 복사하기'}
                </button>
              </div>
            </div>
          ) : activePlan.intent === 'answer_question' ? (
            <div className="assistant-card__rich">
              <p className="assistant-card__draft-subject">
                주제: {String(activePlan.slots.topic ?? '')}
              </p>
              <p className="assistant-card__body">{String(activePlan.slots.answer ?? '')}</p>
              <div className="assistant-card__actions">
                {typeof activePlan.slots.search_url === 'string' && (
                  <a
                    className="assistant-card__btn assistant-card__link"
                    href={activePlan.slots.search_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Google에서 더 보기
                  </a>
                )}
                {typeof activePlan.slots.naver_url === 'string' && (
                  <a
                    className="assistant-card__btn assistant-card__link"
                    href={activePlan.slots.naver_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Naver에서 더 보기
                  </a>
                )}
                {typeof activePlan.slots.wiki_url === 'string' && (
                  <a
                    className="assistant-card__btn assistant-card__link"
                    href={activePlan.slots.wiki_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    위키백과 보기
                  </a>
                )}
              </div>
            </div>
          ) : activePlan.intent === 'chat_reply' ? null : (
            <pre className="assistant-card__slots">
              {JSON.stringify(activePlan.slots, null, 2)}
            </pre>
          )}

          {holdProgress > 0 && (
            <div
              className="assistant-card__hold-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={holdProgress}
              aria-label="2초 승인 유지 진행률"
            >
              <div
                className="assistant-card__hold-fill"
                style={{ width: `${holdProgress}%` }}
              />
            </div>
          )}

          <div className="assistant-card__footer">
            <p className="assistant-card__notice">
              {activePlan.status === 'completed'
                ? '계획 상태: 완료'
                : activePlan.requires_approval
                  ? '승인 클릭 또는 2초 길게 누르기로 실행하실 수 있습니다.'
                  : '조회 계획이 확인되었습니다.'}
            </p>
            <div className="assistant-card__actions">
              {activePlan.requires_approval && activePlan.status === 'awaiting_approval' ? (
                <>
                  <button
                    type="button"
                    className="assistant-card__btn assistant-card__btn--approve"
                    disabled={executing}
                    onPointerDown={startHold}
                    onPointerUp={stopHold}
                    onPointerLeave={stopHold}
                    onPointerCancel={stopHold}
                    onClick={handleApproveClick}
                  >
                    {executing
                      ? '실행 중...'
                      : holdProgress > 0
                        ? `승인 유지 (${holdProgress}%)`
                        : '승인 (클릭 / 2초 누르기)'}
                  </button>
                  <button
                    type="button"
                    className="assistant-card__btn assistant-card__btn--reject"
                    disabled={executing}
                    onClick={() => void onRejectPlan()}
                  >
                    거절
                  </button>
                  <button
                    type="button"
                    className="assistant-card__btn"
                    disabled={executing}
                    onClick={onCancelPlan}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className="assistant-card__btn"
                    disabled={executing}
                    onClick={onNextStep}
                  >
                    다음
                  </button>
                </>
              ) : (
                <button type="button" className="assistant-card__btn" onClick={onDismissPlan}>
                  닫기
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
