const crypto = require('node:crypto');
const { OAuth2Client } = require('google-auth-library');

function allowedEmails() {
    const configured = process.env.STAFF_ALLOWED_EMAILS;
    const emails = configured === undefined ? ['reveille.bubbletea@gmail.com'] : configured.split(',');
    return new Set(emails.map(email => email.trim().toLowerCase()).filter(Boolean));
}

const sessionCookie = 'staff_session';
const stateCookie = 'google_oauth_state';
const returnCookie = 'staff_return_to';
const oauthCookiePath = '/auth/google';
const sessionLifetimeSeconds = 8 * 60 * 60;
const stateLifetimeMs = 5 * 60 * 1000;

function authConfiguration() {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI;
    const sessionSecret = process.env.STAFF_SESSION_SECRET;
    let validRedirectUri = false;
    try {
        const url = new URL(redirectUri);
        validRedirectUri = url.protocol === 'https:' ||
            (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
    } catch {}
    if (!clientId || !clientSecret || !validRedirectUri || Buffer.byteLength(sessionSecret || '') < 32) return null;
    return { clientId, clientSecret, redirectUri, sessionSecret };
}

function constantTimeEqual(left, right) {
    if (typeof left !== 'string' || typeof right !== 'string') return false;
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);
    return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function createStaffSessionCookie(email, secret, now = Date.now()) {
    const payload = Buffer.from(JSON.stringify({
        email,
        expiresAt: Math.floor(now / 1000) + sessionLifetimeSeconds
    })).toString('base64url');
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

function requestCookie(req, name) {
    for (const part of (req.headers.cookie || '').split(';')) {
        const separator = part.indexOf('=');
        if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
        try {
            return decodeURIComponent(part.slice(separator + 1).trim());
        } catch {
            return '';
        }
    }
    return '';
}

function staffSession(req) {
    const secret = process.env.STAFF_SESSION_SECRET;
    if (Buffer.byteLength(secret || '') < 32) return false;
    const [payload, signature, extra] = requestCookie(req, sessionCookie).split('.');
    if (!payload || !signature || extra !== undefined) return false;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    if (!constantTimeEqual(signature, expected)) return false;
    try {
        const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return typeof session.email === 'string' &&
            allowedEmails().has(session.email.toLowerCase()) &&
            Number.isSafeInteger(session.expiresAt) &&
            session.expiresAt > Math.floor(Date.now() / 1000);
    } catch {
        return false;
    }
}

function safeReturnTo(value) {
    if (typeof value !== 'string' || value.length > 2000) return '/manager';
    try {
        const target = new URL(value, 'http://staff.local');
        if (target.origin !== 'http://staff.local' || !/^\/(?:cashier|manager)(?:\/|$)/.test(target.pathname)) {
            return '/manager';
        }
        return `${target.pathname}${target.search}`;
    } catch {
        return '/manager';
    }
}

function cookieOptions(path) {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path
    };
}

function clearOAuthCookies(res) {
    res.clearCookie(stateCookie, cookieOptions(oauthCookiePath));
    res.clearCookie(returnCookie, cookieOptions(oauthCookiePath));
}

function loginUrl(error, returnTo) {
    const query = new URLSearchParams({ returnTo: safeReturnTo(returnTo) });
    if (error) query.set('error', error);
    return `/login?${query}`;
}

function googleAuthUrl(returnTo) {
    const query = new URLSearchParams({ returnTo: safeReturnTo(returnTo) });
    return `/auth/google?${query}`;
}

function renderLogin(req, res, errorCode, returnTo) {
    const configured = Boolean(authConfiguration());
    const messages = {
        unauthorized: 'This Google account is not authorized to access staff pages.',
        cancelled: 'Google sign-in was cancelled.',
        invalid_state: 'The sign-in request expired or could not be verified. Please try again.',
        signin_failed: 'Google sign-in could not be completed. Please try again.'
    };
    const error = messages[errorCode] || (!configured
        ? 'Google sign-in is not configured. Ask an administrator to finish the setup.'
        : '');
    res.set('Cache-Control', 'no-store');
    return res.status(configured ? 200 : 503).render('login', {
        error,
        oauthConfigured: configured,
        returnTo: safeReturnTo(returnTo)
    });
}

function requireStaff(req, res, next) {
    if (staffSession(req)) return next();
    return res.redirect(googleAuthUrl(req.originalUrl));
}

function requireStaffApi(req, res, next) {
    if (staffSession(req)) return next();
    return res.status(401).json({ error: 'Staff sign-in required.' });
}

function registerStaffAuth(app) {
    app.get('/login', (req, res) => {
        const returnTo = safeReturnTo(req.query.returnTo);
        if (staffSession(req)) return res.redirect(returnTo);
        if (!req.query.error && authConfiguration()) return res.redirect(googleAuthUrl(returnTo));
        return renderLogin(req, res, req.query.error, returnTo);
    });

    app.get('/auth/google', (req, res) => {
        const config = authConfiguration();
        if (!config) return renderLogin(req, res, null, req.query.returnTo);
        const state = crypto.randomBytes(32).toString('base64url');
        const returnTo = safeReturnTo(req.query.returnTo);
        res.cookie(stateCookie, state, {
            ...cookieOptions(oauthCookiePath),
            maxAge: stateLifetimeMs
        });
        res.cookie(returnCookie, returnTo, {
            ...cookieOptions(oauthCookiePath),
            maxAge: stateLifetimeMs
        });
        const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
        return res.redirect(client.generateAuthUrl({
            access_type: 'online',
            prompt: 'select_account',
            scope: ['openid', 'email'],
            state
        }));
    });

    app.get('/auth/google/callback', async (req, res) => {
        const config = authConfiguration();
        const returnTo = safeReturnTo(requestCookie(req, returnCookie));
        const expectedState = requestCookie(req, stateCookie);
        clearOAuthCookies(res);

        if (!config) return renderLogin(req, res, null, returnTo);
        if (!expectedState || !constantTimeEqual(req.query.state, expectedState)) {
            return res.redirect(loginUrl('invalid_state', returnTo));
        }
        if (req.query.error) {
            return res.redirect(loginUrl(req.query.error === 'access_denied' ? 'cancelled' : 'signin_failed', returnTo));
        }
        if (typeof req.query.code !== 'string' || !req.query.code) {
            return res.redirect(loginUrl('signin_failed', returnTo));
        }

        try {
            const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
            const { tokens } = await client.getToken(req.query.code);
            if (!tokens.id_token) return res.redirect(loginUrl('signin_failed', returnTo));
            const ticket = await client.verifyIdToken({
                idToken: tokens.id_token,
                audience: config.clientId
            });
            const identity = ticket.getPayload();
            if (!identity || identity.email_verified !== true ||
                typeof identity.email !== 'string' || !allowedEmails().has(identity.email.trim().toLowerCase())) {
                return res.redirect(loginUrl('unauthorized', returnTo));
            }
            res.cookie(sessionCookie, createStaffSessionCookie(identity.email.trim().toLowerCase(), config.sessionSecret), {
                ...cookieOptions('/'),
                maxAge: sessionLifetimeSeconds * 1000
            });
            return res.redirect(returnTo);
        } catch (error) {
            console.error('Google sign-in failed:', error.code || error.name || 'unknown error');
            return res.redirect(loginUrl('signin_failed', returnTo));
        }
    });

    app.post('/logout', (req, res) => {
        res.clearCookie(sessionCookie, cookieOptions('/'));
        return res.redirect('/login');
    });

    app.use(['/manager', '/cashier'], requireStaff);
    app.use(['/api/menu', '/api/inventory'], requireStaffApi);
}

module.exports = { registerStaffAuth, createStaffSessionCookie, allowedEmails };
