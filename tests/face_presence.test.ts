import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createFacePresenceStateMachine,
  FACE_AWAY_THRESHOLD_MS,
} from '../src/utils/facePresence.js';

test('얼굴 미감지 60초 미만에서는 가려지지 않고 복귀 시 타이머가 초기화된다', () => {
  assert.equal(FACE_AWAY_THRESHOLD_MS, 60_000);
  const machine = createFacePresenceStateMachine();

  const initial = machine.tick(true, 1_000);
  assert.equal(initial.state, 'present');
  assert.equal(initial.isMasked, false);
  assert.equal(initial.allowVoiceOutput, true);

  const absentStart = machine.tick(false, 2_000);
  assert.equal(absentStart.state, 'absent_under_60');
  assert.equal(absentStart.isMasked, false);
  assert.equal(absentStart.allowVoiceOutput, true);
  assert.equal(absentStart.absentSeconds, 0);

  const at59s = machine.tick(false, 61_999);
  assert.equal(at59s.state, 'absent_under_60');
  assert.equal(at59s.isMasked, false);
  assert.equal(at59s.allowVoiceOutput, true);
  assert.equal(at59s.absentSeconds, 59);

  // 60초 전 얼굴이 다시 보이면 present로 돌아가고 타이머가 리셋됨
  const returnedEarly = machine.tick(true, 61_999 + 1);
  assert.equal(returnedEarly.state, 'present');
  assert.equal(returnedEarly.isMasked, false);
  assert.equal(returnedEarly.justReturned, false);

  // 다시 사라져도 0초부터 새로 카운트함
  const absentAgain = machine.tick(false, 70_000);
  assert.equal(absentAgain.state, 'absent_under_60');
  assert.equal(absentAgain.absentSeconds, 0);
  const after30s = machine.tick(false, 100_000);
  assert.equal(after30s.state, 'absent_under_60');
  assert.equal(after30s.isMasked, false);
  assert.equal(after30s.absentSeconds, 30);
});

test('얼굴 미감지 60초 도달 시 화면 가림 및 음성 응답 중지되고, 복귀 시 자동 해제된다', () => {
  const machine = createFacePresenceStateMachine();

  machine.tick(false, 10_000);
  const under = machine.tick(false, 69_999);
  assert.equal(under.state, 'absent_under_60');
  assert.equal(under.isMasked, false);
  assert.equal(under.allowVoiceOutput, true);

  // 정확히 60,000ms 경과 시 자리 이탈(가림) 전이
  const masked = machine.tick(false, 70_000);
  assert.equal(masked.state, 'away_masked');
  assert.equal(masked.isMasked, true);
  assert.equal(masked.allowVoiceOutput, false);
  assert.equal(masked.justMasked, true);
  assert.equal(masked.absentSeconds, 60);

  // 계속 비어 있으면 가림 유지
  const stillMasked = machine.tick(false, 75_000);
  assert.equal(stillMasked.state, 'away_masked');
  assert.equal(stillMasked.isMasked, true);
  assert.equal(stillMasked.allowVoiceOutput, false);
  assert.equal(stillMasked.justMasked, false);

  // 다시 얼굴이 감지되면 자동 해제 (복귀 -> 있음)
  const returned = machine.tick(true, 76_000);
  assert.equal(returned.state, 'returned');
  assert.equal(returned.isMasked, false);
  assert.equal(returned.allowVoiceOutput, true);
  assert.equal(returned.justReturned, true);

  const settled = machine.tick(true, 77_000);
  assert.equal(settled.state, 'present');
  assert.equal(settled.isMasked, false);
  assert.equal(settled.allowVoiceOutput, true);
  assert.equal(settled.justReturned, false);
});

test('reset 호출 시 가림 및 타이머 상태가 즉시 초기화된다', () => {
  const machine = createFacePresenceStateMachine();
  machine.tick(false, 0);
  const masked = machine.tick(false, 60_000);
  assert.equal(masked.isMasked, true);
  assert.equal(masked.allowVoiceOutput, false);

  machine.reset();
  const afterReset = machine.tick(true, 61_000);
  assert.equal(afterReset.state, 'present');
  assert.equal(afterReset.isMasked, false);
  assert.equal(afterReset.allowVoiceOutput, true);
});
