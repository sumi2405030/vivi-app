export interface WeatherResult {
  city: string;
  query_city: string;
  temperature_c: number;
  weather_code: number;
  condition_text: string;
  observed_at: string;
  cached: boolean;
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export class WeatherUnavailableError extends Error {
  constructor(message = '날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.') {
    super(message);
    this.name = 'WeatherUnavailableError';
  }
}

const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_WEATHER_TIMEOUT_MS = 5000;

const KOREAN_CITY_ALIASES: Record<string, string> = {
  서울: 'Seoul',
  서울시: 'Seoul',
  서울특별시: 'Seoul',
  부산: 'Busan',
  부산시: 'Busan',
  부산광역시: 'Busan',
  인천: 'Incheon',
  인천시: 'Incheon',
  인천광역시: 'Incheon',
  대구: 'Daegu',
  대전: 'Daejeon',
  광주: 'Gwangju',
  울산: 'Ulsan',
  세종: 'Sejong',
  제주: 'Jeju',
  제주시: 'Jeju',
  수원: 'Suwon',
  성남: 'Seongnam',
  고양: 'Goyang',
  용인: 'Yongin',
  창원: 'Changwon',
  청주: 'Cheongju',
  전주: 'Jeonju',
  춘천: 'Chuncheon',
  강릉: 'Gangneung',
  경주: 'Gyeongju',
};

interface GeocodingResponse {
  results?: Array<{
    name?: string;
    latitude?: number;
    longitude?: number;
  }>;
}

interface ForecastResponse {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    weather_code?: number;
  };
}

interface CacheEntry {
  data: Omit<WeatherResult, 'cached'>;
  expiresAt: number;
}

export function normalizeWeatherCity(rawCity: string): string {
  const trimmed = rawCity.trim();
  return KOREAN_CITY_ALIASES[trimmed] ?? trimmed;
}

export function mapWmoWeatherCodeToKorean(code: number): string {
  if (code === 0) return '맑음';
  if (code === 1) return '대체로 맑음';
  if (code === 2) return '구름 조금';
  if (code === 3) return '흐림';
  if (code === 45 || code === 48) return '안개';
  if (code >= 51 && code <= 57) return '이슬비';
  if (code >= 61 && code <= 67) return '비';
  if (code >= 71 && code <= 77) return '눈';
  if (code >= 80 && code <= 82) return '소나기';
  if (code === 85 || code === 86) return '눈보라';
  if (code >= 95 && code <= 99) return '뇌우';
  return '기상 정보';
}

function normalizeObservedAt(rawTime: unknown, timezone: unknown): string {
  if (typeof rawTime !== 'string' || rawTime.trim().length === 0) {
    return new Date().toISOString();
  }
  const trimmed = rawTime.trim();
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  if (timezone === 'GMT' || timezone === 'UTC') {
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed}:00Z`
      : `${trimmed}Z`;
  }
  return trimmed;
}

async function fetchJsonWithTimeout<T>(
  fetchFn: FetchLike,
  url: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetchFn(url, { method: 'GET', signal });
  if (!response.ok) {
    throw new WeatherUnavailableError();
  }
  return (await response.json()) as T;
}

export interface WeatherService {
  getCurrentWeather(rawCity: string): Promise<WeatherResult>;
}

export function createWeatherService(options?: {
  fetchFn?: FetchLike;
  timeoutMs?: number;
  nowFn?: () => number;
}): WeatherService {
  const fetchFn: FetchLike = options?.fetchFn ?? ((input, init) => fetch(input, init));
  const timeoutMs = options?.timeoutMs ?? DEFAULT_WEATHER_TIMEOUT_MS;
  const nowFn = options?.nowFn ?? (() => Date.now());
  const cache = new Map<string, CacheEntry>();

  return {
    async getCurrentWeather(rawCity: string): Promise<WeatherResult> {
      const queryCity = normalizeWeatherCity(rawCity);
      const cacheKey = queryCity.toLowerCase();
      const now = nowFn();

      const cached = cache.get(cacheKey);
      if (cached && now < cached.expiresAt) {
        return { ...cached.data, cached: true };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryCity)}&count=1&language=ko`;
        const geo = await fetchJsonWithTimeout<GeocodingResponse>(
          fetchFn,
          geoUrl,
          controller.signal,
        );

        const first = Array.isArray(geo.results) ? geo.results[0] : undefined;
        if (
          !first ||
          typeof first.latitude !== 'number' ||
          typeof first.longitude !== 'number'
        ) {
          throw new WeatherUnavailableError(
            '입력하신 도시의 날씨 정보를 찾을 수 없습니다. 도시 이름을 확인해 주세요.',
          );
        }

        const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${first.latitude}&longitude=${first.longitude}&current=temperature_2m,weather_code`;
        const forecast = await fetchJsonWithTimeout<ForecastResponse>(
          fetchFn,
          forecastUrl,
          controller.signal,
        );

        const current = forecast.current;
        if (
          !current ||
          typeof current.temperature_2m !== 'number' ||
          typeof current.weather_code !== 'number'
        ) {
          throw new WeatherUnavailableError();
        }

        const resultData: Omit<WeatherResult, 'cached'> = {
          city: typeof first.name === 'string' && first.name.trim() ? first.name : queryCity,
          query_city: queryCity,
          temperature_c: current.temperature_2m,
          weather_code: current.weather_code,
          condition_text: mapWmoWeatherCodeToKorean(current.weather_code),
          observed_at: normalizeObservedAt(current.time, forecast.timezone),
        };

        cache.set(cacheKey, {
          data: resultData,
          expiresAt: nowFn() + WEATHER_CACHE_TTL_MS,
        });

        return { ...resultData, cached: false };
      } catch (error) {
        if (error instanceof WeatherUnavailableError) {
          throw error;
        }
        throw new WeatherUnavailableError(
          '날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
