import { answerKnowledgeQuestion, isQuestionInput } from './knowledge.js';

export type PlanRiskLevel = 'low' | 'medium' | 'high';
export type PlanStatus =
  | 'clarifying'
  | 'awaiting_approval'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'rejected'
  | 'cancelled';

export interface PlanStep {
  order: number;
  action: string;
  description: string;
}

export interface AssistantPlan {
  id: string;
  intent: string;
  slots: Record<string, unknown>;
  steps: PlanStep[];
  requires_approval: boolean;
  risk_level: PlanRiskLevel;
  status: PlanStatus;
}

export type InterpretOutcome =
  | {
      kind: 'plan';
      plan: AssistantPlan;
      reply_text: string;
      question?: string;
    }
  | {
      kind: 'error';
      status: number;
      code: string;
      message: string;
    };

const UNSUPPORTED_KEYWORDS = [
  '구글 캘린더',
  '외부 캘린더',
  '아웃룩',
  '결제',
  '카드 등록',
  '유료 구독',
  '얼굴 인식',
  '감정 분석',
  '자비스 로고',
  '폴더 열',
  '폴더를 열',
  '화면 캡처',
  '대신 눌러',
  '직접 눌러',
  '화자 식별',
  '동영상 만들',
  '영상 만들',
];

const VAGUE_PRONOUNS = ['그거', '이거', '저거', '그것', '이것', '저것', '아까', '뭔가', '아무거나'];
const STANDALONE_VAGUE = new Set([
  '해 줘',
  '해줘',
  '처리해 줘',
  '처리해줘',
  '알려 줘',
  '알려줘',
  '보여 줘',
  '보여줘',
  '일정',
  '할 일',
  '할일',
  '메모',
  '날씨',
  '수정',
  '삭제',
  '변경',
]);

const CITY_MAP: Record<string, string> = {
  서울: 'Seoul',
  부산: 'Busan',
  인천: 'Incheon',
  대구: 'Daegu',
  대전: 'Daejeon',
  광주: 'Gwangju',
  울산: 'Ulsan',
  제주: 'Jeju',
  수원: 'Suwon',
  세종: 'Sejong',
};

function getKstDateParts(offsetDays = 0, now = new Date()): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  const kstMs = now.getTime() + 9 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  const shifted = new Date(kstMs);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, isoDate };
}

function formatKstDateTime(isoDate: string, hour: number, minute: number): string {
  return `${isoDate}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+09:00`;
}

