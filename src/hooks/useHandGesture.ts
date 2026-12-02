import { FaceDetector, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createFacePresenceStateMachine,
  type FacePresenceState,
} from '../utils/facePresence';
import {
  classifyHandGesture,
  createGestureStateMachine,
  type GestureAction,
  type GestureState,
} from '../utils/gesture';

export interface UseHandGestureOptions {
  enabled: boolean;
  awayDetectionEnabled: boolean;
  onGestureConfirmed: (gesture: GestureAction) => void;
  onAwayMasked?: () => void;
}

export interface UseHandGestureReturn {
  cameraActive: boolean;
  cameraLoading: boolean;
  cameraError: string | null;
  faceState: FacePresenceState;
  isMasked: boolean;
  absentSeconds: number;
  gestureState: GestureState;
  candidateGesture: GestureAction | null;
  holdProgressPct: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
}

const LOCAL_WASM_PATH = '/mediapipe/wasm';
const LOCAL_HAND_MODEL_PATH = '/models/hand_landmarker.task';
const LOCAL_FACE_MODEL_PATH = '/models/blaze_face_short_range.tflite';

export function useHandGesture({
  enabled,
  awayDetectionEnabled,
  onGestureConfirmed,
  onAwayMasked,
}: UseHandGestureOptions): UseHandGestureReturn {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceState, setFaceState] = useState<FacePresenceState>('present');
  const [isMasked, setIsMasked] = useState(false);
  const [absentSeconds, setAbsentSeconds] = useState(0);
  const [gestureState, setGestureState] = useState<GestureState>('idle');
  const [candidateGesture, setCandidateGesture] = useState<GestureAction | null>(null);
  const [holdProgressPct, setHoldProgressPct] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const faceDetectorRef = useRef<FaceDetector | null>(null);
  const rafRef = useRef<number | null>(null);
  const gestureMachineRef = useRef(createGestureStateMachine());
  const faceMachineRef = useRef(createFacePresenceStateMachine());
  const awayEnabledRef = useRef(awayDetectionEnabled);
  awayEnabledRef.current = awayDetectionEnabled;

  const onGestureRef = useRef(onGestureConfirmed);
  onGestureRef.current = onGestureConfirmed;
  const onAwayMaskedRef = useRef(onAwayMasked);
  onAwayMaskedRef.current = onAwayMasked;

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    gestureMachineRef.current.reset();
    faceMachineRef.current.reset();
    setCameraActive(false);
    setCameraLoading(false);
    setFaceState('present');
    setIsMasked(false);
    setAbsentSeconds(0);
    setGestureState('idle');
    setCandidateGesture(null);
    setHoldProgressPct(0);
  }, []);

  useEffect(() => {
    if (!enabled) {
      stopCamera();
    }
  }, [enabled, stopCamera]);

  // 설정에서 '자리 비움 감지' 끄기 시 카메라 종료 및 가림 해제
  useEffect(() => {
    if (!awayDetectionEnabled) {
      stopCamera();
    }
  }, [awayDetectionEnabled, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
      handLandmarkerRef.current?.close();
      handLandmarkerRef.current = null;
      faceDetectorRef.current?.close();
      faceDetectorRef.current = null;
    };
  }, [stopCamera]);

  const ensureModelsLoaded = useCallback(async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);

      if (!handLandmarkerRef.current) {
        try {
          handLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: LOCAL_HAND_MODEL_PATH,
            },
            runningMode: 'VIDEO',
            numHands: 1,
          });
        } catch {
          // 제스처 모델 초기화 실패 시에도 카메라 및 다른 기능을 멈추지 않음
        }
      }

      if (awayEnabledRef.current && !faceDetectorRef.current) {
        try {
          faceDetectorRef.current = await FaceDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: LOCAL_FACE_MODEL_PATH,
            },
            runningMode: 'VIDEO',
            minDetectionConfidence: 0.5,
          });
        } catch {
          // 얼굴 존재 감지 실패가 앱이나 다른 기능을 멈추지 않음
          setCameraError('얼굴 존재 감지를 초기화하지 못했으나 다른 기능은 정상 동작합니다.');
        }
      }
    } catch {
      setCameraError('제스처·얼굴 인식 모델을 불러오지 못했으나 버튼·음성으로 정상 이용하실 수 있습니다.');
    }
  }, []);

  // <video> 요소가 실제로 DOM에 마운트된 뒤 스트림을 연결하고 프레임 감지를 시작합니다.
  useEffect(() => {
    if (!cameraActive) {
      return;
    }

    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) {
      return;
    }

    let cancelled = false;
    video.srcObject = stream;
    void video.play().catch(() => {
      // 자동재생 예외 무시
    });

    let lastVideoTime = -1;

    const detectFrame = () => {
      if (cancelled) {
        return;
      }
      const currentVideo = videoRef.current;
      if (!currentVideo || !streamRef.current) {
        return;
      }

      if (currentVideo.readyState >= 2 && currentVideo.currentTime !== lastVideoTime) {
        lastVideoTime = currentVideo.currentTime;
        const nowMs = performance.now();

        // 1. 얼굴 존재 여부만 판단 (좌표·이미지·식별·표정·나이·성별 미사용/미저장)
        let maskedNow = false;
        if (awayEnabledRef.current && faceDetectorRef.current) {
          try {
            const faceResult = faceDetectorRef.current.detectForVideo(currentVideo, nowMs);
            const facePresent = (faceResult.detections?.length ?? 0) > 0;
            const faceTick = faceMachineRef.current.tick(facePresent, nowMs);

            maskedNow = faceTick.isMasked;
            setFaceState(faceTick.state);
            setIsMasked(faceTick.isMasked);
            setAbsentSeconds(faceTick.absentSeconds);

            if (faceTick.justMasked) {
              onAwayMaskedRef.current?.();
            }
          } catch {
            // 감지 실패 시 앱을 멈추지 않고 안전하게 정상 표시 유지
          }
        }

        // 2. 손 제스처 감지 (자리 이탈 가림 중에는 제스처 동작 차단)
        if (!maskedNow && handLandmarkerRef.current) {
          try {
            const handResult = handLandmarkerRef.current.detectForVideo(currentVideo, nowMs);
            const detected = classifyHandGesture(handResult.landmarks);
            const tick = gestureMachineRef.current.tick(detected, nowMs);

            setGestureState(tick.state);
            setCandidateGesture(tick.candidateGesture);
            setHoldProgressPct(tick.holdProgressPct);

            if (tick.confirmedGesture) {
              onGestureRef.current(tick.confirmedGesture);
            }
          } catch {
            // 제스처 감지 실패 시 앱을 멈추지 않음
          }
        }
      }

      rafRef.current = requestAnimationFrame(detectFrame);
    };

    rafRef.current = requestAnimationFrame(detectFrame);

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive]);

  const startCamera = useCallback(async () => {
    if (cameraLoading || cameraActive) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError('현재 브라우저는 카메라를 지원하지 않거나 HTTPS 보안 연결이 아닙니다. 버튼·음성으로 이용해 주세요.');
      return;
    }

    setCameraLoading(true);
    setCameraError(null);

    try {
      // 사용자 클릭 컨텍스트 안에서 즉시 카메라 권한을 요청합니다.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);
      setCameraLoading(false);

      // 비전 모델은 카메라 화면 표시를 막지 않고 백그라운드로 초기화합니다.
      void ensureModelsLoaded();
    } catch {
      stopCamera();
      setCameraError(
        '카메라 권한이 거부되었거나 장치를 사용할 수 없습니다. 버튼과 음성 명령으로 동일하게 제어하실 수 있습니다.',
      );
    }
  }, [cameraActive, cameraLoading, ensureModelsLoaded, stopCamera]);

  return {
    cameraActive,
    cameraLoading,
    cameraError,
    faceState,
    isMasked,
    absentSeconds,
    gestureState,
    candidateGesture,
    holdProgressPct,
    videoRef,
    startCamera,
    stopCamera,
  };
}
