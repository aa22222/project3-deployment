const express = require('express');

const LOCATION = { location: 'College Station, TX', latitude: 30.628, longitude: -96.334, timezone: 'America/Chicago' };
const NWS_ORIGIN = 'https://api.weather.gov';
const NWS_HEADERS = {
    Accept: 'application/geo+json',
    'User-Agent': 'Boba41ifePOS/1.0 (https://project3-deployment-xt3n.onrender.com/)'
};
const PROVIDER_TIMEOUT = 6000;
const UNKNOWN_CONDITIONS = 'Conditions unavailable';
const conditions = new Map([
    [[0], 'Clear sky'], [[1], 'Mostly clear'], [[2], 'Partly cloudy'], [[3], 'Overcast'],
    [[45, 48], 'Fog'], [[51, 53, 55], 'Drizzle'], [[56, 57], 'Freezing drizzle'],
    [[61, 63, 65], 'Rain'], [[66, 67], 'Freezing rain'], [[71, 73, 75, 77], 'Snow'],
    [[80, 81, 82], 'Rain showers'], [[85, 86], 'Snow showers'], [[95], 'Thunderstorm'],
    [[96, 99], 'Thunderstorm with hail']
].flatMap(([codes, label]) => codes.map(code => [code, label])));

async function fetchWeatherJson(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`Weather provider returned HTTP ${response.status}`);
    return response.json();
}

function prepareWeather(source, current, forecast) {
    if (!Number.isFinite(current.time) || !Number.isFinite(current.temperature)) throw new Error('Incomplete current conditions');
    const now = Date.now() / 1000;
    if (forecast.some(hour => !Number.isFinite(hour.time) || !Number.isFinite(hour.temperature)) ||
        forecast.filter(hour => hour.time > now).length < 3) throw new Error('Incomplete forecast');
    return { source, current, forecast: forecast.sort((a, b) => a.time - b.time) };
}

async function fetchOpenMeteo() {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({ latitude: LOCATION.latitude, longitude: LOCATION.longitude,
        timezone: LOCATION.timezone, current: 'temperature_2m,weather_code', hourly: 'temperature_2m,weather_code',
        temperature_unit: 'fahrenheit', timeformat: 'unixtime', forecast_days: '2' });
    const data = await fetchWeatherJson(url, { signal: AbortSignal.timeout(PROVIDER_TIMEOUT) });
    const { current, hourly } = data;
    if (data.current_units?.temperature_2m !== '°F' || data.hourly_units?.temperature_2m !== '°F' ||
        !Number.isInteger(current?.weather_code) ||
        !Array.isArray(hourly?.time) || !Array.isArray(hourly.temperature_2m) || !Array.isArray(hourly.weather_code) ||
        hourly.time.length !== hourly.temperature_2m.length || hourly.time.length !== hourly.weather_code.length) throw new Error('Incomplete weather');
    const reading = (time, temperature, code) => ({ time, temperature, condition: conditions.get(code) || UNKNOWN_CONDITIONS });
    const forecast = hourly.time.map((time, i) => reading(time, hourly.temperature_2m[i], hourly.weather_code[i]));
    return prepareWeather('open-meteo', reading(current.time, current.temperature_2m, current.weather_code), forecast);
}

async function fetchNwsHourly(options) {
    const point = await fetchWeatherJson(`${NWS_ORIGIN}/points/${LOCATION.latitude},${LOCATION.longitude}`, options);
    const { gridId, gridX, gridY } = point.properties ?? {};
    if (!/^[A-Z]{3}$/.test(gridId) || !Number.isInteger(gridX) || !Number.isInteger(gridY)) {
        throw new Error('Missing National Weather Service forecast grid');
    }
    return fetchWeatherJson(`${NWS_ORIGIN}/gridpoints/${gridId}/${gridX},${gridY}/forecast/hourly`, options);
}

async function fetchNationalWeatherService() {
    const options = { headers: NWS_HEADERS, signal: AbortSignal.timeout(PROVIDER_TIMEOUT) };
    // KCLL is the observation station at Easterwood Field in College Station.
    const [observation, hourly] = await Promise.all([
        fetchWeatherJson(`${NWS_ORIGIN}/stations/KCLL/observations/latest`, options),
        fetchNwsHourly(options)
    ]);
    const periods = hourly.properties?.periods;
    if (!Array.isArray(periods)) throw new Error('Missing National Weather Service forecast periods');

    const conditionsText = text => typeof text === 'string' && text.trim() ? text.trim() : UNKNOWN_CONDITIONS;
    const observed = observation.properties;
    const celsius = observed?.temperature;
    const current = {
        time: Date.parse(observed?.timestamp) / 1000,
        temperature: celsius?.unitCode === 'wmoUnit:degC' && Number.isFinite(celsius.value) ? celsius.value * 9 / 5 + 32 : NaN,
        condition: conditionsText(observed?.textDescription)
    };
    const forecast = periods.map(period => ({
        time: Date.parse(period.startTime) / 1000,
        temperature: period.temperatureUnit === 'F' ? period.temperature : NaN,
        condition: conditionsText(period.shortForecast)
    }));
    return prepareWeather('national-weather-service', current, forecast);
}

function createWeatherRouter() {
    const router = express.Router();
    let cached, expires = 0, retryAfter = 0, pending;
    async function refresh() {
        try {
            cached = await fetchOpenMeteo();
        } catch (error) {
            console.warn('Open-Meteo weather failed. Trying the National Weather Service.', error.message);
            cached = await fetchNationalWeatherService();
        }
        expires = Date.now() + 15 * 60000;
    }
    router.get('/', async (_req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            if (!cached || expires <= Date.now()) {
                if (retryAfter > Date.now()) throw new Error('Weather retry cooldown');
                if (!pending) pending = refresh().catch(error => {
                    console.warn('Weather refresh failed.', error.message);
                    retryAfter = Date.now() + 30000;
                    throw error;
                }).finally(() => { pending = null; });
                await pending;
            }
            res.json({ location: LOCATION.location, timezone: LOCATION.timezone, source: cached.source, current: cached.current,
                forecast: cached.forecast.filter(hour => hour.time > Date.now() / 1000).slice(0, 3) });
        } catch {
            res.status(503).json({ error: 'Weather is unavailable. You can still place an order. Please try again shortly.' });
        }
    });
    return router;
}

module.exports = { createWeatherRouter };
