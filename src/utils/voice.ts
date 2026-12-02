export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal?: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex?: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

export interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export interface VoiceHost {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
  speechSynthesis?: {
    speak(utterance: SpeechSynthesisUtterance): void;
    cancel(): void;
  };
  SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance;
  permissions?: {
    query(desc: { name: string }): Promise<{ state: string }>;
  };
}

export function getDefaultVoiceHost(): VoiceHost {
  if (typeof window === 'undefined') {
    return {};
  }
  const win = window as unknown as VoiceHost;
  return {
    SpeechRecognition: win.SpeechRecognition,
    webkitSpeechRecognition: win.webkitSpeechRecognition,
    speechSynthesis: win.speechSynthesis,
    SpeechSynthesisUtterance: win.SpeechSynthesisUtterance,
    permissions:
      typeof navigator !== 'undefined'
        ? (navigator.permissions as VoiceHost['permissions'])
        : undefined,
  };
}

export function getSpeechRecognitionCtor(host: VoiceHost): SpeechRecognitionConstructor | null {
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

export function isSpeechSynthesisSupported(host: VoiceHost): boolean {
  return Boolean(host.speechSynthesis && host.SpeechSynthesisUtterance);
}

export function speakKoreanText(
  text: string,
  host: VoiceHost = getDefaultVoiceHost(),
  options?: { onEnd?: () => void },
): boolean {
  const trimmed = text.trim();
  if (!trimmed || !host.speechSynthesis || !host.SpeechSynthesisUtterance) {
    options?.onEnd?.();
    return false;
  }

  host.speechSynthesis.cancel();
  const utterance = new host.SpeechSynthesisUtterance(trimmed);
  utterance.lang = 'ko-KR';
  if (options?.onEnd) {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      options.onEnd?.();
    };
    utterance.onend = done;
    utterance.onerror = done;
  }
  host.speechSynthesis.speak(utterance);
  return true;
}

export function cancelKoreanSpeech(host: VoiceHost = getDefaultVoiceHost()): void {
  host.speechSynthesis?.cancel();
}
