const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sendMessage } = require('../lib/rewards');

test('Resend requests keep credentials server-side and fail clearly when unavailable', async t => {
    const keys = ['RESEND_API_KEY', 'REWARDS_EMAIL_FROM', 'BREVO_API_KEY'];
    const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    t.after(() => {
        for (const key of keys) {
            if (saved[key] === undefined) delete process.env[key];
            else process.env[key] = saved[key];
        }
    });
    for (const key of keys) delete process.env[key];
    const requests = [];
    const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
        requests.push({ url, options });
        return new Response('', { status: 201 });
    });
    await assert.rejects(sendMessage({ type: 'phone', value: '+12025550101' }, 'Test'), error => error.status === 400);
    await assert.rejects(sendMessage({ type: 'email', value: 'member@example.com' }, 'Test'), error => error.status === 503);
    assert.equal(requests.length, 0);
    Object.assign(process.env, { RESEND_API_KEY: 'test-key', REWARDS_EMAIL_FROM: 'Rewards <rewards@example.com>' });
    await sendMessage({ type: 'email', value: 'member@example.com' }, 'Your code: 123456');
    assert.equal(requests[0].url, 'https://api.resend.com/emails');
    assert.deepEqual(JSON.parse(requests[0].options.body).to, ['member@example.com']);
    assert.equal(requests[0].options.headers.Authorization, 'Bearer test-key');
    // Reproduce the malformed values seen in local and deployed settings.
    for (const sender of [
        'Rewards <rewards@example.com>"',
        '  "Rewards <rewards@example.com>"  ',
        '“Rewards <rewards@example.com>”',
        'Rewards rewards@example.com'
    ]) {
        process.env.REWARDS_EMAIL_FROM = sender;
        await sendMessage({ type: 'email', value: 'member@example.com' }, 'Test');
        assert.equal(JSON.parse(requests.at(-1).options.body).from, 'Rewards <rewards@example.com>');
    }
    process.env.REWARDS_EMAIL_FROM = 'onboarding@resend.dev';
    await sendMessage({ type: 'email', value: 'member@example.com' }, 'Test');
    assert.equal(JSON.parse(requests.at(-1).options.body).from, 'onboarding@resend.dev');
    const previousRequests = requests.length;
    process.env.REWARDS_EMAIL_FROM = 'not-an-email';
    await assert.rejects(sendMessage({ type: 'email', value: 'member@example.com' }, 'Test'), /sender address is misconfigured/);
    assert.equal(requests.length, previousRequests);
    process.env.REWARDS_EMAIL_FROM = 'Rewards <rewards@example.com>';
    fetchMock.mock.mockImplementation(async () => new Response('', { status: 400 }));
    await assert.rejects(sendMessage({ type: 'email', value: 'member@example.com' }, 'Test'), error => error.status === 503);
});

test('Resend errors identify sender restrictions, credentials, limits, and outages without leaking private details', async t => {
    const keys = ['RESEND_API_KEY', 'REWARDS_EMAIL_FROM', 'BREVO_API_KEY'];
    const saved = keys.map(key => process.env[key]);
    t.after(() => keys.forEach((key, index) => saved[index] === undefined ? delete process.env[key] : process.env[key] = saved[index]));
    delete process.env.BREVO_API_KEY;
    Object.assign(process.env, { RESEND_API_KEY: 're_private-key', REWARDS_EMAIL_FROM: 'Rewards <onboarding@resend.dev>' });
    const logs = [];
    t.mock.method(console, 'error', (...args) => logs.push(args));
    let status = 403, name = 'validation_error', detail = '';
    const provider = t.mock.method(globalThis, 'fetch', async () => Response.json({ name, message: `${detail} private@example.com re_private-key code 123456` }, { status }));
    for (const item of [
        [422, 'validation_error', 'Invalid `from` field.', 'invalid_sender', /sender address is misconfigured/],
        [403, 'validation_error', 'You can only send testing emails to your own email address', 'testing_sender', /test email address/],
        [403, 'validation_error', 'The example.com domain is not verified', 'unverified_sender', /sender is not verified/],
        [401, 'validation_error', 'API key is invalid', 'authentication', /authentication/],
        [400, 'validation_error', 'API key is invalid', 'authentication', /authentication/],
        [403, 'restricted_api_key', 'API key is not active', 'authentication', /authentication/],
        [403, 'invalid_permission', 'Missing required scopes', 'permissions', /not enabled/],
        [429, 'daily_quota_exceeded', 'Daily quota reached', 'limit', /limit reached/],
        [500, 'internal_server_error', 'Internal server error', 'unavailable', /unavailable/]
    ]) {
        [status, name, detail] = item;
        await assert.rejects(sendMessage({ type: 'email', value: 'member@example.com' }, 'Your code: 123456'), error => {
            assert.equal(error.status, 503);
            assert.match(error.message, item[4]);
            assert.doesNotMatch(error.message, /private@example|re_private|123456/);
            return true;
        });
        assert.deepEqual(logs.at(-1), ['Resend email rejected:', status, item[3]]);
    }
    provider.mock.mockImplementation(async () => new Response('<html>re_private-key</html>', { status: 502 }));
    await assert.rejects(sendMessage({ type: 'email', value: 'member@example.com' }, 'Test'), /unavailable/);
    provider.mock.mockImplementation(async () => { throw new DOMException('private details', 'TimeoutError'); });
    await assert.rejects(sendMessage({ type: 'email', value: 'member@example.com' }, 'Test'), error => error.status === 503 && /could not be reached/.test(error.message));
    assert.doesNotMatch(JSON.stringify(logs), /private@example|re_private|123456/);
});

