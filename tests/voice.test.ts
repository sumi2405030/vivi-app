import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cancelKoreanSpeech,
  getSpeechRecognitionCtor,
  isSpeechSynthesisSupported,
  speakKoreanText,
  type SpeechRecognitionInstance,
  type VoiceHost,
} from '../src/utils/voice.js';

test('Web Speech API 지원 판별 및 ko-KR 음성 합성 호출 확인', () => {
  const emptyHost: VoiceHost = {};
  assert.equal(getSpeechRecognitionCtor(emptyHost), null);
  assert.equal(isSpeechSynthesisSupported(emptyHost), false);
  assert.equal(speakKoreanText('안녕하세요.', emptyHost), false);

  class MockRecognition implements SpeechRecognitionInstance {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult = null;
    onerror = null;
    onend = null;
    start() {}
    stop() {}
    abort() {}
  }

  const spoken: Array<{ text: string; lang: string }> = [];
  let canceledCount = 0;

  class MockUtterance {
    text: string;
    lang = '';
    constructor(text: string) {
      this.text = text;
    }
  }

  const supportedHost: VoiceHost = {
    webkitSpeechRecognition: MockRecognition,
    SpeechSynthesisUtterance: MockUtterance as unknown as new (
      text: string,
    ) => SpeechSynthesisUtterance,
    speechSynthesis: {
      cancel() {
        canceledCount += 1;
      },
      speak(utterance: SpeechSynthesisUtterance) {
        spoken.push({ text: utterance.text, lang: utterance.lang });
      },
    },
  };

  assert.equal(getSpeechRecognitionCtor(supportedHost), MockRecognition);
  assert.equal(isSpeechSynthesisSupported(supportedHost), true);

  const ok = speakKoreanText('할 일 목록을 확인하실 수 있습니다.', supportedHost);
  assert.equal(ok, true);
  assert.equal(canceledCount, 1);
  assert.deepEqual(spoken, [{ text: '할 일 목록을 확인하실 수 있습니다.', lang: 'ko-KR' }]);

  cancelKoreanSpeech(supportedHost);
  assert.equal(canceledCount, 2);
});
