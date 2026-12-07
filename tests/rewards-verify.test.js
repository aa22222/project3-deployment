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

test('email sign-in rejects phone numbers and wrong/replayed codes, preserving existing points', async t => {
    let code;
    const writes = [];
    const pool = { async query(sql, values) {
        writes.push({ sql, values });
        return { rows: [{ customer_id: 1, email: values[0], points: 12 }] };
    } };
    const rewards = createRewards({ pool, deliver: async (contact, text) => {
        assert.deepEqual(contact, { type: 'email', value: 'member@example.com' });
        assert.doesNotMatch(text, /STOP|texts/);
        code = text.match(/\b\d{6}\b/)[0];
    } });
    const app = express(); app.use(express.json()); app.use(rewards.router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const post = async (path, body) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
    };
    assert.equal((await post('/code', { contact: '(202) 555-0101' })).status, 400);
    assert.equal((await post('/code', { contact: 'invalid@' })).status, 400);
    const { body: { challengeId } } = await post('/code', { contact: ' Member@Example.com ' });
    assert.equal((await post('/verify', { challengeId, code: '123' })).status, 400);
    assert.equal((await post('/verify', { challengeId, code: code === '111111' ? '222222' : '111111' })).status, 400);
    assert.equal(writes.length, 0);
    const result = await post('/verify', { challengeId, code });
    assert.equal(result.status, 200);
    assert.equal(result.body.account.points, 12);
    assert.equal(result.body.account.email, 'm•••@example.com');
    assert.equal('phone' in result.body.account, false);
    assert.equal('smsOptIn' in result.body.account, false);
    assert.match(writes[0].sql, /ON CONFLICT \(email\)/);
    assert.equal((await post('/verify', { challengeId, code })).status, 400);
    assert.equal(writes.length, 1);
});
