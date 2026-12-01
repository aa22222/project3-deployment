const express = require('express');
const crypto = require('node:crypto');

const REWARD_POINTS = 50;
const DISCOUNT_CENTS = 500;
const failure = (status, message) => Object.assign(new Error(message), { status });
const hash = value => crypto.createHash('sha256').update(value).digest();

async function twilioFailure(response) {
    const body = await response.json().catch(() => null);
    const code = Number.isSafeInteger(body?.code) && body.code > 0 ? body.code : 'unknown';
    // Provider messages can contain phone numbers and message bodies. Log codes only.
    console.error('Twilio SMS rejected:', response.status, code);
    const explanations = {
        572006: 'The Twilio trial cannot send custom messages.',
        21606: 'The SMS sender is not configured for this account.',
        21608: 'This phone number must be verified in the Twilio trial console.',
        20003: 'SMS provider authentication failed.',
        21610: 'This phone number has unsubscribed from texts.'
    };
    return failure(503, `${explanations[code] || 'Text messages are unavailable right now.'} Please use email for rewards or order without rewards.`);
}

async function phoneVerification(serviceSid, phone, code) {
    const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token } = process.env;
    if (!sid || !token || !/^VA[\da-f]{32}$/i.test(serviceSid)) throw failure(503, 'Phone verification is not configured. Please use email for rewards.');
    const checking = code !== undefined;
    let response;
    try {
        response = await fetch(`https://verify.twilio.com/v2/Services/${serviceSid}/${checking ? 'VerificationCheck' : 'Verifications'}`, {
            method: 'POST', signal: AbortSignal.timeout(10000),
            headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(checking ? { To: phone, Code: code } : { To: phone, Channel: 'sms' })
        });
    } catch {
        throw failure(503, 'Phone verification is unavailable. Please try again or use email for rewards.');
    }
    if (checking && response.status === 404) return false; // Expired or already-used code.
    if (!response.ok) throw await twilioFailure(response);
    const result = await response.json().catch(() => null);
    if (checking) return result?.status === 'approved';
    if (result?.status !== 'pending') throw failure(503, 'Phone verification could not be started. Please use email for rewards.');
}

function normalizeContact(value) {
    if (typeof value !== 'string' || value.length > 254) throw failure(400, 'Enter a valid phone number or email.');
    const contact = value.trim();
    if (contact.includes('@')) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) throw failure(400, 'Enter a valid email.');
        return { type: 'email', value: contact.toLowerCase() };
    }
    if (!/^\+?[\d\s().-]+$/.test(contact)) throw failure(400, 'Enter a valid phone number.');
    const digits = contact.replace(/\D/g, '');
    if (!contact.startsWith('+') && !(digits.length === 10 || (digits.length === 11 && digits.startsWith('1')))) throw failure(400, 'Enter a 10-digit US phone number or include the country code.');
    const phone = contact.startsWith('+') || digits.length === 11 ? `+${digits}` : `+1${digits}`;
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw failure(400, 'Enter a 10-digit US phone number or include the country code.');
    return { type: 'phone', value: phone };
}

// Server-side delivery only. No provider credentials or recipient details are logged.
async function sendMessage(contact, text) {
    let response;
    if (contact.type === 'phone') {
        const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM_NUMBER: from } = process.env;
        if (!sid || !token || !from) throw failure(503, 'Text messages are unavailable right now. Please order without rewards or use email.');
        response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
            method: 'POST', signal: AbortSignal.timeout(10000),
            headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ To: contact.value, From: from, Body: text })
        });
    } else {
        if (!process.env.RESEND_API_KEY || !process.env.REWARDS_EMAIL_FROM) throw failure(503, 'Email messages are unavailable right now. Please order without rewards or use a phone number.');
        response = await fetch('https://api.resend.com/emails', {
            method: 'POST', signal: AbortSignal.timeout(10000),
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: process.env.REWARDS_EMAIL_FROM, to: [contact.value], subject: 'Boba Shop Rewards', text })
        });
    }
    if (!response.ok) {
        if (contact.type === 'phone') throw await twilioFailure(response);
        throw failure(503, 'The message could not be sent. Please try again later.');
    }
}