function parseKoreanDate(text: string, now = new Date()): {
  isoDate: string | null;
  matched: string[];
} {
  const matched: string[] = [];

  const isoMatch = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    matched.push(isoMatch[0]);
    return { isoDate: isoMatch[0], matched };
  }

  const mdMatch = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (mdMatch) {
    const base = getKstDateParts(0, now);
    const month = Number(mdMatch[1]);
    const day = Number(mdMatch[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      matched.push(mdMatch[0]);
      const isoDate = `${base.year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return { isoDate, matched };
    }
  }

  if (text.includes('모레')) {
    matched.push('모레');
    return { isoDate: getKstDateParts(2, now).isoDate, matched };
  }
  if (text.includes('내일')) {
    matched.push('내일');
    return { isoDate: getKstDateParts(1, now).isoDate, matched };
  }
  if (text.includes('오늘')) {
    matched.push('오늘');
    return { isoDate: getKstDateParts(0, now).isoDate, matched };
  }

  return { isoDate: null, matched };
}

function parseKoreanTime(text: string): {
  hour: number | null;
  minute: number;
  matched: string[];
} {
  const matched: string[] = [];

  const koTime = text.match(/(오전|오후|아침|점심|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*반)?/);
  if (koTime) {
    const meridiem = koTime[1] ?? '';
    let hour = Number(koTime[2]);
    const minute = koTime[0].includes('반') ? 30 : koTime[3] ? Number(koTime[3]) : 0;

    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      if ((meridiem === '오후' || meridiem === '저녁' || meridiem === '밤') && hour < 12) {
        hour += 12;
      } else if ((meridiem === '오전' || meridiem === '아침') && hour === 12) {
        hour = 0;
      }
      matched.push(koTime[0]);
      return { hour, minute, matched };
    }
  }

  const colonTime = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (colonTime) {
    const hour = Number(colonTime[1]);
    const minute = Number(colonTime[2]);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      matched.push(colonTime[0]);
      return { hour, minute, matched };
    }
  }

  return { hour: null, minute: 0, matched };
}

function stripCommandFiller(text: string, tokensToRemove: string[]): string {
  let cleaned = text;
  for (const token of tokensToRemove) {
    cleaned = cleaned.replace(token, ' ');
  }
  cleaned = cleaned
    .replace(/\b(일정|할\s*일|투두)\b/g, ' ')
    .replace(/(잡아\s*줘|등록해\s*줘|추가해\s*줘|만들어\s*줘|해\s*줘|해주세요|등록|추가|에)\s*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

function buildClarifyOutcome(
  planId: string,
  rawText: string,
  question: string,
  extraSlots: Record<string, unknown> = {},
): InterpretOutcome {
  return {
    kind: 'plan',
    plan: {
      id: planId,
      intent: 'clarify',
      slots: { raw_text: rawText, ...extraSlots },
      steps: [],
      requires_approval: false,
      risk_level: 'low',
      status: 'clarifying',
    },
    reply_text: question,
    question,
  };
}

function isReadListQuery(text: string): boolean {
  return /(보여|조회|목록|알려|확인|뭐\s*있)/.test(text);
}

function isModificationCommand(text: string): boolean {
  return /(수정|변경|바꿔|옮겨|삭제|지워|제거|완료|끝냈|체크)/.test(text);
}

/**
 * 외부 AI 없이 규칙 기반(키워드 · 날짜 파싱)으로 명령을 해석해 Plan을 생성합니다.
 */
export function interpretCommand(
  rawInput: string,
  planId: string,
  now = new Date(),
): InterpretOutcome {
  const text = rawInput.trim().replace(/\s+/g, ' ');
  if (!text) {
    return {
      kind: 'error',
      status: 400,
      code: 'INVALID_INPUT',
      message: '명령 내용을 입력해 주세요.',
    };
  }

  // 1. Won't 및 브라우저 보안 제약 범위 거절
  if (UNSUPPORTED_KEYWORDS.some((keyword) => text.includes(keyword))) {
    const isBrowserLimit = /(폴더|화면 캡처|대신 눌러|직접 눌러|화자 식별|동영상|영상 만들)/.test(
      text,
    );
    return {
      kind: 'error',
      status: 403,
      code: 'UNSUPPORTED_COMMAND',
      message: isBrowserLimit
        ? '요청하신 기능은 웹 브라우저 보안 및 프로젝트 정책상 지원하지 않습니다. 대신 웹 검색·일정·할 일·메모·날씨·메일 답장 초안을 이용해 주세요.'
        : '요청하신 기능은 현재 지원하지 않습니다.',
    };
  }

  // 1-B. 인사 · 호출 · 도움말 (대화형 즉시 응답)
  if (
    /^(비비야?|안녕|안녕하세요|하이|헬로|고마워|고맙습니다|감사해|감사합니다|도와\s*줘|도움말|뭐\s*할\s*수\s*있|기능\s*알려)/.test(
      text,
    )
  ) {
    const reply =
      /(고마워|고맙|감사)/.test(text)
        ? '도움이 되셨다니 기쁩니다. 필요한 일정이나 검색, 메일 초안이 있으시면 언제든 말씀해 주세요.'
        : /(도와|도움말|뭐\s*할\s*수|기능)/.test(text)
          ? '일정·할 일·메모 관리, 실시간 날씨 조회, 웹·맛집 검색, 정중한 메일 답장 초안 작성, 주간 KPT 회고 정리를 도와드릴 수 있습니다. 예: "내일 오후 3시 팀 회의", "강남 맛집 찾아줘", "회의 감사 메일 답장 초안 써줘"'
          : '안녕하세요, 비비입니다. 무엇을 도와드릴까요? 일정 등록, 날씨 조회, 맛집 검색, 메일 답장 초안 등을 말씀해 주세요.';
    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'chat_reply',
        slots: { text },
        steps: [{ order: 1, action: 'assistant.reply', description: '대화형 안내 응답을 표시합니다.' }],
        requires_approval: false,
        risk_level: 'low',
        status: 'completed',
      },
      reply_text: reply,
    };
  }

  // 2. 모호한 대명사/단독 표현 -> 질문 먼저
  if (
    STANDALONE_VAGUE.has(text) ||
    VAGUE_PRONOUNS.some((pronoun) => text.includes(pronoun))
  ) {
    return buildClarifyOutcome(
      planId,
      text,
      '어떤 대상이나 내용인지 구체적으로 알려 주시겠어요? (예: 내일 오후 3시 치과 예약)',
    );
  }

  // 2-B. 메일 답장 초안 작성 (규칙 기반 템플릿 생성 -> 바로 실행)
  if (/(메일|이메일).*(답장|초안|작성|써)|답장\s*초안/.test(text)) {
    const topic = text
      .replace(/(메일|이메일|답장|초안|작성해\s*줘|작성해줘|작성|써\s*줘|써줘|만들어\s*줘|만들어줘|부탁해|해\s*줘|해줘)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const subjectTopic = topic || '문의 주신 건';
    const subject = `Re: ${subjectTopic} 관련 회신드립니다`;
    const body = [
      '안녕하세요, 보내주신 메일 잘 받았습니다.',
      '',
      `${subjectTopic} 관련하여 안내해 주신 내용을 확인했습니다.`,
      '요청하신 사항을 정리하여 회신드리며, 추가로 확인이 필요한 부분이 있으시면 편하게 말씀해 주세요.',
      '',
      '감사합니다.',
    ].join('\n');

    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'draft_email',
        slots: { topic: subjectTopic, subject, body },
        steps: [
          {
            order: 1,
            action: 'email.draft',
            description: `'${subjectTopic}' 주제로 한국어 존댓말 메일 답장 초안을 생성합니다.`,
          },
        ],
        requires_approval: false,
        risk_level: 'low',
        status: 'completed',
      },
      reply_text: `'${subjectTopic}'에 대한 메일 답장 초안을 작성했습니다. 아래 카드에서 내용을 복사해 사용해 주세요.`,
    };
  }

  // 2-C. 웹 검색 · 맛집 찾기 (외부 API 미호출, 브라우저 검색 링크 제공)
  const isRestaurantQuery = /(맛집|식당|카페).*(찾아|검색|추천|알려|어디)|맛집/.test(text);
  const isWebSearchQuery = /(검색해|검색|찾아\s*줘|찾아줘|알아봐)/.test(text) && !/(일정|할\s*일|메모|날씨)/.test(text);
  if (isRestaurantQuery || isWebSearchQuery) {
    const cleanedQuery = text
      .replace(/(구글에서|네이버에서|인터넷에서|웹에서|검색해\s*줘|검색해줘|검색|찾아\s*줘|찾아줘|추천해\s*줘|추천해줘|추천|알려\s*줘|알려줘|알아봐\s*줘|알아봐줘|알아봐)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const query = cleanedQuery || (isRestaurantQuery ? '근처 맛집' : text);
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    const naverUrl = `https://search.naver.com/search.naver?query=${encodeURIComponent(query)}`;

    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'web_search',
        slots: { query, search_url: searchUrl, naver_url: naverUrl },
        steps: [
          {
            order: 1,
            action: 'browser.search',
            description: `'${query}' 검색 결과 링크를 준비합니다.`,
          },
        ],
        requires_approval: false,
        risk_level: 'low',
        status: 'completed',
      },
      reply_text: `'${query}' 검색 결과를 준비했습니다. 아래 버튼을 눌러 바로 확인해 보세요.`,
    };
  }

  // 3. 메모 유형 (수정/삭제/완료 명령이 아닌 경우)
  const memoPrefixMatch = text.match(/^(?:메모\s*[:：]|메모\s+)(.+)$/);
  const hasMemoKeyword = text.includes('메모');
  if ((memoPrefixMatch || hasMemoKeyword) && !isModificationCommand(text)) {
    if (isReadListQuery(text) && !memoPrefixMatch) {
      return {
        kind: 'plan',
        plan: {
          id: planId,
          intent: 'list_memos',
          slots: {},
          steps: [{ order: 1, action: 'memos.list', description: '저장된 메모 목록을 조회합니다.' }],
          requires_approval: false,
          risk_level: 'low',
          status: 'completed',
        },
        reply_text: '저장된 메모 목록을 확인하실 수 있습니다.',
      };
    }

    const rawMemoContent = memoPrefixMatch
      ? memoPrefixMatch[1].trim()
      : text
          .replace(/(메모해\s*줘|메모\s*남겨\s*줘|메모\s*저장해\s*줘|메모\s*추가해\s*줘|메모)/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

    if (!rawMemoContent) {
      return buildClarifyOutcome(planId, text, '메모에 어떤 내용을 기록할까요?', {
        target_type: 'memo',
      });
    }

    if (rawMemoContent.length > 500) {
      return {
        kind: 'error',
        status: 400,
        code: 'INVALID_INPUT',
        message: '메모 내용은 1자 이상 500자 이하로 입력해 주세요.',
      };
    }

    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'create_memo',
        slots: { content: rawMemoContent },
        steps: [
          {
            order: 1,
            action: 'memos.create',
            description: `메모를 저장합니다: "${rawMemoContent}"`,
          },
        ],
        requires_approval: true,
        risk_level: 'low',
        status: 'awaiting_approval',
      },
      reply_text: '메모 저장 계획을 준비했습니다. 승인하시면 저장됩니다.',
    };
  }

  // 4. 날씨 유형 (단순 조회 -> 바로 실행 / 실행 중 미경유)
  if (/(날씨|기온|온도|비\s*와|비와|미세먼지)/.test(text)) {
    let city = '';
    for (const [ko, en] of Object.entries(CITY_MAP)) {
      if (text.includes(ko)) {
        city = en;
        break;
      }
    }
    if (!city) {
      const candidate = text
        .replace(/(오늘|내일|모레|지금|현재|밖|여기|날씨|기온|온도|알려\s*줘|알려줘|보여\s*줘|보여줘|어때|어떻게|조회|확인|해\s*줘|해줘)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      city = candidate || 'Seoul';
    }
    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'get_weather',
        slots: { city },
        steps: [
          {
            order: 1,
            action: 'weather.read',
            description: `${city} 날씨 정보를 조회합니다.`,
          },
        ],
        requires_approval: false,
        risk_level: 'low',
        status: 'completed',
      },
      reply_text: `${city} 날씨 조회를 진행합니다.`,
    };
  }

  // 5. 변경 명령 유형 (수정·완료·삭제 -> 승인 요청 또는 모호 시 질문)
  if (isModificationCommand(text)) {
    const isDelete = /(삭제|지워|제거)/.test(text);
    const isComplete = /(완료|끝냈|체크)/.test(text);
    const targetType = text.includes('일정')
      ? 'event'
      : text.includes('메모')
        ? 'memo'
        : 'task';
    const targetTitle = stripCommandFiller(text, []).replace(
      /(수정|변경|바꿔|옮겨|삭제|지워|제거|완료|끝냈|체크)/g,
      '',
    ).trim();

    if (!targetTitle || targetTitle.length < 2) {
      return buildClarifyOutcome(
        planId,
        text,
        '변경하거나 삭제할 항목의 이름(제목)을 알려 주세요.',
        { target_type: targetType },
      );
    }

    const intent = isDelete
      ? `delete_${targetType}`
      : isComplete
        ? 'complete_task'
        : `update_${targetType}`;

    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent,
        slots: { target_type: targetType, target_title: targetTitle },
        steps: [
          {
            order: 1,
            action: `${targetType}s.${isDelete ? 'delete' : 'update'}`,
            description: `'${targetTitle}' 항목을 ${isDelete ? '삭제' : isComplete ? '완료 처리' : '변경'}합니다.`,
          },
        ],
        requires_approval: true,
        risk_level: isDelete ? 'high' : 'medium',
        status: 'awaiting_approval',
      },
      reply_text: `'${targetTitle}' 변경 계획을 준비했습니다. 승인하시면 반영됩니다.`,
    };
  }

  // 6. 일정 유형 (날짜/시간 또는 일정 관련 키워드)
  const parsedDate = parseKoreanDate(text, now);
  const parsedTime = parseKoreanTime(text);
  const hasScheduleKeyword = /(일정|예약|회의|미팅|약속|진료|치과|병원|수업)/.test(text);

  if (hasScheduleKeyword || (parsedDate.isoDate && parsedTime.hour !== null)) {
    if (isReadListQuery(text) && parsedTime.hour === null) {
      return {
        kind: 'plan',
        plan: {
          id: planId,
          intent: 'list_events',
          slots: { date: parsedDate.isoDate },
          steps: [{ order: 1, action: 'events.list', description: '일정 목록을 조회합니다.' }],
          requires_approval: false,
          risk_level: 'low',
          status: 'completed',
        },
        reply_text: '일정 목록을 확인하실 수 있습니다.',
      };
    }

    const title = stripCommandFiller(text, [...parsedDate.matched, ...parsedTime.matched]);
    if (!parsedDate.isoDate || parsedTime.hour === null) {
      return buildClarifyOutcome(
        planId,
        text,
        '일정의 날짜와 시작 시간을 함께 알려 주시겠어요? (예: 내일 오후 3시)',
        { title: title || undefined, date: parsedDate.isoDate },
      );
    }
    if (!title) {
      return buildClarifyOutcome(
        planId,
        text,
        '등록할 일정의 제목을 알려 주세요.',
        { date: parsedDate.isoDate, hour: parsedTime.hour, minute: parsedTime.minute },
      );
    }

    const startAt = formatKstDateTime(parsedDate.isoDate, parsedTime.hour, parsedTime.minute);
    const endHour = (parsedTime.hour + 1) % 24;
    const endDate =
      parsedTime.hour + 1 >= 24
        ? getKstDateParts(1, new Date(`${parsedDate.isoDate}T00:00:00+09:00`)).isoDate
        : parsedDate.isoDate;
    const endAt = formatKstDateTime(endDate, endHour, parsedTime.minute);

    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'create_event',
        slots: {
          title,
          start_at: startAt,
          end_at: endAt,
        },
        steps: [
          {
            order: 1,
            action: 'events.create',
            description: `${parsedDate.isoDate} ${String(parsedTime.hour).padStart(2, '0')}:${String(parsedTime.minute).padStart(2, '0')}에 '${title}' 일정을 등록합니다.`,
          },
        ],
        requires_approval: true,
        risk_level: 'medium',
        status: 'awaiting_approval',
      },
      reply_text: `'${title}' 일정 등록 계획을 준비했습니다. 승인하시면 등록됩니다.`,
    };
  }

  // 6-B. 할 일 단순 조회는 질문 Q&A보다 우선 처리
  const hasExplicitTaskWord = /(할\s*일|투두)/.test(text);
  if (hasExplicitTaskWord && isReadListQuery(text)) {
    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'list_tasks',
        slots: {},
        steps: [{ order: 1, action: 'tasks.list', description: '할 일 목록을 조회합니다.' }],
        requires_approval: false,
        risk_level: 'low',
        status: 'completed',
      },
      reply_text: '할 일 목록을 확인하실 수 있습니다.',
    };
  }

  // 6-C. 모르는 개념 · 시간 · 계산 · 단위 변환 질문 (규칙 기반 Q&A -> 바로 실행)
  if (isQuestionInput(text)) {
    const qa = answerKnowledgeQuestion(text, now);
    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'answer_question',
        slots: {
          topic: qa.topic,
          answer: qa.answer,
          matched: qa.matched,
          search_url: qa.searchUrl,
          naver_url: qa.naverUrl,
          wiki_url: qa.wikiUrl,
        },
        steps: [
          {
            order: 1,
            action: 'knowledge.answer',
            description: `'${qa.topic}' 질문에 대한 설명을 제공합니다.`,
          },
        ],
        requires_approval: false,
        risk_level: 'low',
        status: 'completed',
      },
      reply_text: qa.answer,
    };
  }

  // 7. 할 일 유형
  const hasTaskKeyword =
    /(할\s*일|투두|해야|사기|하기|준비|작성|정리|보내기|신청|구매|청소|반납|제출|공부|운동)/.test(
      text,
    );
  const words = text.split(' ').filter(Boolean);

  if (hasTaskKeyword || words.length >= 2) {
    if (isReadListQuery(text)) {
      return {
        kind: 'plan',
        plan: {
          id: planId,
          intent: 'list_tasks',
          slots: {},
          steps: [{ order: 1, action: 'tasks.list', description: '할 일 목록을 조회합니다.' }],
          requires_approval: false,
          risk_level: 'low',
          status: 'completed',
        },
        reply_text: '할 일 목록을 확인하실 수 있습니다.',
      };
    }

    const title = text
      .replace(/^(?:할\s*일\s*[:：]\s*|투두\s*[:：]\s*)/, '')
      .replace(/\s*(할\s*일에\s*추가해\s*줘|할\s*일\s*추가해\s*줘|추가해\s*줘|등록해\s*줘)\s*$/, '')
      .trim();

    if (!title) {
      return buildClarifyOutcome(planId, text, '할 일로 추가할 내용을 알려 주세요.', {
        target_type: 'task',
      });
    }

    return {
      kind: 'plan',
      plan: {
        id: planId,
        intent: 'create_task',
        slots: {
          title,
          due_date: parsedDate.isoDate,
        },
        steps: [
          {
            order: 1,
            action: 'tasks.create',
            description: `'${title}' 할 일을 추가합니다.`,
          },
        ],
        requires_approval: true,
        risk_level: 'low',
        status: 'awaiting_approval',
      },
      reply_text: `'${title}' 할 일 추가 계획을 준비했습니다. 승인하시면 등록됩니다.`,
    };
  }

  // 8. 기타 판단 불가 짧은 입력 -> 질문 먼저
  return buildClarifyOutcome(
    planId,
    text,
    '요청 의도를 조금 더 자세히 말씀해 주시겠어요? (일정·할 일·메모·날씨 중 어떤 작업인가요?)',
  );
}
