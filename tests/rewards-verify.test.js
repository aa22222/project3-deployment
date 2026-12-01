const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createRewards } = require('../lib/rewards');

test('failed sends allow an immediate retry; successful sends have a ten-second cooldown', async t => {
    let now = Date.now(), attempts = 0;
    t.mock.method(Date, 'now', () => now);
    const app = express(); app.use(express.json());
    app.use(createRewards({ pool: {}, deliver: async () => {
        if (++attempts === 1) throw Object.assign(new Error('Provider unavailable'), { status: 503 });
    } }).router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const requestCode = async () => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/code`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact: 'test@example.com' })
        });
        return { status: response.status, body: await response.json() };
    };
    assert.equal((await requestCode()).status, 503);
    assert.equal((await requestCode()).status, 200); // No clock advance after failure.
    assert.equal(attempts, 2);
    let blocked = await requestCode();
    assert.equal(blocked.status, 429);
    assert.match(blocked.body.error, /10 seconds/);
    now += 9000;
    blocked = await requestCode();
    assert.equal(blocked.status, 429);
    assert.match(blocked.body.error, /1 seconds/);
    assert.equal(attempts, 2);
    now += 1000;
    assert.equal((await requestCode()).status, 200);
    assert.equal(attempts, 3);
});

test('phone sign-in uses Verify approval, rejects invalid/replayed codes, and keeps email on Resend', { timeout: 10000 }, async t => {
    const keys = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VERIFY_SERVICE_SID', 'TWILIO_FROM_NUMBER', 'RESEND_API_KEY', 'REWARDS_EMAIL_FROM'];
    const saved = keys.map(key => process.env[key]);
    t.after(() => keys.forEach((key, i) => saved[i] === undefined ? delete process.env[key] : process.env[key] = saved[i]));
    const service = 'VA' + 'a'.repeat(32);
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 'secret-token', TWILIO_VERIFY_SERVICE_SID: service, RESEND_API_KEY: 'email-key', REWARDS_EMAIL_FROM: 'Rewards <rewards@example.com>' });
    delete process.env.TWILIO_FROM_NUMBER; // Verify manages its own sender.
    const requests = [], writes = [];
    let startFails = false, checkStatus = 'pending', expired = false, holdCheck, checkStarted;
    const originalFetch = globalThis.fetch;
    t.mock.method(console, 'error', () => {});
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith('http://127.0.0.1:')) return originalFetch(url, options);
        requests.push({ url, options });
        if (url === 'https://api.resend.com/emails') return Response.json({ id: 'email-test' }, { status: 201 });
        assert.match(url, new RegExp(`^https://verify.twilio.com/v2/Services/${service}/`));
        assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('AC_test:secret-token').toString('base64'));
        assert.equal(options.body.get('To'), '+12025550101');
        assert.equal(options.body.has('From'), false);
        if (url.endsWith('/Verifications')) {
            assert.equal(options.body.get('Channel'), 'sms');
            assert.equal(options.body.has('Body'), false);
            return startFails ? Response.json({ code: 21608, message: 'private contact data' }, { status: 400 }) : Response.json({ status: 'pending' }, { status: 201 });
        }
        assert.match(options.body.get('Code'), /^\d{6}$/);
        if (holdCheck) { checkStarted(); await holdCheck; }
        return expired ? Response.json({ code: 20404 }, { status: 404 }) : Response.json({ status: checkStatus });
    });
    const pool = { async query(sql, values) {
        writes.push({ sql, values });
        return { rows: [{ customer_id: 1, phone: values[0], email: null, sms_opt_in: false, points: 12 }] };
    } };
    const app = express(); app.use(express.json()); app.use(createRewards({ pool }).router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const post = async (path, body) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
    };
    let result = await post('/code', { contact: '(202) 555-0101' });
    assert.equal(result.status, 200);
    assert.deepEqual(Object.keys(result.body), ['challengeId']);
    const challengeId = result.body.challengeId;
    assert.equal((await post('/code', { contact: '+12025550101' })).status, 429);
    assert.equal(requests.length, 1);
    assert.equal((await post('/verify', { challengeId, code: '123' })).status, 400);
    assert.equal(requests.length, 1);
    assert.equal((await post('/verify', { challengeId, code: '111111' })).status, 400);
    assert.equal(writes.length, 0);
    expired = true;
    assert.equal((await post('/verify', { challengeId, code: '111111' })).status, 400);
    expired = false;
    checkStatus = 'approved';
    let release;
    holdCheck = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { checkStarted = resolve; });
    const checking = post('/verify', { challengeId, code: '123456' });
    await started;
    assert.equal((await post('/verify', { challengeId, code: '123456' })).status, 429);
    release();
    result = await checking;
    assert.equal(result.status, 200);
    assert.equal(result.body.account.points, 12);
    assert.match(result.body.account.phone, /0101$/);
    assert.equal(writes.length, 1);
    assert.equal((await post('/verify', { challengeId, code: '123456' })).status, 400);
    startFails = true;
    result = await post('/code', { contact: '+12025550101' });
    assert.equal(result.status, 503);
    assert.match(result.body.error, /verified.*Twilio/i);
    assert.doesNotMatch(JSON.stringify(result.body), /challengeId|private|secret-token/);
    result = await post('/code', { contact: 'member@example.com' });
    assert.equal(result.status, 200);
    assert.equal(requests.at(-1).url, 'https://api.resend.com/emails');
});
