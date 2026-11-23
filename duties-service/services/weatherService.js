// 7-day garden forecast from Open-Meteo (owner: Mahmoud)
// Open-Meteo is free and needs no API key. Docs: https://open-meteo.com/en/docs
// Rules:
//   - 5 second timeout, so a slow weather service cannot freeze our API
//   - the answer is kept for 30 minutes, so we do not call Open-Meteo on every page load
//   - if Open-Meteo fails, this throws; the controller decides what to do (502 or "no rain info")

const TIMEOUT_MS = 5000;
const CACHE_MS = 30 * 60 * 1000;

// A day counts as rainy when rain is likely (50%+) or at least 1 mm is expected
const RAIN_CHANCE_LIMIT = 50;
const RAIN_MM_LIMIT = 1;

let cache = { savedAt: 0, days: null };

// Open-Meteo sends a WMO weather code. We only need a short description.
function describe(code) {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

function forecastUrl() {
  const latitude = Number(process.env.GARDEN_LATITUDE) || 30.0444;    // Cairo
  const longitude = Number(process.env.GARDEN_LONGITUDE) || 31.2357;
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum',
    timezone: 'Africa/Cairo',
    forecast_days: '7'
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

// Turn Open-Meteo's column lists into one object per day
function toDays(daily) {
  return daily.time.map((date, i) => {
    const rainChance = daily.precipitation_probability_max[i] ?? 0;
    const rainMm = daily.precipitation_sum[i] ?? 0;
    return {
      date,                                            // "2026-11-23"
      description: describe(daily.weather_code[i]),
      tempMin: Math.round(daily.temperature_2m_min[i]),
      tempMax: Math.round(daily.temperature_2m_max[i]),
      rainChance,
      rainMm,
      rainExpected: rainChance >= RAIN_CHANCE_LIMIT || rainMm >= RAIN_MM_LIMIT
    };
  });
}

async function getForecast() {
  if (cache.days && Date.now() - cache.savedAt < CACHE_MS) {
    return cache.days;
  }

  const response = await fetch(forecastUrl(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Open-Meteo answered ${response.status}`);
  }
  const body = await response.json();
  if (!body.daily || !Array.isArray(body.daily.time)) {
    throw new Error('Open-Meteo sent an unexpected answer');
  }

  cache = { savedAt: Date.now(), days: toDays(body.daily) };
  return cache.days;
}

// Used by the tests and by the README example
function clearCache() {
  cache = { savedAt: 0, days: null };
}

module.exports = { getForecast, clearCache, describe };
