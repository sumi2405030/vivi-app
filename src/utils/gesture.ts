export type GestureAction = 'approve' | 'reject' | 'cancel' | 'next';
export type GestureState = 'idle' | 'candidate' | 'confirmed' | 'ignored';

export interface HandLandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

export interface FingerExtensionState {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

export const GESTURE_MIN_HOLD_MS = 500;
export const GESTURE_APPROVE_HOLD_MS = 2000;

function dist2D(a: HandLandmarkPoint, b: HandLandmarkPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function isFingerExtended(
  landmarks: readonly HandLandmarkPoint[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
): boolean {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  const wristToTip = dist2D(wrist, tip);
  const wristToPip = dist2D(wrist, pip);
  const mcpToTip = dist2D(mcp, tip);
  const mcpToPip = dist2D(mcp, pip);

  return wristToTip > wristToPip * 1.1 && mcpToTip > mcpToPip * 1.06;
}

function isThumbExtended(landmarks: readonly HandLandmarkPoint[]): boolean {
  const cmc = landmarks[1];
  const mcp = landmarks[2];
  const ip = landmarks[3];
  const tip = landmarks[4];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  const palmWidth = Math.max(dist2D(indexMcp, pinkyMcp), 0.04);
  const tipToIndexMcp = dist2D(tip, indexMcp);
  const tipToMiddleMcp = dist2D(tip, middleMcp);
  const tipToPinkyMcp = dist2D(tip, pinkyMcp);
  const ipToPinkyMcp = dist2D(ip, pinkyMcp);
  const mcpToTip = dist2D(mcp, tip);
  const mcpToIp = dist2D(mcp, ip);
  const cmcToTip = dist2D(cmc, tip);

  return (
    tipToPinkyMcp > ipToPinkyMcp * 1.06 &&
    tipToIndexMcp > palmWidth * 0.52 &&
    tipToMiddleMcp > palmWidth * 0.6 &&
    mcpToTip > mcpToIp * 1.2 &&
    cmcToTip > palmWidth * 0.85
  );
}

/**
 * 21개 손 랜드마크의 손가락 펴짐 여부를 판단해 4가지 제스처 중 하나를 반환합니다.
 * 좌표는 호출 순간 메모리에서만 읽으며 저장·로그하지 않습니다.
 */
export function detectFingerExtensions(
  landmarks: readonly HandLandmarkPoint[],
): FingerExtensionState | null {
  if (landmarks.length < 21) {
    return null;
  }

  return {
    thumb: isThumbExtended(landmarks),
    index: isFingerExtended(landmarks, 5, 6, 8),
    middle: isFingerExtended(landmarks, 9, 10, 12),
    ring: isFingerExtended(landmarks, 13, 14, 16),
    pinky: isFingerExtended(landmarks, 17, 18, 20),
  };
}

/**
 * 한 손(hands.length === 1)만 인식해 엄지 척·주먹·손바닥·검지를 판별합니다.
 */
export function classifyHandGesture(
  hands: readonly (readonly HandLandmarkPoint[])[],
): GestureAction | null {
  if (hands.length !== 1) {
    return null;
  }

  const landmarks = hands[0];
  const ext = detectFingerExtensions(landmarks);
  if (!ext) {
    return null;
  }

  // 엄지 척: 엄지만 펴짐 (위쪽 또는 측면 여유 포함)
  if (ext.thumb && !ext.index && !ext.middle && !ext.ring && !ext.pinky) {
    const thumbTip = landmarks[4];
    const thumbMcp = landmarks[2];
    if (thumbTip.y < thumbMcp.y + 0.04) {
      return 'approve';
    }
    return null;
  }

  // 주먹: 모두 접힘
  if (!ext.thumb && !ext.index && !ext.middle && !ext.ring && !ext.pinky) {
    return 'reject';
  }

  // 손바닥: 모두 펴짐
  if (ext.thumb && ext.index && ext.middle && ext.ring && ext.pinky) {
    return 'cancel';
  }

  // 검지: 검지만 펴짐
  if (!ext.thumb && ext.index && !ext.middle && !ext.ring && !ext.pinky) {
    return 'next';
  }

  return null;
}

export interface GestureTickResult {
  state: GestureState;
  candidateGesture: GestureAction | null;
  holdProgressPct: number;
  confirmedGesture: GestureAction | null;
}

export interface GestureStateMachine {
  tick(detected: GestureAction | null, nowMs: number): GestureTickResult;
  reset(): void;
}

/**
 * 02_design.md 제스처 상태 기계:
 * - 0.5초 미만 유지는 무시됨(ignored) 후 초기화
 * - 승인(엄지 척)은 2초 유지 시에만 확정
 * - 거절/취소/다음은 0.5초 이상 유지 시 1회 확정 후 손 내릴 때까지 재트리거 방지
 */
export function createGestureStateMachine(): GestureStateMachine {
  let state: GestureState = 'idle';
  let candidateGesture: GestureAction | null = null;
  let candidateStartMs = 0;
  let cooldownGesture: GestureAction | null = null;

  const reset = () => {
    state = 'idle';
    candidateGesture = null;
    candidateStartMs = 0;
    cooldownGesture = null;
  };

  const tick = (detected: GestureAction | null, nowMs: number): GestureTickResult => {
    if (cooldownGesture !== null) {
      if (detected === cooldownGesture) {
        return {
          state: 'confirmed',
          candidateGesture: cooldownGesture,
          holdProgressPct: 100,
          confirmedGesture: null,
        };
      }
      cooldownGesture = null;
      state = 'idle';
    }

    if (detected === null) {
      if (state === 'candidate' && candidateStartMs > 0) {
        const elapsed = nowMs - candidateStartMs;
        candidateGesture = null;
        candidateStartMs = 0;
        if (elapsed < GESTURE_MIN_HOLD_MS) {
          state = 'ignored';
          return {
            state: 'ignored',
            candidateGesture: null,
            holdProgressPct: 0,
            confirmedGesture: null,
          };
        }
      }
      state = 'idle';
      candidateGesture = null;
      candidateStartMs = 0;
      return {
        state: 'idle',
        candidateGesture: null,
        holdProgressPct: 0,
        confirmedGesture: null,
      };
    }

    if (state !== 'candidate' || candidateGesture !== detected) {
      if (state === 'candidate' && candidateStartMs > 0 && nowMs - candidateStartMs < GESTURE_MIN_HOLD_MS) {
        // 이전 후보가 0.5초 미만이면 무시 처리 후 새 후보 시작
        state = 'candidate';
        candidateGesture = detected;
        candidateStartMs = nowMs;
      } else {
        state = 'candidate';
        candidateGesture = detected;
        candidateStartMs = nowMs;
      }
      return {
        state: 'candidate',
        candidateGesture: detected,
        holdProgressPct: 0,
        confirmedGesture: null,
      };
    }

    const elapsed = nowMs - candidateStartMs;
    const requiredMs =
      detected === 'approve' ? GESTURE_APPROVE_HOLD_MS : GESTURE_MIN_HOLD_MS;
    const holdProgressPct = Math.min(100, Math.round((elapsed / requiredMs) * 100));

    if (elapsed >= requiredMs) {
      state = 'confirmed';
      cooldownGesture = detected;
      candidateGesture = null;
      candidateStartMs = 0;
      return {
        state: 'confirmed',
        candidateGesture: detected,
        holdProgressPct: 100,
        confirmedGesture: detected,
      };
    }

    return {
      state: 'candidate',
      candidateGesture: detected,
      holdProgressPct,
      confirmedGesture: null,
    };
  };

  return { tick, reset };
}
