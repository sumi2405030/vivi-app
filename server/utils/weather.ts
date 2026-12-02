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

const KOREAN_CITY_COORDS: Record<string, { name: string; latitude: number; longitude: number }> = {
  seoul: { name: '서울특별시', latitude: 37.566, longitude: 126.9784 },
  busan: { name: '부산광역시', latitude: 35.1796, longitude: 129.0756 },
  incheon: { name: '인천광역시', latitude: 37.4563, longitude: 126.7052 },
  daegu: { name: '대구광역시', latitude: 35.8714, longitude: 128.6014 },
  daejeon: { name: '대전광역시', latitude: 36.3504, longitude: 127.3845 },
  gwangju: { name: '광주광역시', latitude: 35.1595, longitude: 126.8526 },
  ulsan: { name: '울산광역시', latitude: 35.5384, longitude: 129.3114 },
  sejong: { name: '세종특별자치시', latitude: 36.48, longitude: 127.289 },
  jeju: { name: '제주시', latitude: 33.4996, longitude: 126.5312 },
  suwon: { name: '수원시', latitude: 37.2636, longitude: 127.0286 },
};

async function fetchJsonWithTimeout<T>(
  fetchFn: FetchLike,
  url: string,
  timeoutMs: number,
): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, { method: 'GET', signal: controller.signal });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    return { ok: true, data: (await response.json()) as T };
  } finally {
    clearTimeout(timer);
  }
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

      try {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryCity)}&count=1&language=ko`;
        const geoRes = await fetchJsonWithTimeout<GeocodingResponse>(fetchFn, geoUrl, timeoutMs);

        let cityName = queryCity;
        let latitude: number | undefined;
        let longitude: number | undefined;

        if (geoRes.ok) {
          const first = Array.isArray(geoRes.data.results) ? geoRes.data.results[0] : undefined;
          if (
            !first ||
            typeof first.latitude !== 'number' ||
            typeof first.longitude !== 'number'
          ) {
            throw new WeatherUnavailableError(
              '입력하신 도시의 날씨 정보를 찾을 수 없습니다. 도시 이름을 확인해 주세요.',
            );
          }
          cityName = typeof first.name === 'string' && first.name.trim() ? first.name : queryCity;
          latitude = first.latitude;
          longitude = first.longitude;
        } else {
          // 공유 IP 레이트리밋(429) 등 지오코딩 HTTP 오류 시 주요 한국 도시 좌표로 예보 조회를 이어감
          const fallbackCoord = KOREAN_CITY_COORDS[cacheKey];
          if (!fallbackCoord) {
            throw new WeatherUnavailableError();
          }
          cityName = fallbackCoord.name;
          latitude = fallbackCoord.latitude;
          longitude = fallbackCoord.longitude;
        }

        const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code`;
        const forecastRes = await fetchJsonWithTimeout<ForecastResponse>(
          fetchFn,
          forecastUrl,
          timeoutMs,
        );
        if (!forecastRes.ok) {
          throw new WeatherUnavailableError();
        }

        const current = forecastRes.data.current;
        if (
          !current ||
          typeof current.temperature_2m !== 'number' ||
          typeof current.weather_code !== 'number'
        ) {
          throw new WeatherUnavailableError();
        }

        const resultData: Omit<WeatherResult, 'cached'> = {
          city: cityName,
          query_city: queryCity,
          temperature_c: current.temperature_2m,
          weather_code: current.weather_code,
          condition_text: mapWmoWeatherCodeToKorean(current.weather_code),
          observed_at: normalizeObservedAt(current.time, forecastRes.data.timezone),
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
      }
    },
  };
}
