import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { sendApiError } from '../utils/auth.js';
import { type WeatherService, WeatherUnavailableError } from '../utils/weather.js';

export function createWeatherRouter(weatherService: WeatherService): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const rawCity = req.query.city;
    if (typeof rawCity !== 'string' || rawCity.trim().length === 0) {
      sendApiError(res, 400, 'INVALID_QUERY', '조회할 도시 이름을 입력해 주세요.');
      return;
    }

    try {
      const weather = await weatherService.getCurrentWeather(rawCity);
      res.status(200).json(weather);
    } catch (error) {
      if (error instanceof WeatherUnavailableError) {
        sendApiError(res, 503, 'WEATHER_UNAVAILABLE', error.message);
        return;
      }
      sendApiError(
        res,
        503,
        'WEATHER_UNAVAILABLE',
        '날씨 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    }
  });

  return router;
}
