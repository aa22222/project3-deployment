const { test } = require('node:test');
const assert = require('node:assert/strict');
const { languages, translate } = require('../public/language-fallback');

test('built-in languages translate known page copy and dynamic labels without changing numbers or unknown names', () => {
    assert.deepEqual(Object.keys(languages), ['en', 'es', 'zh', 'vi', 'hi', 'fr', 'de', 'pt', 'ja', 'ko']);
    for (const language of Object.keys(languages).filter(language => language !== 'en')) {
        for (const source of ['Place order', 'Ingredients', 'Less ice', 'Send code', 'High contrast', 'AI Menu Assistant', 'Classic Milk Tea']) {
            assert.notEqual(translate(source, language), source);
        }
        const price = translate('Add Classic Milk Tea for $5.75, seasonal item', language);
        assert.ok(price.includes('$5.75'));
        assert.notEqual(price, 'Add Classic Milk Tea for $5.75, seasonal item');
        const count = translate('12 items', language);
        assert.match(count, /^12 /);
        const rule = translate('Earn 1 point per $1 paid. Use 50 points for $5 off an order of $5 or more.', language);
        assert.deepEqual(rule.match(/\d+/g).sort(), ['1', '1', '5', '5', '50']);
        assert.equal(translate('NewHouseBlendXYZ', language), 'NewHouseBlendXYZ');
        assert.equal(translate('OrderID123', language), 'OrderID123');
    }
    assert.equal(translate('Place order', 'en'), 'Place order');
    assert.equal(translate('Place order', 'unsupported'), 'Place order');
});

test('assistant accepts the additional languages and requests them directly from its existing AI provider', async t => {
    const express = require('express');
    const { createAssistantRouter } = require('../lib/assistant');
    const oldKey = process.env.GROQ_API_KEY;
    process.env.GROQ_API_KEY = 'test-key';
    t.after(() => oldKey === undefined ? delete process.env.GROQ_API_KEY : process.env.GROQ_API_KEY = oldKey);
    const actualFetch = globalThis.fetch;
    const payloads = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith('http://127.0.0.1:')) return actualFetch(url, options);
        assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
        payloads.push(JSON.parse(options.body));
        return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'Try tea.', itemIds: [1] }) } }] });
    });
    const app = express(); app.use(express.json());
    app.use(createAssistantRouter({ query: async () => ({ rows: [{ menu_item_id: 1, item_name: 'Tea', current_price: '5.75' }] }) }, () => []));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    for (const language of ['zh', 'vi', 'hi', 'fr', 'de', 'pt', 'ja', 'ko']) {
        const response = await actualFetch(`http://127.0.0.1:${server.address().port}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Recommend tea', language }) });
        assert.equal(response.status, 200);
        assert.equal((await response.json()).language, language);
        assert.ok(payloads.at(-1).messages[0].content.includes(`Reply in ${languages[language]}`));
    }
});
