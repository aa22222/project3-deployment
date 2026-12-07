const express = require('express');
const crypto = require('node:crypto');

const REWARD_POINTS = 50;
const DISCOUNT_CENTS = 500;
const failure = (status, message) => Object.assign(new Error(message), { status });
const hash = value => crypto.createHash('sha256').update(value).digest();

async function resendFailure(response) {
    const body = await response.json().catch(() => null);
    const name = body?.name, message = typeof body?.message === 'string' ? body.message : '';
    let reason = 'unavailable', explanation = 'Email messages are unavailable right now.';
    if ([400, 422].includes(response.status) && /invalid\s+`?from`?\s+field/i.test(message)) {
        reason = 'invalid_sender'; explanation = "The store's email sender address is misconfigured.";
    } else if (response.status === 403 && /only send testing emails/i.test(message)) {
        reason = 'testing_sender';
        explanation = "Email sign-in is limited to the store's test email address.";
    } else if (response.status === 403 && /domain.*not verified/i.test(message)) {
        reason = 'unverified_sender'; explanation = 'The email sender is not verified.';
    } else if (response.status === 401 || /api key.*(?:invalid|not active)/i.test(message)) {
        reason = 'authentication'; explanation = 'Email service authentication failed.';
    } else if (response.status === 429) {
        reason = 'limit'; explanation = 'Email sending limit reached. Please try again later.';
    } else if (response.status === 403 && ['restricted_api_key', 'suspended_api_key', 'invalid_permission'].includes(name)) {
        reason = 'permissions'; explanation = 'Email delivery is not enabled for this service.';
    }
    // Raw provider messages can include recipient addresses, account email, and other private data.
    console.error('Resend email rejected:', response.status, reason);
    return failure(503, `${explanation} Ask staff for help or order without rewards.`);
}

async function brevoFailure(response) {
    const body = await response.json().catch(() => null);
    const code = body?.code;
    const message = typeof body?.message === 'string' ? body.message : '';
    let reason = 'unavailable', explanation = 'Email messages are unavailable right now.';
    if ([401, 403].includes(response.status) && /unrecogni[sz]ed IP|unauthori[sz]ed IP|IP address.*(?:blocked|not authori[sz]ed)/i.test(message)) {
        reason = 'ip_blocked'; explanation = 'Brevo is blocking this server. Authorize its IP address in Brevo Security settings.';
    } else if (response.status === 401) {
        reason = 'authentication'; explanation = 'Email service authentication failed.';
    } else if (response.status === 429 || code === 'not_enough_credits') {
        reason = 'limit'; explanation = 'Email sending limit reached. Please try again later.';
    } else if (response.status === 403) {
        reason = 'permissions'; explanation = 'Email delivery is not enabled for this service. Check Brevo account activation and API permissions.';
    } else if (response.status === 400) {
        reason = 'configuration'; explanation = 'Email delivery configuration was rejected. Check that the sender is verified in Brevo.';
    }
    console.error('Brevo email rejected:', response.status, reason);
    return failure(503, `${explanation} Ask staff for help or order without rewards.`);
}

function normalizeContact(value) {
    if (typeof value !== 'string' || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) throw failure(400, 'Enter a valid email.');
    return { type: 'email', value: value.trim().toLowerCase() };
}

