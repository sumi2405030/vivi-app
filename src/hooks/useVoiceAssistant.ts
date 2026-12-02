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

// 사용자가 문장 중간에 잠깐 숨 고르는 시간(1.8초) 동안은 절대 말을 끊지 않고 끝까지 기다립니다.
const SPEECH_COMMIT_SILENCE_MS = 1800;
const RESTART_DELAY_MS = 350;
const MAX_SPEAKING_GUARD_MS = 15000;

export interface UseVoiceAssistantOptions {
  enabled: boolean;
  onTranscript: (transcript: string) => Promise<void> | void;
  voiceBlocked?: boolean;
  host?: VoiceHost;
}

export interface UseVoiceAssistantReturn {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  micPermissionDenied: boolean;
  voiceChatEnabled: boolean;
  isListening: boolean;
  isUserSpeaking: boolean;
  liveTranscript: string;
  speakEnabled: boolean;
  voiceNotice: string | null;
  toggleVoiceChat: () => void;
  stopListening: () => void;
  toggleSpeak: () => void;
  speakReply: (text: string) => void;
  clearVoiceNotice: () => void;
}

/**
 * 로그인 직후 별도 호출어나 듣기 버튼 없이 바로 연속 음성 대화를 수행하는 훅입니다.
 * - 발화 도중 타임아웃으로 말을 끊지 않으며, 사용자가 말을 마치고 1.8초간 멈춘 뒤에야 전체 문장을 전송합니다.
 * - 비비가 음성으로 대답하는 동안에는 마이크를 잠시 멈추고, 대답이 끝나면 자동으로 다시 듣기를 재개합니다.
 */
