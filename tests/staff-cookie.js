const { createStaffSessionCookie, allowedEmails } = require('../lib/staff-auth');

const secret = 'test-only-staff-session-secret-0123456789';
process.env.STAFF_SESSION_SECRET = secret;
process.env.STAFF_ALLOWED_EMAILS = 'reveille.bubbletea@gmail.com';

function staffCookie(email = allowedEmails().values().next().value, now = Date.now()) {
    return `staff_session=${createStaffSessionCookie(email, secret, now)}`;
}

module.exports = { staffCookie };