// Server-side email delivery only. No credentials or recipient details are logged.
async function sendMessage(contact, text) {
    if (contact.type !== 'email') throw failure(400, 'Rewards use email only.');
    const brevoKey = process.env.BREVO_API_KEY?.trim();
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (!(brevoKey || resendKey) || !process.env.REWARDS_EMAIL_FROM) throw failure(503, 'Email messages are unavailable right now. Please order without rewards.');
    // Environment dashboards preserve quotes, unlike dotenv. Handle either format.
    let from = process.env.REWARDS_EMAIL_FROM.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    const namedAddress = from.match(/^([^<>]+?)\s+([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/);
    if (namedAddress) from = `${namedAddress[1]} <${namedAddress[2]}>`;
    if (/[\r\n]/.test(from) || !/^(?:[^<>]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/.test(from)) {
        throw failure(503, "The store's email sender address is misconfigured. Ask staff for help or order without rewards.");
    }
    let response;
    try {
        const namedSender = from.match(/^(.+) <([^<>]+)>$/);
        response = await fetch(brevoKey ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails', {
            method: 'POST', signal: AbortSignal.timeout(10000),
            headers: { ...(brevoKey ? { 'api-key': brevoKey } : { Authorization: `Bearer ${resendKey}` }), 'Content-Type': 'application/json' },
            body: JSON.stringify(brevoKey ? {
                sender: namedSender ? { name: namedSender[1], email: namedSender[2] } : { email: from },
                to: [{ email: contact.value }], subject: 'Boba Shop Rewards', textContent: text
            } : { from, to: [contact.value], subject: 'Boba Shop Rewards', text })
        });
    } catch {
        throw failure(503, 'Email service could not be reached. Please try again later.');
    }
    if (!response.ok) throw await (brevoKey ? brevoFailure(response) : resendFailure(response));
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
        points: Number(customer.points),
        email: customer.email ? `${customer.email[0]}•••@${customer.email.split('@')[1]}` : null,
        rewardPoints: REWARD_POINTS, discount: DISCOUNT_CENTS / 100
    });
    function cleanExpired() {
        for (const map of [challenges, sessions, limits]) for (const [key, item] of map) if (item.expires <= Date.now()) map.delete(key);
    }
    function session(token) {
        const member = typeof token === 'string' ? sessions.get(token) : null;
        if (!member || member.expires <= Date.now()) throw failure(401, 'Rewards sign-in expired. Please verify your email again.');
        return member;
    }
    async function getCustomer(id, client = pool, lock = false) {
        const customer = (await client.query(
            `SELECT * FROM rewards_customer WHERE customer_id = $1${lock ? ' FOR UPDATE' : ''}`, [id]
        )).rows[0];
        if (!customer?.email) throw failure(401, 'Please sign in to rewards with your email.');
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
        const key = `contact:${contact.value}`, ipKey = `ip:${req.ip}`;
        const ipLimit = limits.get(ipKey) || { count: 0, expires: Date.now() + 15 * 60000 };
        const pending = limits.get(key);
        if (pending) throw failure(429, Number.isFinite(pending.expires)
            ? `Please wait ${Math.max(1, Math.ceil((pending.expires - Date.now()) / 1000))} seconds before requesting another code.`
            : 'A code request is already in progress. Please wait.');
        if (ipLimit.count >= 20 || challenges.size >= 1000) throw failure(429, 'Too many code requests. Please try again later.');
        limits.set(key, { expires: Infinity }); // Block duplicate sends while the provider responds.
        limits.set(ipKey, { ...ipLimit, count: ipLimit.count + 1 });
        const code = String(crypto.randomInt(100000, 1000000));
        try {
            await deliver(contact, `Boba Shop Rewards: your sign-in code is ${code}. It expires in 5 minutes. Do not share this code.`);
        } catch (error) {
            limits.delete(key); // A failed send must not lock the customer out of retrying.
            throw error;
        }
        limits.set(key, { expires: Date.now() + 10000 });
        const challengeId = crypto.randomBytes(24).toString('hex');
        challenges.set(challengeId, { contact, codeHash: hash(code), attempts: 0, expires: Date.now() + 5 * 60000 });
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
            const approved = crypto.timingSafeEqual(challenge.codeHash, hash(req.body.code));
            if (!approved) throw failure(400, 'Code expired or invalid. Request a new code if needed.');
        } finally { challenge.checking = false; }
        challenges.delete(req.body.challengeId);
        limits.delete(`contact:${challenge.contact.value}`);
        const customer = (await pool.query(
            'INSERT INTO rewards_customer (email) VALUES ($1) ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING *',
            [challenge.contact.value]
        )).rows[0];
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
        if (!customer?.email) {
            res.clearCookie(deviceCookie, cookieOptions);
            throw failure(401, 'Device sign-in expired. Verify your email again.');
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
        if (!reward.customer?.email) return { email: 'off' };
        const available = reward.points >= REWARD_POINTS ? 'You have a $5 reward available on an order of $5 or more!' : `${REWARD_POINTS - reward.points} more points unlocks $5 off.`;
        const text = `Boba Shop Rewards: your account was used for order #${orderId}. Earned ${reward.pointsEarned} points. Redeemed ${reward.pointsRedeemed} points. Balance: ${reward.points}. ${available} If this was not you, contact the store.`;
        try {
            await deliver({ type: 'email', value: reward.customer.email }, text);
            return { email: 'queued' };
        } catch {
            // Notifications run after commit; failures never undo orders or points.
            console.error('Reward email could not be queued.');
            return { email: 'failed' };
        }
    }
    async function orderResult(reward, orderId) {
        if (!reward.customer) return null;
        const notifications = await notify(reward, orderId);
        return { points: reward.points, pointsEarned: reward.pointsEarned, pointsRedeemed: reward.pointsRedeemed, notifications };
    }
    return { router, prepareOrder, completeOrder, orderResult };
}

module.exports = { createRewards, normalizeContact, sendMessage };