export function useVoiceAssistant({
  enabled,
  onTranscript,
  voiceBlocked = false,
  host,
}: UseVoiceAssistantOptions): UseVoiceAssistantReturn {
  const resolvedHost = useMemo(() => host ?? getDefaultVoiceHost(), [host]);
  const recognitionSupported = getSpeechRecognitionCtor(resolvedHost) !== null;
  const synthesisSupported = isSpeechSynthesisSupported(resolvedHost);

  const [micPermissionDenied, setMicPermissionDenied] = useState(false);
  const [voiceChatEnabled, setVoiceChatEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [speakEnabled, setSpeakEnabled] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(() =>
    recognitionSupported
      ? null
      : '현재 브라우저는 음성 인식을 지원하지 않습니다. 아래 텍스트 입력창을 이용해 주세요.',
  );

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSpeakingReplyRef = useRef(false);
  const finalBufferRef = useRef('');
  const interimBufferRef = useRef('');
  const processedIndexRef = useRef(0);
  const wantActiveRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const shouldBeListening =
    enabled &&
    voiceChatEnabled &&
    recognitionSupported &&
    !micPermissionDenied &&
    !voiceBlocked;
  wantActiveRef.current = shouldBeListening;

  const clearCommitTimer = useCallback(() => {
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearSpeakGuard = useCallback(() => {
    if (speakGuardTimerRef.current !== null) {
      clearTimeout(speakGuardTimerRef.current);
      speakGuardTimerRef.current = null;
    }
  }, []);

  const resetBuffers = useCallback(() => {
    finalBufferRef.current = '';
    interimBufferRef.current = '';
    processedIndexRef.current = 0;
    setIsUserSpeaking(false);
    setLiveTranscript('');
  }, []);

  const stopRecognitionInstance = useCallback(() => {
    clearCommitTimer();
    clearRestartTimer();
    const instance = recognitionRef.current;
    if (instance) {
      recognitionRef.current = null;
      try {
        instance.abort();
      } catch {
        // 이미 종료된 경우 무시
      }
    }
    setIsListening(false);
    resetBuffers();
  }, [clearCommitTimer, clearRestartTimer, resetBuffers]);

  const flushAccumulatedSpeech = useCallback(() => {
    clearCommitTimer();
    const combined = `${finalBufferRef.current} ${interimBufferRef.current}`
      .replace(/\s+/g, ' ')
      .trim();

    if (!combined) {
      setIsUserSpeaking(false);
      setLiveTranscript('');
      return;
    }

    // 전송 직전 인식 세션을 깔끔히 리셋해 중복 전송을 막습니다.
    finalBufferRef.current = '';
    interimBufferRef.current = '';
    setIsUserSpeaking(false);
    setLiveTranscript('');

    const current = recognitionRef.current;
    if (current) {
      recognitionRef.current = null;
      try {
        current.stop();
      } catch {
        // 무시
      }
      setIsListening(false);
    }

    void onTranscriptRef.current(combined);
  }, [clearCommitTimer]);

  const startContinuousRecognition = useCallback(() => {
    if (!wantActiveRef.current || isSpeakingReplyRef.current || recognitionRef.current) {
      return;
    }
    const Ctor = getSpeechRecognitionCtor(resolvedHost);
    if (!Ctor) return;

    try {
      const recognition = new Ctor();
      recognition.lang = 'ko-KR';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      processedIndexRef.current = 0;
      finalBufferRef.current = '';
      interimBufferRef.current = '';

      recognition.onresult = (event) => {
        if (isSpeakingReplyRef.current) {
          return;
        }

        let interimChunk = '';
        const startIdx = Math.max(event.resultIndex ?? 0, processedIndexRef.current);
        for (let i = startIdx; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript?.trim() ?? '';
          if (!text) continue;

          if (result.isFinal) {
            finalBufferRef.current = `${finalBufferRef.current} ${text}`.trim();
            processedIndexRef.current = i + 1;
          } else {
            interimChunk = `${interimChunk} ${text}`.trim();
          }
        }

        interimBufferRef.current = interimChunk;
        const preview = `${finalBufferRef.current} ${interimBufferRef.current}`
          .replace(/\s+/g, ' ')
          .trim();

        if (preview) {
          setIsUserSpeaking(true);
          setLiveTranscript(preview);
          setVoiceNotice(null);

          // 사용자가 계속 말하고 있는 동안 매 단어마다 침묵 타이머를 새로 연장합니다.
          clearCommitTimer();
          commitTimerRef.current = setTimeout(() => {
            flushAccumulatedSpeech();
          }, SPEECH_COMMIT_SILENCE_MS);
        }
      };

      recognition.onerror = (event) => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
        setIsListening(false);

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          clearCommitTimer();
          clearRestartTimer();
          resetBuffers();
          setMicPermissionDenied(true);
          setVoiceChatEnabled(false);
          setVoiceNotice(
            '마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크를 허용하거나 텍스트로 입력해 주세요.',
          );
          return;
        }

        if (event.error === 'audio-capture') {
          clearCommitTimer();
          clearRestartTimer();
          resetBuffers();
          setVoiceChatEnabled(false);
          setVoiceNotice('마이크 장치를 찾을 수 없습니다. 아래 텍스트 입력창을 이용해 주세요.');
          return;
        }

        // no-speech, aborted 등은 대화 끊김 없이 조용히 재시작합니다.
        if (wantActiveRef.current && !isSpeakingReplyRef.current) {
          clearRestartTimer();
          restartTimerRef.current = setTimeout(() => {
            startContinuousRecognition();
          }, RESTART_DELAY_MS);
        }
      };

      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
        setIsListening(false);

        // 브라우저가 무음 등으로 세션을 자동 종료했을 때, 아직 전송 안 된 발화가 있으면 그대로 이어 받거나 전송합니다.
        const pending = `${finalBufferRef.current} ${interimBufferRef.current}`
          .replace(/\s+/g, ' ')
          .trim();
        if (pending && !isSpeakingReplyRef.current) {
          flushAccumulatedSpeech();
        }

        if (wantActiveRef.current && !isSpeakingReplyRef.current) {
          clearRestartTimer();
          restartTimerRef.current = setTimeout(() => {
            startContinuousRecognition();
          }, RESTART_DELAY_MS);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
    }
  }, [
    clearCommitTimer,
    clearRestartTimer,
    flushAccumulatedSpeech,
    resetBuffers,
    resolvedHost,
  ]);

  // 마이크 권한 사전 확인
  useEffect(() => {
    let active = true;
    async function checkMicPermission() {
      if (!recognitionSupported || !resolvedHost.permissions) return;
      try {
        const status = await resolvedHost.permissions.query({ name: 'microphone' });
        if (!active) return;
        if (status.state === 'denied') {
          setMicPermissionDenied(true);
          setVoiceChatEnabled(false);
          setVoiceNotice(
            '마이크 권한이 거부되었습니다. 브라우저 설정에서 마이크를 허용하거나 텍스트로 입력해 주세요.',
          );
        }
      } catch {
        // 일부 브라우저 미지원
      }
    }
    void checkMicPermission();
    return () => {
      active = false;
    };
  }, [recognitionSupported, resolvedHost.permissions]);

  // 로그인 직후 자동 연속 음성 대화 시작 (새로고침 등 제스처 없는 경우 첫 클릭 시 자동 활성화)
  useEffect(() => {
    if (!shouldBeListening) {
      stopRecognitionInstance();
      return;
    }

    startContinuousRecognition();

    const handleFirstInteraction = () => {
      if (wantActiveRef.current && !recognitionRef.current && !isSpeakingReplyRef.current) {
        startContinuousRecognition();
      }
    };
    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      stopRecognitionInstance();
    };
  }, [shouldBeListening, startContinuousRecognition, stopRecognitionInstance]);

  // 자리 이탈 가림 시 즉시 음성 중지
  useEffect(() => {
    if (voiceBlocked) {
      clearSpeakGuard();
      isSpeakingReplyRef.current = false;
      cancelKoreanSpeech(resolvedHost);
      stopRecognitionInstance();
    }
  }, [clearSpeakGuard, resolvedHost, stopRecognitionInstance, voiceBlocked]);

  // 언마운트 정리
  useEffect(() => {
    return () => {
      clearSpeakGuard();
      stopRecognitionInstance();
      cancelKoreanSpeech(resolvedHost);
    };
  }, [clearSpeakGuard, resolvedHost, stopRecognitionInstance]);

  const stopListening = useCallback(() => {
    stopRecognitionInstance();
  }, [stopRecognitionInstance]);

  const toggleVoiceChat = useCallback(() => {
    if (!recognitionSupported) {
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
    setVoiceChatEnabled((prev) => !prev);
  }, [micPermissionDenied, recognitionSupported]);

  const toggleSpeak = useCallback(() => {
    if (!synthesisSupported) {
      setVoiceNotice('현재 브라우저는 음성 응답 읽기를 지원하지 않습니다.');
      return;
    }

    setSpeakEnabled((prev) => {
      const next = !prev;
      if (!next) {
        clearSpeakGuard();
        isSpeakingReplyRef.current = false;
        cancelKoreanSpeech(resolvedHost);
        if (wantActiveRef.current) {
          startContinuousRecognition();
        }
      }
      return next;
    });
  }, [clearSpeakGuard, resolvedHost, startContinuousRecognition, synthesisSupported]);

  const speakReply = useCallback(
    (text: string) => {
      if (voiceBlocked || !speakEnabled || !synthesisSupported) {
        return;
      }

      // 사용자가 현재 말하고 있는 중이라면 절대 말을 끊지 않습니다.
      if (finalBufferRef.current.trim().length > 0 || interimBufferRef.current.trim().length > 0) {
        return;
      }

      stopRecognitionInstance();
      isSpeakingReplyRef.current = true;
      clearSpeakGuard();

      const resumeAfterReply = () => {
        clearSpeakGuard();
        isSpeakingReplyRef.current = false;
        if (wantActiveRef.current) {
          restartTimerRef.current = setTimeout(() => {
            startContinuousRecognition();
          }, 250);
        }
      };

      speakGuardTimerRef.current = setTimeout(resumeAfterReply, MAX_SPEAKING_GUARD_MS);

      const started = speakKoreanText(text, resolvedHost, {
        onEnd: resumeAfterReply,
      });
      if (!started) {
        resumeAfterReply();
      }
    },
    [
      clearSpeakGuard,
      resolvedHost,
      speakEnabled,
      startContinuousRecognition,
      stopRecognitionInstance,
      synthesisSupported,
      voiceBlocked,
    ],
  );

  const clearVoiceNotice = useCallback(() => {
    setVoiceNotice(null);
  }, []);

  return {
    recognitionSupported,
    synthesisSupported,
    micPermissionDenied,
    voiceChatEnabled,
    isListening,
    isUserSpeaking,
    liveTranscript,
    speakEnabled,
    voiceNotice,
    toggleVoiceChat,
    stopListening,
    toggleSpeak,
    speakReply,
    clearVoiceNotice,
  };
}