function createRewards({ pool, deliver = sendMessage }) {
    const router = express.Router();
    const deviceCookie = 'rewards_device';
    const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/rewards/mobile' };
    function deviceHash(req) {
        const value = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${deviceCookie}=`))?.slice(deviceCookie.length + 1);
        return /^[a-f0-9]{64}$/.test(value || '') ? hash(value).toString('hex') : null;
    }
    const challenges = new Map(), sessions = new Map(), limits = new Map();
    const accountView = customer => ({
        points: Number(customer.points), smsOptIn: customer.sms_opt_in,
        phone: customer.phone ? `•••${customer.phone.slice(-4)}` : null,
        email: customer.email ? `${customer.email[0]}•••@${customer.email.split('@')[1]}` : null,
        rewardPoints: REWARD_POINTS, discount: DISCOUNT_CENTS / 100
    });
    function cleanExpired() {
        for (const map of [challenges, sessions, limits]) for (const [key, item] of map) if (item.expires <= Date.now()) map.delete(key);
    }
    function session(token) {
        const member = typeof token === 'string' ? sessions.get(token) : null;
        if (!member || member.expires <= Date.now()) throw failure(401, 'Rewards sign-in expired. Please verify your phone or email again.');
        return member;
    }
    async function getCustomer(id, client = pool, lock = false) {
        const customer = (await client.query(
            `SELECT * FROM rewards_customer WHERE customer_id = $1${lock ? ' FOR UPDATE' : ''}`, [id]
        )).rows[0];
        if (!customer) throw failure(401, 'Please sign in to rewards again.');
        return customer;
    }
    function attach(customer, device = null) {
        cleanExpired();
        const token = crypto.randomBytes(32).toString('hex');
        sessions.set(token, { customerId: Number(customer.customer_id), device, expires: Date.now() + 30 * 60000 });
        return { token, account: accountView(customer) };
    }
    const route = handler => async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try { await handler(req, res); }
        catch (error) {
            if (!error.status) console.error('Rewards request failed:', error.code || 'unexpected error');
            res.status(error.status || 500).json({ error: error.status ? error.message : 'Rewards are unavailable. Please try again.' });
        }
    };
    router.post('/code', route(async (req, res) => {
        cleanExpired();
        const contact = normalizeContact(req.body?.contact);
        const customerId = req.body?.token ? session(req.body.token).customerId : null;
        const key = `contact:${contact.value}`, ipKey = `ip:${req.ip}`;
        const ipLimit = limits.get(ipKey) || { count: 0, expires: Date.now() + 15 * 60000 };
        const pending = limits.get(key);
        if (pending) throw failure(429, Number.isFinite(pending.expires)
            ? `Please wait ${Math.max(1, Math.ceil((pending.expires - Date.now()) / 1000))} seconds before requesting another code.`
            : 'A code request is already in progress. Please wait.');
        if (ipLimit.count >= 20 || challenges.size >= 1000) throw failure(429, 'Too many code requests. Please try again later.');
        limits.set(key, { expires: Infinity }); // Block duplicate sends while the provider responds.
        limits.set(ipKey, { ...ipLimit, count: ipLimit.count + 1 });
        // Injected delivery remains local for isolated tests. Production SMS can use Verify.
        const verifyServiceSid = contact.type === 'phone' && deliver === sendMessage ? process.env.TWILIO_VERIFY_SERVICE_SID : null;
        let codeHash = null;
        try {
            if (verifyServiceSid) await phoneVerification(verifyServiceSid, contact.value);
            else {
                const code = String(crypto.randomInt(100000, 1000000));
                await deliver(contact, `Boba Shop Rewards: your sign-in code is ${code}. It expires in 5 minutes. Do not share this code. Reply STOP to unsubscribe from texts.`);
                codeHash = hash(code);
            }
        } catch (error) {
            limits.delete(key); // A failed send must not lock the customer out of retrying.
            throw error;
        }
        limits.set(key, { expires: Date.now() + 10000 });
        const challengeId = crypto.randomBytes(24).toString('hex');
        challenges.set(challengeId, { contact, customerId, codeHash, verifyServiceSid, attempts: 0, expires: Date.now() + 5 * 60000, smsOptIn: req.body?.smsOptIn === true && contact.type === 'phone' });
        res.json({ challengeId });
    }));
    router.post('/verify', route(async (req, res) => {
        if (req.body?.remember !== undefined && typeof req.body.remember !== 'boolean') throw failure(400, 'Choose whether to remember this personal device.');
        cleanExpired();
        const challenge = challenges.get(req.body?.challengeId);
        if (!challenge || challenge.attempts >= 5) throw failure(400, 'Code expired or invalid. Request a new code.');
        if (challenge.checking) throw failure(429, 'Please wait for the current verification to finish.');
        challenge.attempts++;
        if (challenge.attempts === 5) challenges.delete(req.body.challengeId);
        if (typeof req.body?.code !== 'string' || !/^\d{6}$/.test(req.body.code)) throw failure(400, 'Enter the 6-digit verification code.');
        challenge.checking = true;
        try {
            const approved = challenge.verifyServiceSid
                ? await phoneVerification(challenge.verifyServiceSid, challenge.contact.value, req.body.code)
                : crypto.timingSafeEqual(challenge.codeHash, hash(req.body.code));
            if (!approved) throw failure(400, 'Code expired or invalid. Request a new code if needed.');
        } finally { challenge.checking = false; }
        challenges.delete(req.body.challengeId);
        limits.delete(`contact:${challenge.contact.value}`);
        const { type, value } = challenge.contact;
        let customer;
        try {
            if (challenge.customerId) {
                const existing = await getCustomer(challenge.customerId);
                if (existing[type] && existing[type] !== value) throw failure(409, 'This account already has that contact type linked.');
                customer = (await pool.query(
                    `UPDATE rewards_customer SET ${type} = $1, sms_opt_in = sms_opt_in OR $2 WHERE customer_id = $3 AND (${type} IS NULL OR ${type} = $1) RETURNING *`,
                    [value, challenge.smsOptIn, challenge.customerId]
                )).rows[0];
                if (!customer) throw failure(409, 'This account already has that contact type linked.');
            } else {
                // type is the validated literal "phone" or "email", never user-provided SQL.
                customer = (await pool.query(
                    `INSERT INTO rewards_customer (${type}, sms_opt_in) VALUES ($1, $2) ON CONFLICT (${type}) DO UPDATE SET sms_opt_in = rewards_customer.sms_opt_in OR EXCLUDED.sms_opt_in RETURNING *`,
                    [value, challenge.smsOptIn]
                )).rows[0];
            }
        } catch (error) {
            if (error.code === '23505') throw failure(409, 'That contact belongs to another rewards account. Sign out to use it.');
            throw error;
        }
        const remembered = req.body.remember === true && req.body.mode === 'mobile';
        let rememberedHash = null;
        if (remembered) {
            const device = crypto.randomBytes(32).toString('hex');
            rememberedHash = hash(device).toString('hex');
            await pool.query('INSERT INTO rewards_device (token_hash, customer_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL \'30 days\')', [rememberedHash, customer.customer_id]);
            res.cookie(deviceCookie, device, { ...cookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 });
        }
        res.json({ ...attach(customer, rememberedHash), remembered });
    }));
    router.post('/mobile/resume', route(async (req, res) => {
        if (!req.is('application/json')) throw failure(415, 'Send a JSON request.');
        const tokenHash = deviceHash(req);
        if (!tokenHash) return res.json({ remembered: false });
        const customer = (await pool.query('SELECT c.* FROM rewards_device d JOIN rewards_customer c USING (customer_id) WHERE d.token_hash = $1 AND d.expires_at > CURRENT_TIMESTAMP', [tokenHash])).rows[0];
        if (!customer) {
            res.clearCookie(deviceCookie, cookieOptions);
            throw failure(401, 'Device sign-in expired. Verify your phone or email again.');
        }
        res.json({ ...attach(customer, tokenHash), remembered: true });
    }));
    router.post('/mobile/forget', route(async (req, res) => {
        if (!req.is('application/json')) throw failure(415, 'Send a JSON request.');
        const tokenHash = deviceHash(req);
        if (tokenHash) await pool.query('DELETE FROM rewards_device WHERE token_hash = $1', [tokenHash]);
        if (tokenHash) for (const [token, member] of sessions) if (member.device === tokenHash) sessions.delete(token);
        sessions.delete(req.body?.token);
        res.clearCookie(deviceCookie, cookieOptions);
        res.json({ ok: true });
    }));
    router.post('/preferences', route(async (req, res) => {
        const customer = await getCustomer(session(req.body?.token).customerId);
        if (typeof req.body?.smsOptIn !== 'boolean' || (!customer.phone && req.body.smsOptIn)) throw failure(400, 'Verify a phone number before enabling reward texts.');
        await pool.query('UPDATE rewards_customer SET sms_opt_in = $1 WHERE customer_id = $2', [req.body.smsOptIn, customer.customer_id]);
        res.json({ smsOptIn: req.body.smsOptIn });
    }));
    router.post('/sign-out', route(async (req, res) => {
        sessions.delete(req.body?.token);
        res.json({ ok: true });
    }));

    async function prepareOrder(token, redeem, subtotalCents, client) {
        if (redeem !== undefined && typeof redeem !== 'boolean') throw failure(400, 'Choose whether to use your reward.');
        if (!token) {
            if (redeem) throw failure(400, 'Sign in to rewards before redeeming points.');
            return { totalCents: subtotalCents, discountCents: 0 };
        }
        const customer = await getCustomer(session(token).customerId, client, true);
        if (redeem && (Number(customer.points) < REWARD_POINTS || subtotalCents < DISCOUNT_CENTS)) throw failure(400, 'You need 50 points and an order of at least $5 to use this reward.');
        const discountCents = redeem ? DISCOUNT_CENTS : 0;
        return { customer, totalCents: subtotalCents - discountCents, discountCents, pointsRedeemed: redeem ? REWARD_POINTS : 0, pointsEarned: Math.floor((subtotalCents - discountCents) / 100) };
    }
    async function completeOrder(reward, orderId, client) {
        if (!reward.customer) return;
        const result = await client.query('UPDATE rewards_customer SET points = points + $1 - $2 WHERE customer_id = $3 RETURNING points', [reward.pointsEarned, reward.pointsRedeemed, reward.customer.customer_id]);
        reward.points = Number(result.rows[0].points);
        await client.query('INSERT INTO rewards_activity (order_id, customer_id, points_earned, points_redeemed, discount_amount) VALUES ($1, $2, $3, $4, $5)', [orderId, reward.customer.customer_id, reward.pointsEarned, reward.pointsRedeemed, (reward.discountCents / 100).toFixed(2)]);
    }
    async function notify(reward, orderId) {
        if (!reward.customer) return { sms: 'off', email: 'off' };
        const available = reward.points >= REWARD_POINTS ? 'You have a $5 reward available on an order of $5 or more!' : `${REWARD_POINTS - reward.points} more points unlocks $5 off.`;
        const text = `Boba Shop Rewards: your account was used for order #${orderId}. Earned ${reward.pointsEarned} points. Redeemed ${reward.pointsRedeemed} points. Balance: ${reward.points}. ${available}`;
        async function send(type, value, enabled) {
            if (!value || !enabled) return 'off';
            try {
                await deliver({ type, value }, text + (type === 'phone' ? ' Reply STOP to unsubscribe, HELP for help.' : ' If this was not you, contact the store.'));
                return 'queued';
            } catch {
                // Notifications run after commit; failures never undo orders or points.
                console.error(`Reward ${type === 'phone' ? 'text' : 'email'} could not be queued.`);
                return 'failed';
            }
        }
        const [sms, email] = await Promise.all([send('phone', reward.customer.phone, reward.customer.sms_opt_in), send('email', reward.customer.email, true)]);
        return { sms, email };
    }
    async function orderResult(reward, orderId) {
        if (!reward.customer) return null;
        const notifications = await notify(reward, orderId);
        return { points: reward.points, pointsEarned: reward.pointsEarned, pointsRedeemed: reward.pointsRedeemed, notification: notifications.sms, notifications };
    }
    return { router, prepareOrder, completeOrder, orderResult };
}

module.exports = { createRewards, normalizeContact, sendMessage };
