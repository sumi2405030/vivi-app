import { useEffect, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../api/client';
import {
  createDecision,
  createEvent,
  createMemo,
  createTask,
  deleteDecision,
  deleteEvent,
  deleteMemo,
  deleteTask,
  fetchKptDraft,
  listActionLogs,
  listDecisions,
  listEvents,
  listMemos,
  listTasks,
  updateDecision,
  updateEvent,
  updateMemo,
  updateTask,
} from '../api/workspace';
import type {
  ActionLogItem,
  DecisionItem,
  DecisionOutcome,
  EventItem,
  KptDraft,
  MemoItem,
  MorningBriefingSummary,
  TaskItem,
} from '../types/assistant';
import './TimelinePanel.css';

export type CrudTab = 'tasks' | 'memos' | 'events' | 'decisions' | 'logs';

interface TimelinePanelProps {
  activeTab?: CrudTab;
  onTabChange?: (tab: CrudTab) => void;
  userEmail?: string;
  refreshKey?: number;
  onSummaryChange?: (summary: MorningBriefingSummary) => void;
}

export function TimelinePanel({
  activeTab,
  onTabChange,
  userEmail = '현재 사용자',
  refreshKey = 0,
  onSummaryChange,
}: TimelinePanelProps = {}) {
  const [internalTab, setInternalTab] = useState<CrudTab>('tasks');
  const tab = activeTab ?? internalTab;
  const setTab = (next: CrudTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [memos, setMemos] = useState<MemoItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [decisions, setDecisions] = useState<DecisionItem[]>([]);
  const [logs, setLogs] = useState<ActionLogItem[]>([]);

  // Create forms
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');

  const [memoTitle, setMemoTitle] = useState('');
  const [memoContent, setMemoContent] = useState('');

  const [eventTitle, setEventTitle] = useState('');
  const [eventStart, setEventStart] = useState('');
  const [eventEnd, setEventEnd] = useState('');

  const [decisionTitle, setDecisionTitle] = useState('');
  const [decisionOutcome, setDecisionOutcome] = useState<DecisionOutcome>('approved');
  const [decisionReason, setDecisionReason] = useState('');

  // Inline editing state
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState('');

  const [editingMemoId, setEditingMemoId] = useState<number | null>(null);
  const [editingMemoContent, setEditingMemoContent] = useState('');

  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [editingEventTitle, setEditingEventTitle] = useState('');

  const [editingDecisionId, setEditingDecisionId] = useState<number | null>(null);
  const [editingDecisionTitle, setEditingDecisionTitle] = useState('');
  const [editingDecisionOutcome, setEditingDecisionOutcome] =
    useState<DecisionOutcome>('approved');
  const [editingDecisionReason, setEditingDecisionReason] = useState('');

  // Weekly KPT draft state
  const [kptLoading, setKptLoading] = useState(false);
  const [kptDraft, setKptDraft] = useState<KptDraft | null>(null);
  const [kptKeepText, setKptKeepText] = useState('');
  const [kptProblemText, setKptProblemText] = useState('');
  const [kptTryText, setKptTryText] = useState('');

  useEffect(() => {
    let active = true;

    async function loadAll() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [taskList, memoList, eventList, decisionList, logList] = await Promise.all([
          listTasks(),
          listMemos(),
          listEvents(),
          listDecisions(),
          listActionLogs(),
        ]);
        if (!active) return;
        setTasks(taskList);
        setMemos(memoList);
        setEvents(eventList);
        setDecisions(decisionList);
        setLogs(logList);
      } catch (error) {
        if (!active) return;
        setErrorMsg(
          error instanceof ApiRequestError
            ? error.message
            : '목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadAll();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!onSummaryChange) return;
    const todayYmd = new Date().toLocaleDateString('en-CA');
    const todayEvents = events.filter((ev) => {
      const dt = new Date(ev.start_at);
      return !Number.isNaN(dt.getTime()) && dt.toLocaleDateString('en-CA') === todayYmd;
    });
    const nextEvent = todayEvents[0];
    const nextTodayEventTitle = nextEvent
      ? `${new Date(nextEvent.start_at).toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
        })} ${nextEvent.title}`
      : null;

    onSummaryChange({
      todayEventCount: todayEvents.length,
      nextTodayEventTitle,
      pendingTaskCount: tasks.filter((t) => !t.completed).length,
      totalTaskCount: tasks.length,
    });
  }, [events, onSummaryChange, tasks]);

  const showError = (error: unknown) => {
    setErrorMsg(
      error instanceof ApiRequestError
        ? error.message
        : '요청 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    );
  };

  // --- Tasks handlers ---
  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const created = await createTask(taskTitle, taskDue || null);
      setTasks((prev) => [created, ...prev]);
      setTaskTitle('');
      setTaskDue('');
    } catch (error) {
      showError(error);
    }
  };

  const handleToggleTask = async (item: TaskItem) => {
    setErrorMsg(null);
    try {
      const updated = await updateTask(item.id, { completed: !item.completed });
      setTasks((prev) => prev.map((t) => (t.id === item.id ? updated : t)));
    } catch (error) {
      showError(error);
    }
  };

  const handleSaveTaskEdit = async (id: number) => {
    setErrorMsg(null);
    try {
      const updated = await updateTask(id, { title: editingTaskTitle });
      setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
      setEditingTaskId(null);
    } catch (error) {
      showError(error);
    }
  };

  const handleDeleteTask = async (id: number) => {
    setErrorMsg(null);
    try {
      await deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (error) {
      showError(error);
    }
  };

  // --- Memos handlers ---
  const handleCreateMemo = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const created = await createMemo(memoContent, memoTitle || null);
      setMemos((prev) => [created, ...prev]);
      setMemoTitle('');
      setMemoContent('');
    } catch (error) {
      showError(error);
    }
  };

  const handleSaveMemoEdit = async (id: number) => {
    setErrorMsg(null);
    try {
      const updated = await updateMemo(id, { content: editingMemoContent });
      setMemos((prev) => prev.map((m) => (m.id === id ? updated : m)));
      setEditingMemoId(null);
    } catch (error) {
      showError(error);
    }
  };

  const handleDeleteMemo = async (id: number) => {
    setErrorMsg(null);
    try {
      await deleteMemo(id);
      setMemos((prev) => prev.filter((m) => m.id !== id));
    } catch (error) {
      showError(error);
    }
  };

  // --- Events handlers ---
  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const created = await createEvent({
        title: eventTitle,
        start_at: eventStart ? new Date(eventStart).toISOString() : '',
        end_at: eventEnd ? new Date(eventEnd).toISOString() : '',
      });
      setEvents((prev) =>
        [...prev, created].sort(
          (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
        ),
      );
      setEventTitle('');
      setEventStart('');
      setEventEnd('');
    } catch (error) {
      showError(error);
    }
  };

  const handleSaveEventEdit = async (id: number) => {
    setErrorMsg(null);
    try {
      const updated = await updateEvent(id, { title: editingEventTitle });
      setEvents((prev) => prev.map((ev) => (ev.id === id ? updated : ev)));
      setEditingEventId(null);
    } catch (error) {
      showError(error);
    }
  };

  const handleDeleteEvent = async (id: number) => {
    setErrorMsg(null);
    try {
      await deleteEvent(id);
      setEvents((prev) => prev.filter((ev) => ev.id !== id));
    } catch (error) {
      showError(error);
    }
  };

  // --- Decisions & KPT handlers ---
  const formatOutcomeLabel = (outcome: DecisionOutcome): string => {
    if (outcome === 'approved') return '승인 · 확정';
    if (outcome === 'rejected') return '거절';
    return '취소';
  };

  const handleCreateDecision = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!decisionTitle.trim()) {
      setErrorMsg('결정 제목은 빈칸으로 둘 수 없습니다. 제목을 입력해 주세요.');
      return;
    }
    try {
      const created = await createDecision({
        title: decisionTitle.trim(),
        outcome: decisionOutcome,
        reason: decisionReason.trim() ? decisionReason.trim() : null,
      });
      setDecisions((prev) => [created, ...prev]);
      setDecisionTitle('');
      setDecisionOutcome('approved');
      setDecisionReason('');
    } catch (error) {
      showError(error);
    }
  };

  const handleSaveDecisionEdit = async (id: number) => {
    setErrorMsg(null);
    if (!editingDecisionTitle.trim()) {
      setErrorMsg('결정 제목은 빈칸으로 둘 수 없습니다. 제목을 입력해 주세요.');
      return;
    }
    try {
      const updated = await updateDecision(id, {
        title: editingDecisionTitle.trim(),
        outcome: editingDecisionOutcome,
        reason: editingDecisionReason.trim() ? editingDecisionReason.trim() : null,
      });
      setDecisions((prev) => prev.map((d) => (d.id === id ? updated : d)));
      setEditingDecisionId(null);
    } catch (error) {
      showError(error);
    }
  };

  const handleDeleteDecision = async (id: number) => {
    setErrorMsg(null);
    try {
      await deleteDecision(id);
      setDecisions((prev) => prev.filter((d) => d.id !== id));
    } catch (error) {
      showError(error);
    }
  };

  const handleLoadWeeklyKpt = async () => {
    setErrorMsg(null);
    setKptLoading(true);
    try {
      const draft = await fetchKptDraft();
      setKptDraft(draft);
      setKptKeepText(draft.keep.map((line) => `- ${line}`).join('\n'));
      setKptProblemText(draft.problem.map((line) => `- ${line}`).join('\n'));
      setKptTryText(draft.try.map((line) => `- ${line}`).join('\n'));
    } catch (error) {
      showError(error);
    } finally {
      setKptLoading(false);
    }
  };

  const formatDateTime = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString('ko-KR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <aside className="timeline-panel" aria-label="우측 타임라인 및 데이터 관리">
      <div className="timeline-panel__header">
        <h2 className="timeline-panel__title">타임라인</h2>
        <span className="timeline-panel__counter">
          {loading
            ? '불러오는 중...'
            : `할 일 ${tasks.length} · 메모 ${memos.length} · 일정 ${events.length} · 결정 ${decisions.length} · 로그 ${logs.length}`}
        </span>
      </div>

      <div className="timeline-panel__tabs" role="tablist" aria-label="데이터 목록 전환">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tasks'}
          className={`timeline-panel__tab ${tab === 'tasks' ? 'timeline-panel__tab--active' : ''}`}
          onClick={() => {
            setTab('tasks');
            setErrorMsg(null);
          }}
        >
          할 일
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'memos'}
          className={`timeline-panel__tab ${tab === 'memos' ? 'timeline-panel__tab--active' : ''}`}
          onClick={() => {
            setTab('memos');
            setErrorMsg(null);
          }}
        >
          메모
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'events'}
          className={`timeline-panel__tab ${tab === 'events' ? 'timeline-panel__tab--active' : ''}`}
          onClick={() => {
            setTab('events');
            setErrorMsg(null);
          }}
        >
          일정
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'decisions'}
          className={`timeline-panel__tab ${tab === 'decisions' ? 'timeline-panel__tab--active' : ''}`}
          onClick={() => {
            setTab('decisions');
            setErrorMsg(null);
          }}
        >
          결정 일지
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'logs'}
          className={`timeline-panel__tab ${tab === 'logs' ? 'timeline-panel__tab--active' : ''}`}
          onClick={() => {
            setTab('logs');
            setErrorMsg(null);
          }}
        >
          실행 로그
        </button>
      </div>

      {errorMsg && (
        <p className="timeline-panel__error" role="alert">
          {errorMsg}
        </p>
      )}

      {tab === 'tasks' && (
        <>
          <form className="timeline-panel__form" onSubmit={handleCreateTask}>
            <input
              className="timeline-panel__input"
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="새 할 일을 입력해 주세요"
              aria-label="새 할 일 제목"
            />
            <div className="timeline-panel__row">
              <input
                className="timeline-panel__input"
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                aria-label="할 일 마감일"
              />
              <button type="submit" className="timeline-panel__submit">
                추가
              </button>
            </div>
          </form>

          <ul className="timeline-panel__list">
            {tasks.length === 0 ? (
              <li className="timeline-panel__empty">등록된 할 일이 없습니다.</li>
            ) : (
              tasks.map((item) => (
                <li
                  key={item.id}
                  className={`timeline-item ${item.completed ? 'timeline-item--done' : ''}`}
                >
                  <div className="timeline-item__top">
                    {editingTaskId === item.id ? (
                      <input
                        className="timeline-panel__input"
                        value={editingTaskTitle}
                        onChange={(e) => setEditingTaskTitle(e.target.value)}
                        aria-label="할 일 제목 수정"
                      />
                    ) : (
                      <label className="timeline-item__check-label">
                        <input
                          type="checkbox"
                          checked={item.completed}
                          onChange={() => void handleToggleTask(item)}
                        />
                        <span
                          className={`timeline-item__title ${
                            item.completed ? 'timeline-item__title--completed' : ''
                          }`}
                        >
                          {item.title}
                        </span>
                      </label>
                    )}

                    <div className="timeline-item__actions">
                      {editingTaskId === item.id ? (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => void handleSaveTaskEdit(item.id)}
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => setEditingTaskId(null)}
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => {
                              setEditingTaskId(item.id);
                              setEditingTaskTitle(item.title);
                            }}
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn timeline-item__btn--danger"
                            onClick={() => void handleDeleteTask(item.id)}
                          >
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {item.due_date && (
                    <p className="timeline-item__meta">마감일: {String(item.due_date).slice(0, 10)}</p>
                  )}
                </li>
              ))
            )}
          </ul>
        </>
      )}

      {tab === 'memos' && (
        <>
          <form className="timeline-panel__form" onSubmit={handleCreateMemo}>
            <input
              className="timeline-panel__input"
              type="text"
              value={memoTitle}
              onChange={(e) => setMemoTitle(e.target.value)}
              placeholder="메모 제목 (선택)"
              aria-label="새 메모 제목"
            />
            <textarea
              className="timeline-panel__textarea"
              rows={2}
              value={memoContent}
              onChange={(e) => setMemoContent(e.target.value)}
              placeholder="메모 내용을 입력해 주세요 (최대 500자)"
              aria-label="새 메모 내용"
            />
            <div className="timeline-panel__row">
              <span
                className={`timeline-panel__counter ${
                  memoContent.trim().length > 500 ? 'timeline-panel__counter--over' : ''
                }`}
              >
                {memoContent.trim().length} / 500자
              </span>
              <button type="submit" className="timeline-panel__submit">
                저장
              </button>
            </div>
          </form>

          <ul className="timeline-panel__list">
            {memos.length === 0 ? (
              <li className="timeline-panel__empty">작성된 메모가 없습니다.</li>
            ) : (
              memos.map((item) => (
                <li key={item.id} className="timeline-item">
                  <div className="timeline-item__top">
                    <span className="timeline-item__title">{item.title ?? '제목 없는 메모'}</span>
                    <div className="timeline-item__actions">
                      {editingMemoId === item.id ? (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => void handleSaveMemoEdit(item.id)}
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => setEditingMemoId(null)}
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => {
                              setEditingMemoId(item.id);
                              setEditingMemoContent(item.content);
                            }}
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn timeline-item__btn--danger"
                            onClick={() => void handleDeleteMemo(item.id)}
                          >
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {editingMemoId === item.id ? (
                    <textarea
                      className="timeline-panel__textarea"
                      rows={2}
                      value={editingMemoContent}
                      onChange={(e) => setEditingMemoContent(e.target.value)}
                      aria-label="메모 내용 수정"
                    />
                  ) : (
                    <p className="timeline-item__meta">{item.content}</p>
                  )}
                </li>
              ))
            )}
          </ul>
        </>
      )}

      {tab === 'events' && (
        <>
          <form className="timeline-panel__form" onSubmit={handleCreateEvent}>
            <input
              className="timeline-panel__input"
              type="text"
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="일정 제목을 입력해 주세요"
              aria-label="새 일정 제목"
            />
            <input
              className="timeline-panel__input"
              type="datetime-local"
              value={eventStart}
              onChange={(e) => setEventStart(e.target.value)}
              aria-label="일정 시작 시간"
            />
            <div className="timeline-panel__row">
              <input
                className="timeline-panel__input"
                type="datetime-local"
                value={eventEnd}
                onChange={(e) => setEventEnd(e.target.value)}
                aria-label="일정 종료 시간"
              />
              <button type="submit" className="timeline-panel__submit">
                등록
              </button>
            </div>
          </form>

          <ul className="timeline-panel__list">
            {events.length === 0 ? (
              <li className="timeline-panel__empty">등록된 일정이 없습니다.</li>
            ) : (
              events.map((item) => (
                <li key={item.id} className="timeline-item">
                  <div className="timeline-item__top">
                    {editingEventId === item.id ? (
                      <input
                        className="timeline-panel__input"
                        value={editingEventTitle}
                        onChange={(e) => setEditingEventTitle(e.target.value)}
                        aria-label="일정 제목 수정"
                      />
                    ) : (
                      <span className="timeline-item__title">{item.title}</span>
                    )}

                    <div className="timeline-item__actions">
                      {editingEventId === item.id ? (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => void handleSaveEventEdit(item.id)}
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => setEditingEventId(null)}
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => {
                              setEditingEventId(item.id);
                              setEditingEventTitle(item.title);
                            }}
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn timeline-item__btn--danger"
                            onClick={() => void handleDeleteEvent(item.id)}
                          >
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="timeline-item__meta">
                    {formatDateTime(item.start_at)} ~ {formatDateTime(item.end_at)}
                  </p>
                </li>
              ))
            )}
          </ul>
        </>
      )}

      {tab === 'decisions' && (
        <>
          <div className="timeline-kpt-bar">
            <span className="timeline-panel__counter">
              최근 7일 기록 기준 규칙 기반 회고 초안 (외부 AI 미사용)
            </span>
            <button
              type="button"
              className="timeline-kpt-btn"
              onClick={() => void handleLoadWeeklyKpt()}
              disabled={kptLoading}
            >
              {kptLoading ? '초안 정리 중...' : '이번 주 회고'}
            </button>
          </div>

          {kptDraft && (
            <section className="timeline-kpt-card" aria-label="주간 KPT 회고 초안">
              <div className="timeline-kpt-card__head">
                <strong className="timeline-kpt-card__title">
                  주간 KPT 초안 ({kptDraft.period.from} ~ {kptDraft.period.to})
                </strong>
                <span className="timeline-panel__counter">
                  근거 기록 {kptDraft.source_count}건
                </span>
              </div>
              <p className="timeline-item__meta">{kptDraft.message}</p>

              {kptDraft.source_count > 0 && (
                <div className="timeline-kpt-fields">
                  <label className="timeline-kpt-field">
                    <span className="timeline-kpt-field__label">Keep (잘한 점)</span>
                    <textarea
                      className="timeline-panel__textarea"
                      rows={2}
                      value={kptKeepText}
                      onChange={(e) => setKptKeepText(e.target.value)}
                    />
                  </label>
                  <label className="timeline-kpt-field">
                    <span className="timeline-kpt-field__label">Problem (아쉬운 점)</span>
                    <textarea
                      className="timeline-panel__textarea"
                      rows={2}
                      value={kptProblemText}
                      onChange={(e) => setKptProblemText(e.target.value)}
                    />
                  </label>
                  <label className="timeline-kpt-field">
                    <span className="timeline-kpt-field__label">Try (다음 시도)</span>
                    <textarea
                      className="timeline-panel__textarea"
                      rows={2}
                      value={kptTryText}
                      onChange={(e) => setKptTryText(e.target.value)}
                    />
                  </label>
                </div>
              )}

              <p className="timeline-kpt-card__notice">
                자동 생성된 템플릿입니다. 직접 고쳐 쓰세요.
              </p>
            </section>
          )}

          <form className="timeline-panel__form" onSubmit={handleCreateDecision}>
            <input
              className="timeline-panel__input"
              type="text"
              value={decisionTitle}
              onChange={(e) => setDecisionTitle(e.target.value)}
              placeholder="결정 제목을 입력해 주세요 (예: 주간 일정 우선순위 조정)"
              aria-label="결정 제목"
            />
            <div className="timeline-panel__row">
              <select
                className="timeline-panel__input"
                value={decisionOutcome}
                onChange={(e) => setDecisionOutcome(e.target.value as DecisionOutcome)}
                aria-label="결정 내용"
              >
                <option value="approved">승인 · 확정</option>
                <option value="rejected">거절</option>
                <option value="cancelled">취소</option>
              </select>
              <button type="submit" className="timeline-panel__submit">
                기록
              </button>
            </div>
            <input
              className="timeline-panel__input"
              type="text"
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder="결정 이유를 입력해 주세요 (선택)"
              aria-label="결정 이유"
            />
          </form>

          <ul className="timeline-panel__list">
            {decisions.length === 0 ? (
              <li className="timeline-panel__empty">기록된 결정 일지가 아직 없습니다.</li>
            ) : (
              decisions.map((item) => (
                <li
                  key={item.id}
                  className={`timeline-item ${
                    item.outcome === 'approved' ? 'timeline-item--done' : ''
                  }`}
                >
                  <div className="timeline-item__top">
                    {editingDecisionId === item.id ? (
                      <input
                        className="timeline-panel__input"
                        value={editingDecisionTitle}
                        onChange={(e) => setEditingDecisionTitle(e.target.value)}
                        aria-label="결정 제목 수정"
                      />
                    ) : (
                      <span className="timeline-item__title">{item.title}</span>
                    )}

                    <div className="timeline-item__actions">
                      {editingDecisionId === item.id ? (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => void handleSaveDecisionEdit(item.id)}
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => setEditingDecisionId(null)}
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="timeline-item__btn"
                            onClick={() => {
                              setEditingDecisionId(item.id);
                              setEditingDecisionTitle(item.title);
                              setEditingDecisionOutcome(item.outcome);
                              setEditingDecisionReason(item.reason ?? '');
                            }}
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            className="timeline-item__btn timeline-item__btn--danger"
                            onClick={() => void handleDeleteDecision(item.id)}
                          >
                            삭제
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {editingDecisionId === item.id ? (
                    <div className="timeline-panel__form">
                      <select
                        className="timeline-panel__input"
                        value={editingDecisionOutcome}
                        onChange={(e) =>
                          setEditingDecisionOutcome(e.target.value as DecisionOutcome)
                        }
                        aria-label="결정 내용 수정"
                      >
                        <option value="approved">승인 · 확정</option>
                        <option value="rejected">거절</option>
                        <option value="cancelled">취소</option>
                      </select>
                      <input
                        className="timeline-panel__input"
                        value={editingDecisionReason}
                        onChange={(e) => setEditingDecisionReason(e.target.value)}
                        placeholder="결정 이유를 입력해 주세요 (선택)"
                        aria-label="결정 이유 수정"
                      />
                    </div>
                  ) : (
                    <>
                      <p className="timeline-item__meta">
                        결정 내용: {formatOutcomeLabel(item.outcome)} · 이유:{' '}
                        {item.reason?.trim() ? item.reason : '기록된 이유 없음'}
                      </p>
                      <p className="timeline-item__meta">
                        작성일: {formatDateTime(item.created_at)}
                      </p>
                    </>
                  )}
                </li>
              ))
            )}
          </ul>
        </>
      )}

      {tab === 'logs' && (
        <>
          {logs.length === 0 ? (
            <p className="timeline-panel__empty">기록된 실행 로그가 아직 없습니다.</p>
          ) : (
            <ol className="timeline-log-list" aria-label="실행 로그 타임라인">
              {logs.map((entry) => {
                const statusLabel =
                  entry.status === 'completed'
                    ? '실행 완료'
                    : entry.status === 'rejected'
                      ? '사용자 거절'
                      : '실행 실패';
                return (
                  <li
                    key={entry.id}
                    className={`timeline-log-node timeline-log-node--${entry.status}`}
                  >
                    <div className="timeline-log-node__head">
                      <span className="timeline-log-node__status">{statusLabel}</span>
                      <span className="timeline-log-node__time">
                        {formatDateTime(entry.created_at)}
                      </span>
                    </div>
                    <p className="timeline-log-node__summary">{entry.summary}</p>
                    <p className="timeline-log-node__actor">
                      사용자: {userEmail} · 명령: {entry.intent}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </aside>
  );
}
