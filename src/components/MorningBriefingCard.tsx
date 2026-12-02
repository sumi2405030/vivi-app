import './MorningBriefingCard.css';
import type { MorningBriefingSummary, WeatherData } from '../types/assistant';

interface MorningBriefingCardProps {
  weather: WeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  summary: MorningBriefingSummary;
  onRetryWeather?: () => void;
}

export function MorningBriefingCard({
  weather,
  weatherLoading,
  weatherError,
  summary,
  onRetryWeather,
}: MorningBriefingCardProps) {
  return (
    <section className="briefing-card" aria-label="아침 브리핑 카드">
      <div className="briefing-card__head">
        <div className="briefing-card__title-group">
          <span className="briefing-card__code">TELEMETRY // BRIEFING</span>
          <h2 className="briefing-card__title">아침 브리핑</h2>
        </div>
        <div className="briefing-card__head-actions">
          {onRetryWeather && (
            <button
              type="button"
              className="briefing-card__refresh"
              onClick={onRetryWeather}
              disabled={weatherLoading}
              aria-label="날씨 다시 불러오기"
            >
              {weatherLoading ? '조회 중...' : '날씨 새로고침'}
            </button>
          )}
          <span className="briefing-card__tag">오늘 요약</span>
        </div>
      </div>

      <div className="briefing-card__grid">
        <div className="briefing-cell" aria-label="오늘 날씨">
          <span className="briefing-cell__label">날씨</span>
          {weatherLoading ? (
            <p className="briefing-cell__value">불러오는 중...</p>
          ) : weatherError ? (
            <p className="briefing-cell__fallback" role="status">
              {weatherError}
            </p>
          ) : weather ? (
            <>
              <p className="briefing-cell__value">
                {weather.city} · {weather.temperature_c}°C
              </p>
              <p className="briefing-cell__sub">
                {weather.condition_text}
                {weather.cached ? ' (캐시)' : ''}
              </p>
            </>
          ) : (
            <p className="briefing-cell__fallback">
              날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
            </p>
          )}
        </div>

        <div className="briefing-cell" aria-label="오늘 일정">
          <span className="briefing-cell__label">오늘 일정</span>
          <p className="briefing-cell__value">
            {summary.todayEventCount > 0 ? `${summary.todayEventCount}건 예정` : '일정 없음'}
          </p>
          <p className="briefing-cell__sub">
            {summary.nextTodayEventTitle ?? '오늘 등록된 일정이 없습니다.'}
          </p>
        </div>

        <div className="briefing-cell" aria-label="할 일 개수">
          <span className="briefing-cell__label">할 일</span>
          <p className="briefing-cell__value">남은 일 {summary.pendingTaskCount}개</p>
          <p className="briefing-cell__sub">전체 {summary.totalTaskCount}개</p>
        </div>
      </div>
    </section>
  );
}
