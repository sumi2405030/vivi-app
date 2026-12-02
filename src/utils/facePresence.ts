export type FacePresenceState = 'present' | 'absent_under_60' | 'away_masked' | 'returned';

export const FACE_AWAY_THRESHOLD_MS = 60_000;

export interface FacePresenceTickResult {
  state: FacePresenceState;
  isMasked: boolean;
  allowVoiceOutput: boolean;
  absentSeconds: number;
  justMasked: boolean;
  justReturned: boolean;
}

export interface FacePresenceStateMachine {
  tick(facePresent: boolean, nowMs: number): FacePresenceTickResult;
  reset(): void;
}

/**
 * 02_design.md 얼굴 존재 상태 기계:
 * - 있음 -> 없음 60초 미만 -> 자리 이탈(가림) -> 복귀 -> 있음
 * - 자리 이탈(가림) 상태에서는 음성 응답이 중지·차단됩니다.
 * - 얼굴 존재 여부(boolean)만 입력받으며 좌표나 이미지는 취급하지 않습니다.
 */
export function createFacePresenceStateMachine(
  thresholdMs = FACE_AWAY_THRESHOLD_MS,
): FacePresenceStateMachine {
  let state: FacePresenceState = 'present';
  let absentStartMs: number | null = null;

  const reset = () => {
    state = 'present';
    absentStartMs = null;
  };

  const tick = (facePresent: boolean, nowMs: number): FacePresenceTickResult => {
    if (state === 'returned') {
      state = 'present';
    }

    if (facePresent) {
      const wasMasked = state === 'away_masked';
      absentStartMs = null;
      if (wasMasked) {
        state = 'returned';
        return {
          state: 'returned',
          isMasked: false,
          allowVoiceOutput: true,
          absentSeconds: 0,
          justMasked: false,
          justReturned: true,
        };
      }
      state = 'present';
      return {
        state: 'present',
        isMasked: false,
        allowVoiceOutput: true,
        absentSeconds: 0,
        justMasked: false,
        justReturned: false,
      };
    }

    // 얼굴 미감지
    if (state === 'away_masked') {
      return {
        state: 'away_masked',
        isMasked: true,
        allowVoiceOutput: false,
        absentSeconds: Math.floor(thresholdMs / 1000),
        justMasked: false,
        justReturned: false,
      };
    }

    if (absentStartMs === null) {
      absentStartMs = nowMs;
      state = 'absent_under_60';
      return {
        state: 'absent_under_60',
        isMasked: false,
        allowVoiceOutput: true,
        absentSeconds: 0,
        justMasked: false,
        justReturned: false,
      };
    }

    const elapsedMs = Math.max(0, nowMs - absentStartMs);
    if (elapsedMs >= thresholdMs) {
      state = 'away_masked';
      return {
        state: 'away_masked',
        isMasked: true,
        allowVoiceOutput: false,
        absentSeconds: Math.floor(elapsedMs / 1000),
        justMasked: true,
        justReturned: false,
      };
    }

    state = 'absent_under_60';
    return {
      state: 'absent_under_60',
      isMasked: false,
      allowVoiceOutput: true,
      absentSeconds: Math.floor(elapsedMs / 1000),
      justMasked: false,
      justReturned: false,
    };
  };

  return { tick, reset };
}
