import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cancelKoreanSpeech,
  getDefaultVoiceHost,
  getSpeechRecognitionCtor,
  isSpeechSynthesisSupported,
  speakKoreanText,
  type SpeechRecognitionInstance,
  type VoiceHost,
} from '../utils/voice';

const LISTEN_TIMEOUT_MS = 5000;

export interface UseVoiceAssistantOptions {
  onTranscript: (transcript: string) => Promise<void> | void;
  voiceBlocked?: boolean;
  host?: VoiceHost;
}

export interface UseVoiceAssistantReturn {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  micPermissionDenied: boolean;
  isListening: boolean;
  speakEnabled: boolean;
  voiceNotice: string | null;
  toggleListening: () => void;
  stopListening: () => void;
  toggleSpeak: () => void;
  speakReply: (text: string) => void;
  clearVoiceNotice: () => void;
}

export function useVoiceAssistant({
  onTranscript,
  voiceBlocked = false,
  host,
}: UseVoiceAssistantOptions): UseVoiceAssistantReturn {
  const resolvedHost = useMemo(() => host ?? getDefaultVoiceHost(), [host]);
  const recognitionSupported = getSpeechRecognitionCtor(resolvedHost) !== null;
  const synthesisSupported = isSpeechSynthesisSupported(resolvedHost);

  const [micPermissionDenied, setMicPermissionDenied] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false); // 기본값 꺼짐
  const [voiceNotice, setVoiceNotice] = useState<string | null>(() =>
    recognitionSupported
      ? null
      : '현재 브라우저는 음성 인식을 지원하지 않습니다. 아래 텍스트 입력창을 이용해 주세요.',
  );

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const manualStopRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearTimer();
    const instance = recognitionRef.current;
    if (instance) {
      manualStopRef.current = true;
      try {
        instance.stop();
      } catch {
        // 이미 중지된 경우 무시
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, [clearTimer]);

  useEffect(() => {
    let active = true;

    async function checkMicPermission() {
      if (!recognitionSupported || !resolvedHost.permissions) return;
      try {
        const status = await resolvedHost.permissions.query({ name: 'microphone' });
        if (!active) return;
        if (status.state === 'denied') {
          setMicPermissionDenied(true);
          setVoiceNotice(
            '마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크를 허용하거나 텍스트로 입력해 주세요.',
          );
        }
      } catch {
        // 일부 브라우저는 microphone permission query 미지원
      }
    }

    void checkMicPermission();
    return () => {
      active = false;
    };
  }, [recognitionSupported, resolvedHost.permissions]);

  useEffect(() => {
    if (voiceBlocked) {
      cancelKoreanSpeech(resolvedHost);
      stopListening();
    }
  }, [resolvedHost, stopListening, voiceBlocked]);

  useEffect(() => {
    return () => {
      clearTimer();
      const instance = recognitionRef.current;
      if (instance) {
        try {
          instance.abort();
        } catch {
          // 정리 시 무시
        }
      }
      cancelKoreanSpeech(resolvedHost);
    };
  }, [clearTimer, resolvedHost]);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor(resolvedHost);
    if (!Ctor) {
      setVoiceNotice(
        '현재 브라우저는 음성 인식을 지원하지 않습니다. 아래 텍스트 입력창을 이용해 주세요.',
      );
      return;
    }

    if (micPermissionDenied) {
      setVoiceNotice(
        '마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크를 허용하거나 텍스트로 입력해 주세요.',
      );
      return;
    }

    setVoiceNotice(null);
    manualStopRef.current = false;

    try {
      const recognition = new Ctor();
      recognition.lang = 'ko-KR';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        clearTimer();
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        setIsListening(false);
        recognitionRef.current = null;

        if (!transcript) {
          setVoiceNotice('음성을 인식하지 못했습니다. 다시 말씀하시거나 텍스트로 입력해 주세요.');
          return;
        }

        void onTranscriptRef.current(transcript);
      };

      recognition.onerror = (event) => {
        clearTimer();
        setIsListening(false);
        recognitionRef.current = null;

        if (event.error === 'aborted' && manualStopRef.current) {
          return;
        }

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicPermissionDenied(true);
          setVoiceNotice(
            '마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크를 허용하거나 텍스트로 입력해 주세요.',
          );
          return;
        }

        if (event.error === 'no-speech') {
          setVoiceNotice('음성이 입력되지 않았습니다. 다시 시도하거나 텍스트로 입력해 주세요.');
          return;
        }

        if (event.error === 'audio-capture') {
          setVoiceNotice('마이크 장치를 찾을 수 없습니다. 아래 텍스트 입력창을 이용해 주세요.');
          return;
        }

        setVoiceNotice('음성 인식 중 문제가 발생했습니다. 텍스트로 입력해 주세요.');
      };

      recognition.onend = () => {
        clearTimer();
        recognitionRef.current = null;
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();

      // 02_design.md '듣는 중' 5초 타임아웃 적용
      timeoutRef.current = setTimeout(() => {
        if (recognitionRef.current === recognition) {
          manualStopRef.current = true;
          try {
            recognition.abort();
          } catch {
            // 무시
          }
          recognitionRef.current = null;
          setIsListening(false);
          setVoiceNotice('음성이 입력되지 않아 듣기를 종료했습니다. 다시 누르거나 텍스트로 입력해 주세요.');
        }
      }, LISTEN_TIMEOUT_MS);
    } catch {
      clearTimer();
      recognitionRef.current = null;
      setIsListening(false);
      setVoiceNotice('음성 인식을 시작할 수 없습니다. 텍스트 입력창을 이용해 주세요.');
    }
  }, [clearTimer, micPermissionDenied, resolvedHost]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const toggleSpeak = useCallback(() => {
    if (!synthesisSupported) {
      setVoiceNotice('현재 브라우저는 음성 응답 읽기를 지원하지 않습니다.');
      return;
    }

    setSpeakEnabled((prev) => {
      const next = !prev;
      if (!next) {
        cancelKoreanSpeech(resolvedHost);
      }
      return next;
    });
  }, [resolvedHost, synthesisSupported]);

  const speakReply = useCallback(
    (text: string) => {
      if (voiceBlocked || !speakEnabled || !synthesisSupported) {
        return;
      }
      speakKoreanText(text, resolvedHost);
    },
    [resolvedHost, speakEnabled, synthesisSupported, voiceBlocked],
  );

  const clearVoiceNotice = useCallback(() => {
    setVoiceNotice(null);
  }, []);

  return {
    recognitionSupported,
    synthesisSupported,
    micPermissionDenied,
    isListening,
    speakEnabled,
    voiceNotice,
    toggleListening,
    stopListening,
    toggleSpeak,
    speakReply,
    clearVoiceNotice,
  };
}
