export type DecisionOutcome = 'approved' | 'rejected' | 'cancelled';

export interface KptDecisionRow {
  id: number;
  title: string;
  outcome: DecisionOutcome;
  reason: string | null;
  created_at: Date | string;
}

export interface KptActionLogRow {
  id: number;
  intent: string;
  status: 'completed' | 'failed' | 'rejected';
  summary: string;
  created_at: Date | string;
}

export interface KptDraftResult {
  period: {
    from: string;
    to: string;
  };
  source_count: number;
  keep: string[];
  problem: string[];
  try: string[];
  message: string;
}

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function formatKstYmd(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
}

function summarizeTitles(titles: string[], limit = 2): string {
  const clean = titles
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, limit)
    .map((t) => (t.length > 24 ? `${t.slice(0, 24)}…` : t));
  return clean.map((t) => `'${t}'`).join(', ');
}

function isWithinWindow(createdAt: Date | string, cutoffMs: number, nowMs: number): boolean {
  const timeMs = new Date(createdAt).getTime();
  if (Number.isNaN(timeMs)) return false;
  return timeMs >= cutoffMs && timeMs <= nowMs;
}

/**
 * 최근 7일 내 결정 일지 및 실행 로그만을 이용해 외부 AI 없이 규칙 기반으로 KPT 초안을 생성합니다.
 */
export function buildRuleBasedKptDraft(input: {
  decisions: KptDecisionRow[];
  actionLogs: KptActionLogRow[];
  now?: Date;
}): KptDraftResult {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const cutoff = new Date(nowMs - SEVEN_DAYS_MS);
  const cutoffMs = cutoff.getTime();

  // 7일 창 밖의 과거(예: 8일 전) 기록은 방어적으로 한 번 더 제외합니다.
  const recentDecisions = input.decisions.filter((row) =>
    isWithinWindow(row.created_at, cutoffMs, nowMs),
  );
  const recentLogs = input.actionLogs.filter((row) =>
    isWithinWindow(row.created_at, cutoffMs, nowMs),
  );

  const period = {
    from: formatKstYmd(cutoff),
    to: formatKstYmd(now),
  };

  const sourceCount = recentDecisions.length + recentLogs.length;
  if (sourceCount === 0) {
    return {
      period,
      source_count: 0,
      keep: [],
      problem: [],
      try: [],
      message: '최근 7일간 기록된 결정 일지가 없습니다. 명령 실행 후 다시 확인해 주세요.',
    };
  }

  const approvedDecisions = recentDecisions.filter((d) => d.outcome === 'approved');
  const rejectedDecisions = recentDecisions.filter((d) => d.outcome === 'rejected');
  const cancelledDecisions = recentDecisions.filter((d) => d.outcome === 'cancelled');
  const decisionsWithReason = recentDecisions.filter(
    (d) => typeof d.reason === 'string' && d.reason.trim().length > 0,
  );
  const decisionsWithoutReason = recentDecisions.filter(
    (d) => typeof d.reason !== 'string' || d.reason.trim().length === 0,
  );

  const completedLogs = recentLogs.filter((l) => l.status === 'completed');
  const rejectedLogs = recentLogs.filter((l) => l.status === 'rejected');
  const failedLogs = recentLogs.filter((l) => l.status === 'failed');

  const keep: string[] = [];
  if (approvedDecisions.length > 0) {
    const sample = summarizeTitles(approvedDecisions.map((d) => d.title));
    keep.push(
      `승인 결정 ${approvedDecisions.length}건${sample ? ` (${sample})` : ''}을 기준에 따라 확정하고 기록했습니다.`,
    );
  }
  if (completedLogs.length > 0) {
    keep.push(
      `최근 7일간 승인 절차를 거친 실행 ${completedLogs.length}건이 지연 없이 완료되었습니다.`,
    );
  }
  if (decisionsWithReason.length > 0) {
    keep.push(
      `결정 이유를 함께 기록한 항목 ${decisionsWithReason.length}건으로 판단 근거를 추적할 수 있습니다.`,
    );
  }
  if (keep.length === 0) {
    keep.push(
      `실행 전 확인 단계를 통해 의도치 않은 변경을 막고 판단 기록 ${sourceCount}건을 남겼습니다.`,
    );
  }

  const problem: string[] = [];
  if (rejectedDecisions.length > 0 || rejectedLogs.length > 0) {
    const count = Math.max(rejectedDecisions.length, rejectedLogs.length);
    const sample = summarizeTitles(rejectedDecisions.map((d) => d.title));
    problem.push(
      `거절로 종료된 계획·결정 ${count}건${sample ? ` (${sample})` : ''}이 있어 실행 전 조건 점검이 필요했습니다.`,
    );
  }
  if (cancelledDecisions.length > 0) {
    const sample = summarizeTitles(cancelledDecisions.map((d) => d.title));
    problem.push(
      `취소된 결정 ${cancelledDecisions.length}건${sample ? ` (${sample})` : ''}이 발생해 계획 변동이 있었습니다.`,
    );
  }
  if (failedLogs.length > 0) {
    problem.push(
      `실행 실패 로그 ${failedLogs.length}건이 확인되어 대상 항목과 입력 형식을 미리 확인할 필요가 있습니다.`,
    );
  }
  if (decisionsWithoutReason.length > 0) {
    problem.push(
      `결정 이유가 비어 있는 기록 ${decisionsWithoutReason.length}건은 추후 회고 시 맥락 파악이 어려울 수 있습니다.`,
    );
  }
  if (problem.length === 0) {
    problem.push('최근 7일간 뚜렷한 실패나 거절 패턴은 확인되지 않았습니다.');
  }

  const tryItems: string[] = [];
  if (decisionsWithoutReason.length > 0) {
    tryItems.push('결정 일지를 작성할 때 한 줄이라도 결정 이유를 함께 남겨 보세요.');
  }
  if (rejectedDecisions.length + cancelledDecisions.length > 0) {
    tryItems.push('승인 단계로 넘어가기 전에 제목·날짜·세부 조건을 먼저 정리해 보세요.');
  }
  if (failedLogs.length > 0) {
    tryItems.push('실패가 있었던 작업은 먼저 목록을 조회해 대상 존재 여부를 확인한 뒤 실행해 보세요.');
  }
  if (recentDecisions.length > 0 && recentDecisions.length < 3) {
    tryItems.push('중요한 선택이 있을 때마다 결정 일지를 추가로 남겨 주간 회고 품질을 높여 보세요.');
  }
  if (tryItems.length === 0) {
    tryItems.push('현재의 승인 확인 및 결정 이유 기록 습관을 다음 주에도 그대로 유지해 보세요.');
  }

  return {
    period,
    source_count: sourceCount,
    keep,
    problem,
    try: tryItems,
    message: '최근 7일 기록을 바탕으로 주간 KPT 초안을 정리했습니다.',
  };
}
