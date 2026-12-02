export interface KnowledgeAnswer {
  topic: string;
  answer: string;
  matched: boolean;
  searchUrl: string;
  naverUrl: string;
  wikiUrl: string;
}

interface KnowledgeEntry {
  keywords: string[];
  topic: string;
  answer: string;
}

const KNOWLEDGE_BASE: KnowledgeEntry[] = [
  {
    keywords: ['http', '하이퍼텍스트'],
    topic: 'HTTP',
    answer:
      'HTTP(HyperText Transfer Protocol)는 웹 브라우저와 서버가 HTML, JSON 같은 데이터를 주고받을 때 사용하는 기본 통신 규약입니다. 요청(Request)과 응답(Response) 구조로 동작합니다.',
  },
  {
    keywords: ['https', '보안 연결', 'ssl', 'tls'],
    topic: 'HTTPS',
    answer:
      'HTTPS는 HTTP에 TLS/SSL 암호화를 적용해 통신 내용을 보호하는 보안 프로토콜입니다. 로그인 정보 보호는 물론, 브라우저에서 카메라·마이크 권한을 사용하기 위해 반드시 필요합니다.',
  },
  {
    keywords: ['rest', 'rest api', 'restful'],
    topic: 'REST API',
    answer:
      'REST API는 웹의 URL로 자원을 표현하고 GET(조회), POST(생성), PATCH/PUT(수정), DELETE(삭제) 같은 HTTP 메서드로 작업을 수행하는 API 설계 방식입니다.',
  },
  {
    keywords: ['api', '에이피아이'],
    topic: 'API',
    answer:
      'API(Application Programming Interface)는 서로 다른 프로그램이나 서버·클라이언트가 정해진 규칙에 따라 데이터와 기능을 주고받을 수 있도록 만든 연결 통로입니다.',
  },
  {
    keywords: ['jwt', '제이더블유티', '토큰 인증'],
    topic: 'JWT (JSON Web Token)',
    answer:
      'JWT는 사용자 인증 정보를 JSON 형태로 담아 비밀키로 서명한 토큰입니다. 서버가 httpOnly 쿠키에 담아 발급하면 새로고침을 해도 로그인 상태를 안전하게 유지할 수 있습니다.',
  },
  {
    keywords: ['bcrypt', '비크립트', '해시', '비밀번호 암호화'],
    topic: 'bcrypt 해시',
    answer:
      'bcrypt는 비밀번호를 원문 그대로 저장하지 않고 솔트(salt)를 더해 복호화가 불가능한 해시값으로 변환하는 암호화 방식입니다. DB가 노출되어도 실제 비밀번호를 알아내기 어렵게 보호합니다.',
  },
  {
    keywords: ['sse', 'server-sent events', '실시간 동기화'],
    topic: 'SSE (Server-Sent Events)',
    answer:
      'SSE는 서버에서 클라이언트로 HTTP 연결을 유지한 채 실시간 이벤트를 단방향으로 푸시하는 기술입니다. 같은 계정으로 열어 둔 두 브라우저 창을 새로고침 없이 동기화할 때 활용합니다.',
  },
  {
    keywords: ['websocket', '웹소켓'],
    topic: 'WebSocket',
    answer:
      'WebSocket은 클라이언트와 서버가 하나의 연결 위에서 양방향으로 실시간 데이터를 주고받을 수 있는 통신 프로토콜입니다. 채팅, 게임, 실시간 협업 도구에 많이 쓰입니다.',
  },
  {
    keywords: ['postgresql', '포스트그레스', 'postgres', 'neon', '네온'],
    topic: 'PostgreSQL / Neon',
    answer:
      'PostgreSQL은 안정성과 SQL 표준 지원이 뛰어난 오픈소스 관계형 데이터베이스이며, Neon은 PostgreSQL을 서버리스 클라우드 환경에서 무료 플랜으로도 간편하게 쓸 수 있게 제공하는 서비스입니다.',
  },
  {
    keywords: ['sql', '데이터베이스', 'db', '디비'],
    topic: '데이터베이스 (SQL)',
    answer:
      '데이터베이스(DB)는 데이터를 체계적으로 저장·조회·수정하는 시스템입니다. SQL은 관계형 데이터베이스에서 테이블을 만들고(CREATE) 데이터를 조회(SELECT)·추가(INSERT)·수정(UPDATE)·삭제(DELETE)하는 언어입니다.',
  },
  {
    keywords: ['react', '리액트'],
    topic: 'React',
    answer:
      'React는 화면을 재사용 가능한 컴포넌트 단위로 나누고, 상태(state)가 바뀌면 필요한 부분만 효율적으로 다시 그려 주는 프런트엔드 UI 라이브러리입니다.',
  },
  {
    keywords: ['typescript', '타입스크립트'],
    topic: 'TypeScript',
    answer:
      'TypeScript는 JavaScript에 정적 타입 검사를 추가한 언어입니다. 코드를 실행하기 전에 오타나 잘못된 데이터 형식을 미리 잡아내어 버그를 줄여 줍니다.',
  },
  {
    keywords: ['javascript', '자바스크립트'],
    topic: 'JavaScript',
    answer:
      'JavaScript는 웹 브라우저에서 동적인 화면과 상호작용을 구현하고, Node.js를 통해 백엔드 서버까지 작성할 수 있는 프로그래밍 언어입니다.',
  },
  {
    keywords: ['node', 'nodejs', 'node.js', '노드'],
    topic: 'Node.js',
    answer:
      'Node.js는 브라우저 밖의 서버 환경에서도 JavaScript/TypeScript를 실행할 수 있게 해 주는 런타임입니다. 비동기 입출력 처리에 강해 웹 API 서버 구축에 널리 쓰입니다.',
  },
  {
    keywords: ['express', '익스프레스'],
    topic: 'Express',
    answer:
      'Express는 Node.js에서 라우팅, 미들웨어, JSON 응답 등 웹 서버와 REST API를 간결하게 만들 수 있도록 도와주는 대표적인 웹 프레임워크입니다.',
  },
  {
    keywords: ['vite', '바이트', '비트'],
    topic: 'Vite',
    answer:
      'Vite는 빠른 개발 서버와 최적화된 프로덕션 번들링을 제공하는 최신 프런트엔드 빌드 도구입니다.',
  },
  {
    keywords: ['git', '깃', 'github', '깃허브'],
    topic: 'Git / GitHub',
    answer:
      'Git은 코드 변경 이력을 기록하고 브랜치로 협업하는 분산 버전 관리 도구이며, GitHub는 Git 저장소를 온라인에 보관하고 공유·배포 연동할 수 있는 플랫폼입니다.',
  },
  {
    keywords: ['kpt', '회고'],
    topic: 'KPT 회고',
    answer:
      'KPT는 Keep(잘한 점·유지할 것), Problem(아쉬웠던 문제점), Try(다음에 시도할 개선안) 세 가지 항목으로 주간·프로젝트 경험을 정리하는 회고 기법입니다.',
  },
  {
    keywords: ['wcag', '웹 접근성', '접근성', '명암비'],
    topic: '웹 접근성 (WCAG AA)',
    answer:
      '웹 접근성은 시각·청각·운동 보조가 필요한 사용자를 포함해 누구나 웹사이트를 이용할 수 있게 하는 기준입니다. WCAG AA는 일반 텍스트 명암비 4.5:1 이상과 키보드 탐색 보장을 핵심으로 합니다.',
  },
  {
    keywords: ['상태 기계', 'state machine', '상태 전이'],
    topic: '상태 기계 (State Machine)',
    answer:
      '상태 기계는 시스템이 가질 수 있는 상태와 허용된 이벤트·전이 규칙을 명확히 정의하는 설계 기법입니다. 예를 들어 승인 없이 실행 상태로 넘어가지 못하도록 안전장치를 보장할 수 있습니다.',
  },
  {
    keywords: ['ai', '인공지능', 'llm', '거대 언어 모델'],
    topic: '인공지능 (AI / LLM)',
    answer:
      '인공지능(AI)은 컴퓨터가 학습·추론·언어 이해 같은 지능적 작업을 수행하는 기술입니다. LLM(거대 언어 모델)은 방대한 텍스트를 학습해 질문에 답하고 글을 작성하는 언어 인공지능입니다.',
  },
  {
    keywords: ['머신러닝', '딥러닝', '기계학습'],
    topic: '머신러닝과 딥러닝',
    answer:
      '머신러닝은 데이터를 바탕으로 컴퓨터가 스스로 패턴을 학습하는 AI 분야이며, 딥러닝은 그중에서도 여러 층의 인공신경망을 사용해 이미지·음성·언어처럼 복잡한 패턴을 학습하는 기법입니다.',
  },
  {
    keywords: ['파이썬', 'python'],
    topic: 'Python',
    answer:
      'Python은 문법이 간결하고 읽기 쉬워 데이터 분석, 인공지능, 웹 개발, 업무 자동화 등 다양한 분야에서 가장 널리 쓰이는 프로그래밍 언어입니다.',
  },
  {
    keywords: ['알고리즘', '시간 복잡도', '빅오'],
    topic: '알고리즘과 시간 복잡도',
    answer:
      '알고리즘은 문제를 해결하기 위한 단계별 절차이며, 시간 복잡도(Big-O)는 입력 크기 n이 커질 때 연산 횟수가 얼마나 늘어나는지 효율성을 나타내는 지표입니다.',
  },
  {
    keywords: ['dns', '도메인'],
    topic: 'DNS',
    answer:
      'DNS(Domain Name System)는 사람이 읽기 쉬운 도메인 이름(예: example.com)을 컴퓨터가 통신하는 IP 주소로 변환해 주는 인터넷 전화번호부 역할을 합니다.',
  },
  {
    keywords: ['쿠키', '세션', 'cookie', 'session'],
    topic: '쿠키와 세션',
    answer:
      '쿠키는 브라우저에 저장되는 작은 데이터 조각이며, 세션은 서버가 사용자의 로그인 상태를 식별·유지하는 단위입니다. httpOnly 쿠키를 사용하면 자바스크립트 탈취 위험을 줄일 수 있습니다.',
  },
  {
    keywords: ['cors', '코어스'],
    topic: 'CORS',
    answer:
      'CORS(Cross-Origin Resource Sharing)는 한 출처(도메인·포트)의 웹 페이지가 다른 출처의 서버 자원에 접근할 때 브라우저가 허용 여부를 검사하는 보안 정책입니다.',
  },
  {
    keywords: ['광합성'],
    topic: '광합성',
    answer:
      '광합성은 식물이 빛 에너지를 이용해 물과 이산화탄소로부터 양분(포도당)을 만들고 산소를 배출하는 생명 작용입니다.',
  },
  {
    keywords: ['상대성 이론', '상대성이론', '아인슈타인'],
    topic: '상대성 이론',
    answer:
      '아인슈타인의 상대성 이론은 빛의 속도는 모든 관찰자에게 일정하며, 속도와 중력에 따라 시간과 공간이 상대적으로 변한다는 물리학 이론입니다.',
  },
  {
    keywords: ['인플레이션', '물가 상승'],
    topic: '인플레이션',
    answer:
      '인플레이션은 전반적인 상품과 서비스의 물가 수준이 지속적으로 올라 화폐의 구매력이 떨어지는 경제 현상입니다.',
  },
  {
    keywords: ['gdp', '국내총생산'],
    topic: 'GDP (국내총생산)',
    answer:
      'GDP(Gross Domestic Product)는 일정 기간 동안 한 나라의 국경 안에서 생산된 모든 최종 재화와 서비스의 시장 가치 합계를 의미합니다.',
  },
  {
    keywords: ['금리', '기준금리'],
    topic: '금리 (기준금리)',
    answer:
      '금리는 돈을 빌리거나 맡길 때 적용되는 이자율입니다. 중앙은행이 정하는 기준금리가 오르면 대출·예금 이자가 올라가고 소비와 물가 상승이 둔화되는 경향이 있습니다.',
  },
  {
    keywords: ['비비', '사용법', '제스처', '어떻게 써'],
    topic: '비비 사용법',
    answer:
      '로그인하시면 바로 음성으로 대화하거나 텍스트를 입력하실 수 있습니다. 일정·할 일·메모 추가와 변경은 계획 카드를 확인한 뒤 승인(클릭 또는 엄지 척 2초)해야 실행되며, 날씨·맛집 검색·메일 답장 초안·궁금한 개념 질문은 바로 답변해 드립니다.',
  },
];