test('Brevo sends verification and activity emails to other recipients without falling back to Resend', async t => {
    const keys = ['BREVO_API_KEY', 'RESEND_API_KEY', 'REWARDS_EMAIL_FROM'];
    const saved = keys.map(key => process.env[key]);
    t.after(() => keys.forEach((key, i) => saved[i] === undefined ? delete process.env[key] : process.env[key] = saved[i]));
    Object.assign(process.env, { BREVO_API_KEY: 'brevo-private', RESEND_API_KEY: 'old-key', REWARDS_EMAIL_FROM: 'Boba Rewards <sender@example.com>' });
    const logs = [], requests = [];
    t.mock.method(console, 'error', (...args) => logs.push(args));
    let status = 201, code = '';
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        requests.push({ url, options });
        return Response.json(status === 201 ? { messageId: 'test-message' } : { code, message: 'private@example.com code 123456 brevo-private' }, { status });
    });
    for (const text of ['Your verification code is 123456', 'Earned 4 points. Balance: 9.']) {
        await sendMessage({ type: 'email', value: 'friend@example.net' }, text);
        const request = requests.at(-1);
        assert.equal(request.url, 'https://api.brevo.com/v3/smtp/email');
        assert.equal(request.options.headers['api-key'], 'brevo-private');
        assert.equal(request.options.headers.Authorization, undefined);
        assert.deepEqual(JSON.parse(request.options.body), {
            sender: { name: 'Boba Rewards', email: 'sender@example.com' },
            to: [{ email: 'friend@example.net' }], subject: 'Boba Shop Rewards', textContent: text
        });
    }
    process.env.REWARDS_EMAIL_FROM = 'sender@example.com';
    await sendMessage({ type: 'email', value: 'friend@example.net' }, 'Test');
    assert.deepEqual(JSON.parse(requests.at(-1).options.body).sender, { email: 'sender@example.com' });
    for (const [httpStatus, providerCode, expected] of [
        [401, 'unauthorized', /authentication/], [403, 'permission_denied', /activation/],
        [400, 'not_enough_credits', /limit reached/], [429, '', /limit reached/],
        [400, 'invalid_parameter', /sender is verified/], [500, '', /unavailable/]
    ]) {
        status = httpStatus; code = providerCode;
        const previous = requests.length;
        await assert.rejects(sendMessage({ type: 'email', value: 'friend@example.net' }, '123456'), error => {
            assert.equal(error.status, 503);
            assert.match(error.message, expected);
            assert.doesNotMatch(error.message, /private@example|brevo-private|123456/);
            return true;
        });
        assert.equal(requests.length, previous + 1);
    }
    assert.doesNotMatch(JSON.stringify(logs), /private@example|brevo-private|123456/);
    t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 192.0.2.1.' }, { status: 401 }));
    await assert.rejects(sendMessage({ type: 'email', value: 'friend@example.net' }, 'Test'), error => {
        assert.match(error.message, /Authorize its IP address/);
        assert.doesNotMatch(error.message, /192\.0\.2\.1/);
        return true;
    });
    assert.deepEqual(logs.at(-1), ['Brevo email rejected:', 401, 'ip_blocked']);
});
