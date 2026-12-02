import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classifyHandGesture,
  createGestureStateMachine,
  type GestureAction,
  type HandLandmarkPoint,
} from '../src/utils/gesture.js';

function makeHandLandmarks(
  config: {
    thumbUp?: boolean;
    indexOpen?: boolean;
    middleOpen?: boolean;
    ringOpen?: boolean;
    pinkyOpen?: boolean;
    thumbSpreadOut?: boolean;
  },
  jitterSeed = 0,
): HandLandmarkPoint[] {
  // Deterministic small noise (-0.008 ~ +0.008) to simulate 20 natural camera frames per gesture
  const j = (idx: number) => Math.sin((jitterSeed + 1) * (idx + 3) * 1.73) * 0.006;

  const wrist: HandLandmarkPoint = { x: 0.5 + j(0), y: 0.8 + j(1) };
  const pts: HandLandmarkPoint[] = new Array(21);
  pts[0] = wrist;

  // Thumb (1..4)
  if (config.thumbUp || config.thumbSpreadOut) {
    pts[1] = { x: 0.43 + j(1), y: 0.72 + j(2) };
    pts[2] = { x: 0.39 + j(2), y: 0.62 + j(3) };
    pts[3] = { x: 0.36 + j(3), y: 0.51 + j(4) };
    pts[4] = { x: 0.33 + j(4), y: 0.39 + j(5) };
  } else {
    // Folded thumb across palm
    pts[1] = { x: 0.44 + j(1), y: 0.73 + j(2) };
    pts[2] = { x: 0.46 + j(2), y: 0.66 + j(3) };
    pts[3] = { x: 0.50 + j(3), y: 0.64 + j(4) };
    pts[4] = { x: 0.53 + j(4), y: 0.65 + j(5) };
  }

  const buildFinger = (baseX: number, startIdx: number, open: boolean) => {
    const mcp: HandLandmarkPoint = { x: baseX + j(startIdx), y: 0.58 + j(startIdx + 1) };
    if (open) {
      pts[startIdx] = mcp;
      pts[startIdx + 1] = { x: baseX + j(startIdx + 1), y: 0.48 + j(startIdx + 2) };
      pts[startIdx + 2] = { x: baseX + j(startIdx + 2), y: 0.39 + j(startIdx + 3) };
      pts[startIdx + 3] = { x: baseX + j(startIdx + 3), y: 0.31 + j(startIdx + 4) };
    } else {
      pts[startIdx] = mcp;
      pts[startIdx + 1] = { x: baseX + j(startIdx + 1), y: 0.53 + j(startIdx + 2) };
      pts[startIdx + 2] = { x: baseX + j(startIdx + 2), y: 0.60 + j(startIdx + 3) };
      pts[startIdx + 3] = { x: baseX + j(startIdx + 3), y: 0.65 + j(startIdx + 4) };
    }
  };

  buildFinger(0.45, 5, Boolean(config.indexOpen));
  buildFinger(0.51, 9, Boolean(config.middleOpen));
  buildFinger(0.57, 13, Boolean(config.ringOpen));
  buildFinger(0.63, 17, Boolean(config.pinkyOpen));

  return pts;
}

test('각 제스처 20회 시도 인식 결과 검증 (엄지 척 · 주먹 · 손바닥 · 검지)', () => {
  const specs: Array<{
    expected: GestureAction;
    config: Parameters<typeof makeHandLandmarks>[0];
  }> = [
    { expected: 'approve', config: { thumbUp: true } },
    { expected: 'reject', config: {} },
    {
      expected: 'cancel',
      config: {
        thumbSpreadOut: true,
        indexOpen: true,
        middleOpen: true,
        ringOpen: true,
        pinkyOpen: true,
      },
    },
    { expected: 'next', config: { indexOpen: true } },
  ];

  const summary: Record<GestureAction, { success: number; misclassified: number; failed: number }> = {
    approve: { success: 0, misclassified: 0, failed: 0 },
    reject: { success: 0, misclassified: 0, failed: 0 },
    cancel: { success: 0, misclassified: 0, failed: 0 },
    next: { success: 0, misclassified: 0, failed: 0 },
  };

  for (const spec of specs) {
    for (let trial = 0; trial < 20; trial += 1) {
      const landmarks = makeHandLandmarks(spec.config, trial);
      const actual = classifyHandGesture([landmarks]);
      if (actual === spec.expected) {
        summary[spec.expected].success += 1;
      } else if (actual === null) {
        summary[spec.expected].failed += 1;
      } else {
        summary[spec.expected].misclassified += 1;
      }
    }
    assert.equal(summary[spec.expected].success, 20, `${spec.expected} 20회 성공`);
    assert.equal(summary[spec.expected].misclassified, 0);
    assert.equal(summary[spec.expected].failed, 0);
  }
});

test('엄지 척 2초 미만 미승인, 0.5초 미만 무시, 한 손만 인식 검증', () => {
  // 1. 두 손 동시 노출 시 무시 (null)
  const hand = makeHandLandmarks({ thumbUp: true }, 1);
  assert.equal(classifyHandGesture([hand, hand]), null);
  assert.equal(classifyHandGesture([]), null);

  // 2. 0.5초 미만 유지는 무시됨
  const sm = createGestureStateMachine();
  assert.equal(sm.tick('reject', 1000).state, 'candidate');
  const droppedFast = sm.tick(null, 1450); // 450ms < 500ms
  assert.equal(droppedFast.state, 'ignored');
  assert.equal(droppedFast.confirmedGesture, null);

  // 3. 엄지 척 1.9초(1900ms) 유지는 승인되지 않음
  sm.reset();
  assert.equal(sm.tick('approve', 2000).confirmedGesture, null);
  const at1500 = sm.tick('approve', 3500);
  assert.equal(at1500.state, 'candidate');
  assert.equal(at1500.confirmedGesture, null);
  const at1999 = sm.tick('approve', 3999);
  assert.equal(at1999.confirmedGesture, null);

  // 도중에 손 내리면 미승인
  const releasedBefore2s = sm.tick(null, 4050);
  assert.equal(releasedBefore2s.confirmedGesture, null);
  assert.equal(releasedBefore2s.state, 'idle');

  // 4. 엄지 척 2.0초(2000ms) 유지 시 승인 확정 및 중복 트리거 방지
  sm.reset();
  sm.tick('approve', 5000);
  const at2000 = sm.tick('approve', 7000);
  assert.equal(at2000.state, 'confirmed');
  assert.equal(at2000.confirmedGesture, 'approve');
  assert.equal(at2000.holdProgressPct, 100);

  // 계속 들고 있어도 재발행 없음
  assert.equal(sm.tick('approve', 7200).confirmedGesture, null);

  // 5. 주먹 · 손바닥 · 검지는 0.5초 이상 유지 시 확정
  sm.reset();
  sm.tick('cancel', 8000);
  assert.equal(sm.tick('cancel', 8400).confirmedGesture, null);
  assert.equal(sm.tick('cancel', 8500).confirmedGesture, 'cancel');
});
