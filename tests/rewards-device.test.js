const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const crypto = require('node:crypto');
const { createRewards } = require('../lib/rewards');

test('remembered devices require verification, survive app restart, expire, and are revoked on sign-out', async t => {
    const customer = { customer_id: 1, email: 'member@example.com', phone: null, points: 12, sms_opt_in: false };
    const devices = new Set();
    let code, expired = false;
    const pool = { async query(sql, values) {
        if (sql.startsWith('INSERT INTO rewards_customer')) return { rows: [customer] };
        if (sql.startsWith('INSERT INTO rewards_device')) { devices.add(values[0]); return { rows: [] }; }
        if (sql.startsWith('DELETE FROM rewards_device')) { devices.delete(values[0]); return { rows: [] }; }
        if (sql.startsWith('SELECT c.*')) {
            assert.match(sql, /expires_at > CURRENT_TIMESTAMP/);
            return { rows: devices.has(values[0]) && !expired ? [customer] : [] };
        }
        if (sql.startsWith('SELECT * FROM rewards_customer')) return { rows: [customer] };
        throw new Error('Unexpected query');
    } };
    const servers = [];
    t.after(() => Promise.all(servers.map(server => new Promise(resolve => server.close(resolve)))));
    async function launch() {
        const rewards = createRewards({ pool, deliver: async (_contact, text) => { code = text.match(/\b\d{6}\b/)[0]; } });
        const app = express(); app.use(express.json()); app.use(rewards.router);
        const server = app.listen(0, '127.0.0.1'); servers.push(server);
        await new Promise(resolve => server.once('listening', resolve));
        return { rewards, async post(path, body = {}, cookie = '') {
            const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
            return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
        } };
    }
    const first = await launch();
    assert.deepEqual((await first.post('/mobile/resume')).body, { remembered: false });
    const challenge = await first.post('/code', { contact: customer.email });
    assert.equal((await first.post('/verify', { challengeId: challenge.body.challengeId, code: 'bad', mode: 'mobile', remember: true })).status, 400);
    assert.equal(devices.size, 0);
    const verified = await first.post('/verify', { challengeId: challenge.body.challengeId, code, mode: 'mobile', remember: true });
    assert.equal(verified.status, 200);
    assert.match(verified.cookie, /HttpOnly/);
    assert.match(verified.cookie, /SameSite=Strict/);
    assert.match(verified.cookie, /Path=\/api\/rewards\/mobile/);
    assert.match(verified.cookie, /Max-Age=2592000/);
    const cookie = verified.cookie.split(';')[0];
    const rawToken = cookie.split('=')[1];
    assert.ok(devices.has(crypto.createHash('sha256').update(rawToken).digest('hex')));
    assert.equal(devices.has(rawToken), false);
    const second = await launch(); // New in-memory session map; the DB device record remains.
    const resumed = await second.post('/mobile/resume', {}, cookie);
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.account.points, 12);
    assert.equal(devices.size, 1);
    assert.equal((await second.post('/mobile/resume', {}, 'rewards_device=' + 'a'.repeat(64))).status, 401);
    expired = true;
    assert.equal((await second.post('/mobile/resume', {}, cookie)).status, 401);
    expired = false;
    assert.equal((await second.post('/mobile/forget', { token: resumed.body.token }, cookie)).status, 200);
    assert.equal(devices.size, 0);
    assert.equal((await second.post('/mobile/resume', {}, cookie)).status, 401);
    await assert.rejects(second.rewards.prepareOrder(resumed.body.token, false, 500, pool), error => error.status === 401);
    const sharedChallenge = await first.post('/code', { contact: customer.email });
    const shared = await first.post('/verify', { challengeId: sharedChallenge.body.challengeId, code, mode: 'shared', remember: true });
    assert.equal(shared.status, 200);
    assert.equal(shared.cookie, null);
    assert.equal(shared.body.remembered, false);
});

test('order activity emails include earned/redeemed/balance points; one provider failure preserves other delivery', async t => {
    const sent = [];
    t.mock.method(console, 'error', () => {});
    const rewards = createRewards({ pool: {}, deliver: async (contact, text) => {
        sent.push({ contact, text });
        if (contact.type === 'phone') throw new Error('Trial SMS restriction');
    } });
    const reward = { customer: { phone: '+12025550101', email: 'member@example.com', sms_opt_in: true }, points: 9, pointsEarned: 4, pointsRedeemed: 50 };
    const result = await rewards.orderResult(reward, 123);
    assert.deepEqual(result.notifications, { sms: 'failed', email: 'queued' });
    const email = sent.find(message => message.contact.type === 'email');
    for (const value of ['order #123', 'Earned 4', 'Redeemed 50', 'Balance: 9']) assert.ok(email.text.includes(value));
    assert.equal(reward.points, 9);
    sent.length = 0;
    reward.customer.sms_opt_in = false;
    assert.deepEqual((await rewards.orderResult(reward, 124)).notifications, { sms: 'off', email: 'queued' });
    assert.equal(sent.length, 1);
});