function formatKoreanNow(now: Date): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  const dow = weekdays[kst.getUTCDay()];
  const hour24 = kst.getUTCHours();
  const minute = kst.getUTCMinutes();
  const meridiem = hour24 < 12 ? '오전' : '오후';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${year}년 ${month}월 ${day}일 ${dow}요일 ${meridiem} ${hour12}시 ${minute}분`;
}

function trySafeArithmetic(text: string): { expr: string; result: string } | null {
  const normalized = text
    .replace(/더하기|플러스/g, '+')
    .replace(/빼기|마이너스/g, '-')
    .replace(/곱하기|×/g, '*')
    .replace(/나누기|÷/g, '/');

  const match = normalized.match(/(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;

  const left = Number(match[1]);
  const op = match[2];
  const right = Number(match[3]);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return null;

  let value: number;
  if (op === '+') value = left + right;
  else if (op === '-') value = left - right;
  else if (op === '*') value = left * right;
  else {
    if (right === 0) {
      return { expr: `${left} ÷ 0`, result: '0으로는 나눌 수 없습니다' };
    }
    value = left / right;
  }

  const formatted = Number.isInteger(value) ? String(value) : Number(value.toFixed(4)).toString();
  const opLabel = op === '*' ? '×' : op === '/' ? '÷' : op;
  return { expr: `${left} ${opLabel} ${right}`, result: formatted };
}

function tryUnitConversion(text: string): string | null {
  const cToF = text.match(/섭씨\s*(-?\d+(?:\.\d+)?)\s*도.*화씨/);
  if (cToF) {
    const c = Number(cToF[1]);
    const f = Number(((c * 9) / 5 + 32).toFixed(1));
    return `섭씨 ${c}도는 화씨 약 ${f}도입니다.`;
  }

  const fToC = text.match(/화씨\s*(-?\d+(?:\.\d+)?)\s*도.*섭씨/);
  if (fToC) {
    const f = Number(fToC[1]);
    const c = Number((((f - 32) * 5) / 9).toFixed(1));
    return `화씨 ${f}도는 섭씨 약 ${c}도입니다.`;
  }

  const kmToM = text.match(/(\d+(?:\.\d+)?)\s*(?:km|킬로미터|키로미터).*(?:미터|m\b)/i);
  if (kmToM) {
    const km = Number(kmToM[1]);
    return `${km}km는 ${km * 1000}m입니다.`;
  }

  const cmToInch = text.match(/(\d+(?:\.\d+)?)\s*(?:cm|센치|센티미터).*인치/i);
  if (cmToInch) {
    const cm = Number(cmToInch[1]);
    return `${cm}cm는 약 ${(cm / 2.54).toFixed(2)}인치입니다.`;
  }

  const inchToCm = text.match(/(\d+(?:\.\d+)?)\s*(?:inch|인치).*(?:cm|센치|센티)/i);
  if (inchToCm) {
    const inch = Number(inchToCm[1]);
    return `${inch}인치는 약 ${(inch * 2.54).toFixed(2)}cm입니다.`;
  }

  const kgToLb = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|킬로그램|키로).*(?:파운드|lb)/i);
  if (kgToLb) {
    const kg = Number(kgToLb[1]);
    return `${kg}kg은 약 ${(kg * 2.20462).toFixed(2)}파운드(lb)입니다.`;
  }

  return null;
}

function buildLinks(query: string) {
  const encoded = encodeURIComponent(query);
  return {
    searchUrl: `https://www.google.com/search?q=${encoded}`,
    naverUrl: `https://search.naver.com/search.naver?query=${encoded}`,
    wikiUrl: `https://ko.wikipedia.org/w/index.php?search=${encoded}`,
  };
}

