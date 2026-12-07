const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createWeatherRouter } = require('../lib/weather');

test('weather selects future hours, falls back to the National Weather Service, and caches requests', async t => {
    let now = Date.parse('2026-11-17T05:30:00Z'); // 11:30 PM in College Station.
    t.mock.method(Date, 'now', () => now);
    t.mock.method(console, 'warn', () => {});
    const app = express(); app.use('/weather', createWeatherRouter());
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const endpoint = `http://127.0.0.1:${server.address().port}/weather`;
    const realFetch = globalThis.fetch;
    let calls = 0, backupCalls = 0, mode = 'ok', backupAvailable = true;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        const target = new URL(url);
        if (target.origin === 'https://api.weather.gov') {
            backupCalls++;
            assert.ok(options.signal);
            assert.match(options.headers['User-Agent'], /Boba41ifePOS/);
            if (!backupAvailable) return Response.json({}, { status: 503 });
            if (target.pathname === '/points/30.628,-96.334') {
                return Response.json({ properties: { gridId: 'HGX', gridX: 27, gridY: 133 } });
            }
            if (target.pathname === '/stations/KCLL/observations/latest') {
                return Response.json({ properties: {
                    timestamp: new Date(now - 900000).toISOString(),
                    temperature: { value: 20, unitCode: 'wmoUnit:degC' }, textDescription: 'Clear'
                } });
            }
            assert.equal(target.pathname, '/gridpoints/HGX/27,133/forecast/hourly');
            const thisHour = Math.floor(now / 3600000) * 3600000;
            return Response.json({ properties: { periods: [0, 3, 1, 2].map(offset => ({
                startTime: new Date(thisHour + offset * 3600000).toISOString(),
                temperature: 70 - offset, temperatureUnit: 'F', shortForecast: 'Mostly clear'
            })) } });
        }
        if (target.origin !== 'https://api.open-meteo.com') return realFetch(url, options);
        calls++;
        const params = target.searchParams;
        assert.equal(params.get('timezone'), 'America/Chicago');
        assert.equal(params.get('temperature_unit'), 'fahrenheit');
        assert.equal(params.get('timeformat'), 'unixtime');
        assert.equal(params.get('apikey'), null);
        assert.ok(options.signal);
        if (mode === 'timeout') throw new DOMException('Timed out', 'TimeoutError');
        if (mode === 'http') return Response.json({}, { status: 429 });
        if (mode === 'malformed') return Response.json({ current: { temperature_2m: null } });
        return Response.json({
            current_units: { temperature_2m: '°F' }, hourly_units: { temperature_2m: '°F' },
            current: { time: now / 1000, temperature_2m: 68, weather_code: 999 },
            hourly: { time: [-7200, -1800, 1800, 5400, 9000, 12600].map(offset => now / 1000 + offset), temperature_2m: [68, 67, 66, 65, 64, 63], weather_code: [0, 1, 2, 3, 61, 80] }
        });
    });
    const results = await Promise.all([realFetch(endpoint), realFetch(endpoint)]);
    assert.ok(results.every(result => result.status === 200));
    assert.equal(calls, 1);
    assert.equal(backupCalls, 0);
    const weather = await results[0].json();
    assert.equal(weather.location, 'College Station, TX');
    assert.equal(weather.timezone, 'America/Chicago');
    assert.equal(weather.source, 'open-meteo');
    assert.equal(weather.current.condition, 'Conditions unavailable');
    assert.equal(weather.forecast.length, 3);
    assert.equal(weather.forecast[0].temperature, 66);
    const hour = new Intl.DateTimeFormat('en-US', { timeZone: weather.timezone, hour: 'numeric' }).format(new Date(weather.forecast[0].time * 1000));
    assert.match(hour, /12.*AM/);
    await realFetch(endpoint);
    assert.equal(calls, 1);
    for (mode of ['http', 'timeout', 'malformed']) {
        now += 16 * 60000;
        const before = backupCalls;
        const [first, second] = await Promise.all([realFetch(endpoint), realFetch(endpoint)]);
        assert.equal(first.status, 200);
        const backup = await first.json();
        assert.deepEqual(await second.json(), backup);
        assert.equal(backup.source, 'national-weather-service');
        assert.deepEqual(backup.current, { time: (now - 900000) / 1000, temperature: 68, condition: 'Clear' });
        assert.deepEqual(backup.forecast.map(hour => hour.temperature), [69, 68, 67]);
        await realFetch(endpoint);
        assert.equal(backupCalls, before + 3, 'simultaneous and cached requests share one backup refresh');
    }

    mode = 'http'; backupAvailable = false; now += 16 * 60000;
    const failed = await realFetch(endpoint);
    assert.equal(failed.status, 503);
    assert.match((await failed.json()).error, /Weather is unavailable/);
    const failedCounts = [calls, backupCalls];
    await realFetch(endpoint);
    assert.deepEqual([calls, backupCalls], failedCounts, 'failure cooldown prevents provider flooding');

    mode = 'ok'; now += 60000;
    const recovered = await realFetch(endpoint);
    assert.equal(recovered.status, 200);
    assert.equal((await recovered.json()).source, 'open-meteo');
});

test('weather panel appears on kiosk/mobile, not the cashier screen', async t => {
    const { app, pool } = require('../index');
    const { staffCookie } = require('./staff-cookie');
    t.mock.method(pool, 'query', async () => ({ rows: [{
        menu_item_id: 1, item_name: 'Milk Tea', current_price: '4.50',
        section_id: 1, section_name: 'Milk Teas', display_order: 1
    }] }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(async () => { await new Promise(resolve => server.close(resolve)); await pool.end(); });
    for (const route of ['/kiosk', '/mobile', '/cashier']) {
        const headers = route === '/cashier' ? { Cookie: staffCookie() } : undefined;
        const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, { headers });
        assert.equal(response.status, 200);
        const html = await response.text();
        assert.equal(html.includes('id="weather-data"'), route !== '/cashier');
        assert.equal(html.includes('id="weather-source"'), route !== '/cashier');
        assert.equal(html.includes('src="/weather.js"'), route !== '/cashier');
    }
});
