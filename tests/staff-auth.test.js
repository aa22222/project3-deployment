const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');
const { allowedEmails } = require('../lib/staff-auth');
const { staffCookie } = require('./staff-cookie');

after(() => pool.end());

async function startServer(t) {
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
}

function setOAuthEnvironment(values) {
    const names = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'];
    const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
    for (const name of names) {
        if (values[name]) process.env[name] = values[name];
        else delete process.env[name];
    }
    return () => {
        for (const name of names) {
            if (previous[name] === undefined) delete process.env[name];
            else process.env[name] = previous[name];
        }
    };
}

test('staff pages redirect to sign-in and staff APIs reject anonymous requests', async t => {
    const restoreEnvironment = setOAuthEnvironment({});
    t.after(restoreEnvironment);
    t.mock.method(pool, 'query', async sql => {
        if (sql.includes('WITH bounds AS')) return { rows: [{
            date: '2026-11-30', generated_at: '2026-11-30 12:00:00',
            timezone: 'America/Chicago', orders: 0, sales: 0, items: 0, discounts: 0,
            hourly: [], payments: [], products: []
        }] };
        return { rows: [] };
    });
    const base = await startServer(t);
    for (const path of ['/cashier', '/manager', '/manager/menu', '/manager/payroll', '/manager/x-report']) {
        const response = await fetch(`${base}${path}`, { redirect: 'manual' });
        assert.equal(response.status, 302, path);
        const destination = new URL(response.headers.get('location'), base);
        assert.equal(destination.pathname, '/auth/google', path);
        assert.equal(destination.searchParams.get('returnTo'), path);
    }
    for (const path of ['/api/menu/1', '/api/inventory/1']) {
        const response = await fetch(`${base}${path}`);
        assert.equal(response.status, 401, path);
        assert.deepEqual(await response.json(), { error: 'Staff sign-in required.' });
    }
    const login = await fetch(`${base}/login`, { redirect: 'manual' });
    assert.equal(login.status, 503);
    assert.match(await login.text(), /Google sign-in is not configured/);

    const cookie = staffCookie();
    for (const path of ['/cashier', '/manager', '/manager/menu', '/manager/payroll', '/manager/x-report']) {
        const response = await fetch(`${base}${path}`, { headers: { Cookie: cookie } });
        assert.equal(response.status, 200, path);
        assert.match(await response.text(), /action="\/logout"/, path);
    }
    const logout = await fetch(`${base}/logout`, {
        method: 'POST', headers: { Cookie: cookie }, redirect: 'manual'
    });
    assert.equal(logout.status, 302);
    assert.equal(logout.headers.get('location'), '/login');
    assert.match(logout.headers.get('set-cookie'), /staff_session=;/);
});

test('staff sessions reject non-allowlisted, expired, and tampered cookies', async t => {
    const restoreEnvironment = setOAuthEnvironment({});
    t.after(restoreEnvironment);
    const defaultEmail = allowedEmails().values().next().value;
    const previousAllowedEmails = process.env.STAFF_ALLOWED_EMAILS;
    process.env.STAFF_ALLOWED_EMAILS = `${defaultEmail}, second@example.com`;
    t.after(() => {
        if (previousAllowedEmails === undefined) delete process.env.STAFF_ALLOWED_EMAILS;
        else process.env.STAFF_ALLOWED_EMAILS = previousAllowedEmails;
    });
    const base = await startServer(t);
    const valid = staffCookie();
    const expired = staffCookie(defaultEmail, Date.now() - 9 * 60 * 60 * 1000);
    const tampered = `${valid.slice(0, -1)}${valid.endsWith('a') ? 'b' : 'a'}`;
    for (const cookie of [
        staffCookie('other@example.com'),
        expired,
        tampered
    ]) {
        const response = await fetch(`${base}/cashier`, { headers: { Cookie: cookie }, redirect: 'manual' });
        assert.equal(response.status, 302);
    }
    const allowedAdditionalUser = await fetch(`${base}/api/menu`, {
        method: 'POST',
        headers: {
            Cookie: staffCookie('second@example.com'),
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({})
    });
    assert.equal(allowedAdditionalUser.status, 400);
});

test('Google OAuth start uses a one-time state and rejects unsafe return destinations', async t => {
    const restoreEnvironment = setOAuthEnvironment({
        GOOGLE_CLIENT_ID: 'test-client-id',
        GOOGLE_CLIENT_SECRET: 'test-client-secret',
        GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback'
    });
    t.after(restoreEnvironment);
    const base = await startServer(t);
    const response = await fetch(`${base}/auth/google?returnTo=https%3A%2F%2Fexample.com`, {
        redirect: 'manual'
    });
    assert.equal(response.status, 302);
    const googleUrl = new URL(response.headers.get('location'));
    assert.equal(googleUrl.origin, 'https://accounts.google.com');
    assert.equal(googleUrl.searchParams.get('client_id'), 'test-client-id');
    assert.ok(googleUrl.searchParams.get('state'));
    const cookies = response.headers.get('set-cookie');
    assert.match(cookies, /google_oauth_state=.*HttpOnly/);
    assert.match(cookies, /staff_return_to=%2Fmanager/);
    assert.match(cookies, /SameSite=Lax/);

    const directLogin = await fetch(`${base}/login?returnTo=%2Fcashier`, { redirect: 'manual' });
    assert.equal(directLogin.status, 302);
    const loginDestination = new URL(directLogin.headers.get('location'), base);
    assert.equal(loginDestination.pathname, '/auth/google');
    assert.equal(loginDestination.searchParams.get('returnTo'), '/cashier');

    const state = cookies.match(/google_oauth_state=([^;,]+)/)[1];
    const callback = await fetch(`${base}/auth/google/callback?state=incorrect&code=unused`, {
        headers: { Cookie: `google_oauth_state=${state}; staff_return_to=%2Fmanager` },
        redirect: 'manual'
    });
    assert.equal(callback.status, 302);
    assert.match(callback.headers.get('location'), /error=invalid_state/);
});