export function isQuestionInput(text: string): boolean {
  return /(\?$|뭐야|뭐예요|뭐에요|뭔가요|무엇|무슨\s*뜻|무슨\s*의미|알려\s*줘|알려줘|설명해|궁금|어떻게|왜\s|언제\s|누가\s|뜻이|의미가|차이|몇\s*시|며칠|무슨\s*요일|계산|얼마|더하기|빼기|곱하기|나누기|섭씨|화씨|인치|킬로미터|파운드|인가요|일까요|할까요|나요$|란\s*$|이란\s*$)/.test(
    text,
  );
}

function extractQuestionTopic(text: string): string {
  const cleaned = text
    .replace(/\?+/g, '')
    .replace(
      /(이|가|은|는|을|를)?\s*(뭐야|뭐예요|뭐에요|뭔가요|무엇인가요|무엇이야|무엇인지|무슨\s*뜻이야|무슨\s*뜻이에요|뜻\s*알려\s*줘|뜻\s*알려줘|뜻이\s*뭐야|의미가\s*뭐야|설명해\s*줘|설명해줘|알려\s*줘|알려줘|궁금해|궁금해요|이란\s*무엇인가요|란\s*무엇인가요|이란|란)\s*$/g,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || text.replace(/\?+/g, '').trim();
}

/**
 * 외부 AI 없이 규칙·계산·내장 지식 백과로 질문에 한국어 존댓말 답변을 제공합니다.
 */
export function answerKnowledgeQuestion(text: string, now = new Date()): KnowledgeAnswer {
  // 1. 현재 시간 · 날짜 · 요일
  if (/(몇\s*시|현재\s*시간|지금\s*시간|오늘\s*며칠|오늘\s*날짜|무슨\s*요일)/.test(text)) {
    const formatted = formatKoreanNow(now);
    const links = buildLinks('한국 현재 시간');
    return {
      topic: '현재 날짜 및 시각',
      answer: `현재 한국 시각 기준 ${formatted}입니다.`,
      matched: true,
      ...links,
    };
  }

  // 2. 단위 변환
  const unitAns = tryUnitConversion(text);
  if (unitAns) {
    const topic = extractQuestionTopic(text);
    return {
      topic: topic || '단위 변환',
      answer: unitAns,
      matched: true,
      ...buildLinks(topic || text),
    };
  }

  // 3. 사칙연산 계산
  const mathAns = trySafeArithmetic(text);
  if (mathAns) {
    return {
      topic: `${mathAns.expr} 계산`,
      answer: `${mathAns.expr}의 계산 결과는 ${mathAns.result}입니다.`,
      matched: true,
      ...buildLinks(mathAns.expr),
    };
  }

  // 4. 내장 지식 백과 매칭
  const lower = text.toLowerCase();
  const topic = extractQuestionTopic(text);
  const found = KNOWLEDGE_BASE.find((entry) =>
    entry.keywords.some((kw) => lower.includes(kw.toLowerCase())),
  );

  if (found) {
    return {
      topic: found.topic,
      answer: found.answer,
      matched: true,
      ...buildLinks(found.topic),
    };
  }

  // 5. 내장 사전에 없는 질문: 할 일로 오인하지 않고 정중한 안내 + 바로 검색 링크 제공
  return {
    topic,
    answer: `'${topic}'에 대한 설명은 내장 지식 사전에 등록되어 있지 않습니다. 본 서비스는 외부 AI 미연동 규칙에 따라 동작하므로, 아래 버튼에서 Google·Naver·위키백과 검색 결과를 바로 확인해 보세요.`,
    matched: false,
    ...buildLinks(topic),
  };
}
