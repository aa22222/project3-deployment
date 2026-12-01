# Boba Shop POS

## Description

This project is a point-of-sale application for a generic boba shop. Cashiers can
browse the available drinks, add drinks to an order, choose customizations such
as boba, ice, and sweetness options, and submit the order. In database mode,
menu items, orders, ingredients, and inventory are read from and written to a
PostgreSQL database.

Deployment URL: https://project3-deployment-xt3n.onrender.com/

## How to Run

### 1. Install dependencies

From the project directory, install the Node.js dependencies:

```powershell
npm install
```

### 2. Run with the PostgreSQL database

Create a `.env` file in the project root using the format below and make sure
the PostgreSQL database is running. On startup, the app creates any missing
POS tables from `db/schema.sql`. Menu, inventory, orders, and employees always
come from PostgreSQL. Startup preserves existing data and never seeds products.

Then start the application:

```powershell
npm start
```

Open the application at [http://localhost:3000](http://localhost:3000).

At checkout, choose Cash, Credit or debit card, or Mobile pay. The selected
method is saved with the order. Card and mobile payments are recorded as the
selected method only; processing them requires connecting a payment provider.
After a cashier or kiosk order is submitted, use **Print receipt** to open the
browser's print dialog. The receipt includes the order number, time, items,
customizations, payment method, and total.

## Manager menu editing

Managers can open **Menu** in the manager portal (`/manager/menu`) to edit item
names, prices, seasonal status, and section assignments. Save each item
separately. Reset restores its last saved values.

Choose **Add item** to create a product with its price, section, seasonal
status, and inventory recipe. Recipe quantities use the units shown next to
each ingredient and are deducted per item sold.

Choose **Recipe** on an existing item to view or edit its ingredients and
quantities in that same dialog. Add or remove ingredients, then choose **Save
recipe**; Cancel discards edits. At least one ingredient is required, duplicates
are rejected, and quantities must be positive with at most four decimal places.
Saving replaces the recipe in a transaction. It affects future inventory
deductions and the kiosk ingredient list on reload, without changing current
stock or past orders. Item names, prices, and other unsaved details are saved
separately. The recipe endpoints require staff sign-in. No migration or new
environment variables are needed.

Use **Delete** on an item and confirm to remove it from the menu. Past orders
keep the item. If the item was in an open cart, the customer must remove it
before submitting that order.

Use **Menu sections** to add a section or edit its name, description, and display
order. Sections can be deleted once their items are moved elsewhere. Changes
appear on cashier, kiosk, and mobile when those pages are next loaded. Empty
sections appear only in the manager.

On first startup after the update, `db/menu-sections.sql` migrates the existing
section names, order, and item groupings into PostgreSQL. Subsequent startups
preserve manager edits.

### Researched menu expansion

The expansion uses the five largest brand counts in one U.S. store directory
as its research scope. The sources are [the U.S. listing counts](https://whatstoresareopen.com/open-near-me/boba/),
[Kung Fu Tea's drink menu](https://www.kungfutea.com/our-drinks/),
[Gong cha's U.S. product menu](https://www.gong-cha.com/usa/us-en/our-products) and [regional menu](https://www.gongchatea.com/our-menu),
[Sharetea's category menus](https://www.1992sharetea.com/drinks-menu-2024),
[Ding Tea Balboa's menu](https://dingteabalboa.com/menu/), and
[Happy Lemon USA's menu](https://www.happylemonusa.com/menu/) with [its Cedar Park menu](https://happylemoncedarpark.com/).
The catalog uses generic shop names and combines overlapping drinks. It covers
the public menus and listed seasonal selections reviewed in December 2026.
Branch-exclusive items and seasonal selections can vary by location and date.
Recipes and prices are shop defaults that managers can edit.

To review the proposed additions for a configured database, run
`node db/import-menu-expansion.js`. Run `node db/import-menu-expansion.js --apply`
to apply the updates in one transaction. The importer moves the existing brewed
classics to **Classic Teas**, adds specialty combinations and new drinks with
recipes, and preserves existing item IDs, prices, recipes, and order history.
New ingredients start at zero stock. Menu items show **Sold out** until their
recipe can be made from the quantities entered under **Manager → Inventory**.

The catalog consolidation keeps one base item per variant family. Extra
toppings such as crystal boba appear in that item's customization dialog, at the
standard $0.99 per topping. To preview the consolidation for another database,
run `node db/consolidate-menu.js`. Pass `--apply` to update that database.
Archived variants retain their IDs and names for past orders.

## Kiosk ingredient lists

On `/kiosk`, customers can expand **Ingredients** on a menu item to see the
inventory ingredient names from that item's saved recipe. If no recipe is on
file, the kiosk says ingredient information is unavailable. These lists are
based on POS recipes and are not an allergen or cross-contact guarantee;
customers with allergy questions should ask staff.

## Manager X-report

Open **X-report** in the manager portal (`/manager/x-report`) for a read-only
sales snapshot. It defaults to today; choose a date and refresh to view another
day. Dates and hours use the shop's America/Chicago timezone, including daylight
saving changes, regardless of the server or database session timezone. Order
timestamps are stored in UTC and converted for the report.
The report includes sales after rewards discounts, order count, average order
value, items sold, discounts, hourly sales, payment totals, and the top ten items
by quantity. Item sales use the unit prices saved with orders, before discounts.
Cancelled orders are excluded. Viewing or printing never resets sales totals.
Use **Refresh report** to fetch new sales; the report does not refresh automatically.

## Mobile ordering

Open `/mobile` (also linked from the portal) for a phone-friendly menu with menu
photos, kiosk-style categories, per-item customization, rewards, and checkout. It uses the
same menu and order backend as the cashier and kiosk. Checkout retry identifiers
prevent duplicate submissions during a server session; they reset on restart. Mobile and
kiosk photos are matched by name in `public/images/menu`: for example, `Taro Milk Tea`
uses `taro-milk-tea.png`. PNG, JPG, and WebP are supported. Items without a matching
file retain the placeholder.

## `.env` File Format

Create a file named `.env` in the project root. Replace the placeholder values
with the credentials and connection details for your PostgreSQL database:


```dotenv
PSQL_USER=your_database_username
PSQL_HOST=your_database_host
PSQL_DATABASE=your_database_name
PSQL_PASSWORD=your_database_password
PSQL_PORT=5432
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
GOOGLE_REDIRECT_URI=https://your-domain.example/auth/google/callback
STAFF_SESSION_SECRET=generate_a_random_secret_at_least_32_bytes_long
STAFF_ALLOWED_EMAILS=reveille.bubbletea@gmail.com,another.staff@example.com
```

## Staff Google sign-in

The cashier (`/cashier`) and manager pages (`/manager` and its subpages) require
Google sign-in. The `STAFF_ALLOWED_EMAILS` environment variable is a
comma-separated allowlist of exact, verified Google email addresses; if unset,
it defaults to `reveille.bubbletea@gmail.com`. Add every staff member who should
have access. If the Google consent screen is in testing mode, each account must
also be added as a test user. The kiosk and mobile ordering pages remain public.
Staff menu and inventory APIs are also protected.

In Google Cloud Console, configure the OAuth consent screen and create a
**Web application** OAuth client. Add the exact callback URL for each
environment to its authorized redirect URIs, for example
`http://localhost:3000/auth/google/callback` locally and
`https://your-domain.example/auth/google/callback` in production. If the
consent screen is in testing mode, add every allowlisted address as a test user.
Put the client ID, client secret, matching redirect URL, and allowlist in the
environment variables above; do not commit credentials. Generate a separate random
`STAFF_SESSION_SECRET` for each environment with at least 32 bytes, for
example:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Set these variables in the local git-ignored `.env` and in the deployment
platform's environment settings, then restart/redeploy. The app verifies the
Google ID token and exact email allowlist server-side, uses a signed,
HTTP-only eight-hour session cookie, and provides a **Sign out** control on
staff pages. If OAuth is not configured, staff pages stay protected and the
sign-in page explains that setup is incomplete.

## Cashier item popup (issue #31)

Selecting an item on `/cashier` opens the shared customization popup before
adding it. Use **Edit** on a cart line to change its quantity/options. Cancel or
Escape discards edits; food items show quantity without drink-only options.
The old numbered customization prompts have been removed. This uses the same
ordering backend and popup as kiosk/mobile, with no new dependencies or schema.

## Customer menu assistant (issue #35)

The kiosk and mobile ordering pages have a collapsible **Menu assistant** for
menu suggestions and ordering guidance. The backend reads current menu prices
and supported customizations for every question. Recommended IDs are validated,
and their names/prices are displayed directly from PostgreSQL. **View in menu**
focuses the existing item without adding it or placing an order.

The assistant uses Groq's hosted `openai/gpt-oss-20b` model. It does not call
OpenAI's API, require an OpenAI account, or use a paid fallback. Create a Groq
account kept on its **Free plan**, create an API key in the console, and set:

```dotenv
GROQ_API_KEY=your_free_plan_key
```

Put this only in the git-ignored `.env` locally and Render's Environment settings
when deploying. Restart/redeploy afterward. Do not add a payment method or
upgrade the account to the Developer plan. Groq's Free plan rejects excess use
with a rate-limit error instead of charging; this depends on keeping the account
on Free, and the app cannot inspect the account's billing plan. See
[Groq's Free-plan explanation](https://community.groq.com/t/do-i-get-charged-for-anything-on-the-groq-free-plan/832),
[billing documentation](https://console.groq.com/docs/billing-faqs), and
[current rate limits](https://console.groq.com/docs/rate-limits).

No new dependencies or database changes are needed. Without a key or when the
provider fails/reaches its limit, the panel displays an unavailable/retry
message; normal ordering still works. Replies are limited to short plain text,
with a ten-request/minute local limit, a fifteen-second provider timeout, and
three recent conversation turns retained in browser memory. No customer chat
history is stored in PostgreSQL or browser storage.

Chat text is sent to Groq along with the public menu. Rewards details, codes,
session tokens, receipts, and order history are not automatically included.
Customers are asked not to enter personal/payment details. Ingredient, dietary,
allergen, nutrition, and caffeine questions get a factual “ask staff” response
because the database does not verify those facts; this local guard is not
presented as proof that the AI API is configured. AI suggestions should still
be checked against the displayed menu.

New replies use the selected language from the ten supported options. Existing chat messages
retain their original language with a matching `lang` attribute and are excluded
from MyMemory translation to avoid sending private conversation text to another
provider or translating replies twice. Clearing the conversation, completing
checkout, or selecting **New order** clears history and cancels pending replies.
The assistant cannot submit orders, redeem points, execute SQL, or call tools.

`npm test` checks request validation, read-only menu context, recommendation
validation, privacy, provider failures, rate limiting, and customer-page scope
with a stubbed provider. For live acceptance after configuring a Free-plan key,
ask about available drinks, budget choices, boba, cart editing, and checkout;
then test Spanish, Clear conversation, and a missing/unavailable provider.
Live model behavior remains unverified until a real key is configured.

## Local weather forecast

The kiosk (`/kiosk`) and mobile ordering (`/mobile`) pages have a compact,
expandable **College Station weather** panel. It shows current Fahrenheit
temperature/conditions, the next three future hourly forecasts, and the weather
observation time. All displayed times use `America/Chicago`, including midnight
and daylight-saving changes. Weather codes have readable descriptions; unknown
codes display “Conditions unavailable.”

`GET /api/weather` uses Open-Meteo's free noncommercial endpoint with fixed
College Station coordinates. No account, API key, payment details, new `.env`
variables, dependencies, or database changes are needed. There is no paid
fallback. Attribution links to [Open-Meteo](https://open-meteo.com/); see its
[API documentation](https://open-meteo.com/en/docs) and
[free-use limits](https://open-meteo.com/en/terms).

Successful responses are cached for 15 minutes, and simultaneous refreshes
share one provider request. Provider calls time out after six seconds; failures
have a 30-second retry cooldown. Weather loads once per page and on manual
refresh, without polling. Expired weather is not shown when a refresh fails.
An unavailable message leaves ordering usable. The existing language selector
translates the weather text without changing temperatures or the cart.

Run `npm test` for weather contract, caching, midnight selection, error handling,
and kiosk/mobile visibility checks. Provider calls are stubbed in automated
tests. For a manual check, expand the panel, switch English/Español, and refresh;
then simulate an unavailable weather endpoint and confirm ordering still works.

## Kiosk translation

The ordering pages include English, Spanish, Simplified Chinese, Vietnamese,
Hindi, French, German, Portuguese, Japanese, and Korean. Spanish still uses MyMemory's free, anonymous translation endpoint
through the backend. No key,
account, card, or billing setup is needed. The app never calls Google or a paid
translation endpoint. Restart/redeploy to use this integration.

MyMemory documents a 5,000-character daily allowance for anonymous requests.
If its allowance is exhausted, the service is unavailable, or a request fails,
the page keeps Spanish using built-in translations and shows a localized notice. Ordering still works;
there is no automatic upgrade or paid fallback. This daily allowance can be
restrictive during repeated testing or server restarts, which clear the cache.
See [usage limits](https://mymemory.translated.net/doc/usagelimits.php) and
[API documentation](https://mymemory.translated.net/doc/spec.php). Chrome's
built-in page translator is separate from this application's API integration.

The selector translates menu/category text, customization options, cart and
checkout controls, dynamic messages, rewards labels, receipt text, and
accessibility labels. It updates `<html lang>` and preserves the cart and
canonical IDs/payment/customization values. Contact details, input values,
receipt IDs/dates are excluded; numbers in other text are masked as placeholders.
Translations are cached for 24 hours on the server and for the current page in
the browser. Built-in Spanish labels appear immediately while the API loads.
If the API fails, times out, returns invalid text/placeholders, or reaches its
quota, built-in labels remain available. Other languages use only the bundled
`public/language-fallback.js` table and never call the translation API. All
languages share the existing HTML/CSS and ordering logic; there are no duplicate
screens or new dependencies. Known menu names, controls, and dynamic phrases
have built-in translations. New manager-entered names, recipe ingredients, and
unlisted text may remain English until translations are added to that table.
Selecting English restores original text without clearing the order. The
assistant requests replies in the selected language directly from Groq; private
chat messages remain excluded from page translation.

Run `npm test` for API validation, provider-contract, caching, and failure checks;
these stub the provider and do not require a key. For live acceptance in Chrome,
select Español on `/kiosk`, customize/add an item, switch to English and back,
and confirm quantities/options/totals remain unchanged. Check dynamic errors and
receipt labels using test orders. Finally test an unavailable provider and
confirm Spanish labels remain available. Check the built-in languages (including French, German, Portuguese, Japanese,
and Korean) with the translation endpoint blocked and switch back to English. Mark the API integration complete only after
this walkthrough succeeds on the deployed application.

## Phone and email rewards

Both `/cashier` and `/kiosk` have **Boba Rewards** at checkout. A customer can
join or sign in with a phone number or email and a six-digit verification code.
Use **Link phone/email** after signing in to verify a second contact on the same
account. Separate accounts are not automatically merged.

- Earn one point per whole dollar actually paid, rounded down for each order.
- Redeem 50 existing points for $5 off an order of at least $5, once per order.
- Points are earned on the amount after the discount. New points cannot fund
  the same order's redemption.
- Reward texts are optional and require a verified phone and explicit opt-in.
  Customers can turn them off in the rewards panel or reply STOP to texts.
- Receipts include the discount, earned/redeemed points, and remaining balance.
- Checkout clears the member from cashier and kiosk screens. Mobile ordering
  keeps the verified member during the current 30-minute session. On a personal
  mobile device, the optional **Remember this personal device** checkbox restores
  sign-in for 30 days without another code, including after a server restart.
  This uses a random HttpOnly, SameSite=Strict cookie scoped to the mobile rewards
  API and a hashed, expiring database record; no token is saved in localStorage.
  **Sign out and forget this device** revokes it. Never opt in on a shared device.
  Production cookies use Secure; set `NODE_ENV=production` on Render.
- Codes expire after five
  minutes and five failed attempts; sign-in tokens expire after 30 minutes.
  Verification challenges and short-lived session tokens are kept in memory;
  restarting requires sign-in again unless the personal device was remembered.
  PostgreSQL retains device-token hashes, accounts, balances, and order history.

### Real messages and deployment

Use the names in `.env.example`; put real values in the git-ignored `.env`
locally and in Render's **Environment** settings when deployed.

For phone sign-in, open Twilio Console > Home > Identity > Send a verification
(Try out Verify). Copy the `VA...` Service SID shown in the API request into:

```dotenv
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_VERIFY_SERVICE_SID=VA_your_verify_service_sid
```

With a Verify Service SID set, the app uses Twilio Verify to send and check
phone codes. No `TWILIO_FROM_NUMBER` is needed for this flow. Email keeps its
existing Resend code flow. Trial testing is limited to verified recipients and
the account's free SMS/Verify units and expiration. Keep the account on Trial;
do not upgrade or add billing to test this feature. The app still enforces
its five-minute challenge lifetime, five attempts, and resend limits. Successful
sends have a ten-second resend cooldown; failed sends can be retried immediately.
Concurrent sends to the same contact are blocked, and the overall limit remains
20 send attempts per IP per 15 minutes. Replayed
or unapproved codes cannot create a rewards session.

For custom post-order rewards texts (or legacy SMS codes when no Verify SID
is set), an SMS-capable Twilio sender is required:

```dotenv
TWILIO_FROM_NUMBER=your_twilio_number_in_plus_country_code_format
```

Complete the sender setup/registration required by Twilio for your account and
destination. Trial accounts can restrict recipients. Keep Twilio's built-in
STOP/HELP handling enabled. Provider acceptance is reported as **queued**, not
guaranteed delivery. See [Twilio messaging setup](https://www.twilio.com/docs/messaging/api/message-resource).

The current Twilio SMS trial only supports predefined message templates and
verified recipients. Without Verify, this app sends its own random sign-in
code, so the trial's generic `sms_2fa` template cannot replace that message:
its code would not match the app's verification challenge. The trial
sender shown in Console is not necessarily an owned number usable for custom
messages. Do not upgrade or buy a number just to troubleshoot this setup.
See [SMS trial restrictions](https://www.twilio.com/docs/usage/trials/try-out-sms).

For failures, server logs record only the HTTP status and Twilio error code;
phone numbers, credentials, codes, and provider message bodies are excluded.
`572006` indicates unsupported trial content, `21606` a sender mismatch,
`21608` an unverified recipient, `20003` authentication/permission failure,
and `21610` an unsubscribed recipient. Customers receive a corresponding safe
explanation and can use email. See the supported
[Twilio Verify trial setup](https://www.twilio.com/docs/usage/trials/try-out-verify).
Verify enables phone sign-in; it does not enable custom post-order rewards texts.

For email verification, create a Resend API key and configure a verified sender:

```dotenv
RESEND_API_KEY=your_resend_api_key
REWARDS_EMAIL_FROM=Boba Shop Rewards <rewards@your-verified-domain.example>
```

See [Resend sending documentation](https://resend.com/docs/api-reference/emails/send-email).
Email provides verification codes and an activity update after each rewards order
for accounts with a verified email, including accounts signed in by phone after
linking an email. Updates include the order number, points earned and redeemed,
and remaining balance. SMS updates remain opt-in; Verify does not remove the
trial's custom-message restrictions. Email and SMS delivery are independent.
An unavailable provider reports an error instead of exposing a verification
code. Customers can still check out without rewards. A failed reward text
does not undo a successful order or point balance.

Run `npm start` for database mode. Startup adds `rewards_customer` and
`rewards_activity` and `rewards_device`; no existing orders are backfilled. Points, discounts,
order records, and inventory deductions share one transaction. Texts are
requested only after the transaction commits.

### Verification

`npm test` runs provider request, menu editing, and X-report page checks without
sending messages. Set `REWARDS_DB_TEST=true` to include PostgreSQL transaction,
X-report aggregation, and real menu checks
using your configured database. Transaction tests use connection-local temporary
tables and roll back; menu checks only read shop data. No shop records are changed.

