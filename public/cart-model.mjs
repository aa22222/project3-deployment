export const createCart = () => ({ lines: [], nextId: 1, lastRemovedLine: null });

const payments = ['Cash', 'Card', 'Mobile pay'];
const fail = (state, error) => ({ state, error });
const validQuantity = (quantity, max = 1000) =>
    Number.isInteger(quantity) && quantity >= 1 && quantity <= max;

export function parsePriceCents(price) {
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(price));
    if (!match) return null;
    const cents = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    return Number.isSafeInteger(cents * 1000) ? cents : null;
}

const toppingCents = (names, prices) => names.reduce((sum, name) => sum + (prices?.get(name) ?? 0), 0);
const sizeCents = (names, prices) => names.reduce((sum, name) => sum + (prices?.get(name) ?? 0), 0);
export const unitCents = line =>
    line.basePriceCents + toppingCents(line.customizations, line.toppingPrices) + sizeCents(line.customizations, line.drinkSizePrices);
export const getTotalCents = state => state.lines.reduce((total, line) => total + line.quantity * unitCents(line), 0);

function normalize(values, { customizationOptions: allowed = [], levelOptions = [], sizeOptions = [] }) {
    if (!Array.isArray(values) || values.some(value => !allowed.includes(value)) ||
        levelOptions.some(options => values.filter(value => options.includes(value)).length > 1) ||
        sizeOptions.filter(value => values.includes(value)).length > (sizeOptions.length ? 1 : 0) ||
        (sizeOptions.length > 0 && sizeOptions.filter(value => values.includes(value)).length !== 1)) return null;
    return allowed.filter(option => values.includes(option));
}

function insert(state, line, position = state.lines.length) {
    const lineId = `line-${state.nextId}`;
    const lines = state.lines.slice();
    lines.splice(position, 0, { ...line, lineId });
    return { state: { ...state, lines, nextId: state.nextId + 1 }, lineId };
}

function replace(state, position, line) {
    const lines = state.lines.slice();
    lines[position] = line;
    return { state: { ...state, lines }, lineId: line.lineId };
}

export function addLine(state, draft) {
    if (!validQuantity(draft.quantity)) return fail(state, 'quantity');
    const customizations = normalize(draft.customizations, draft);
    if (!customizations) return fail(state, 'options');
    if (!Number.isSafeInteger(draft.menuItemId) || draft.menuItemId < 1 || draft.basePriceCents === null ||
        !Number.isSafeInteger(draft.basePriceCents) || draft.basePriceCents < 0 ||
        !Number.isSafeInteger((draft.basePriceCents + toppingCents(draft.customizationOptions ?? [], draft.toppingPrices)) * 1000)) return fail(state, 'menuItem');
    return insert(state, { ...draft, customizations });
}

export function editWholeLine(state, lineId, { quantity, customizations }) {
    const position = state.lines.findIndex(line => line.lineId === lineId);
    if (position < 0) return fail(state, 'missingLine');
    if (!validQuantity(quantity)) return fail(state, 'quantity');
    const line = state.lines[position];
    const normalized = normalize(customizations, line);
    if (!normalized) return fail(state, 'options');
    return replace(state, position, { ...line, quantity, customizations: normalized });
}

export function editSubset(state, lineId, count, customizations) {
    const position = state.lines.findIndex(line => line.lineId === lineId);
    if (position < 0) return fail(state, 'missingLine');
    const line = state.lines[position];
    if (!validQuantity(count, line.quantity)) return { ...fail(state, 'quantity'), max: line.quantity };
    const normalized = normalize(customizations, line);
    if (!normalized) return fail(state, 'options');
    if (normalized.join() === line.customizations.join()) return { state, lineId, unchanged: true };
    if (count === line.quantity) return replace(state, position, { ...line, customizations: normalized });
    const remainder = replace(state, position, { ...line, quantity: line.quantity - count });
    return insert(remainder.state, { ...line, quantity: count, customizations: normalized }, position + 1);
}

export function changeQuantity(state, lineId, delta) {
    const position = state.lines.findIndex(line => line.lineId === lineId);
    if (position < 0) return fail(state, 'missingLine');
    const line = state.lines[position];
    if (!Number.isInteger(delta)) return fail(state, 'quantity');
    const quantity = line.quantity + delta;
    if (quantity === 0) return removeLine(state, lineId);
    if (!validQuantity(quantity)) return fail(state, 'quantity');
    return replace(state, position, { ...line, quantity });
}

export function removeLine(state, lineId) {
    const position = state.lines.findIndex(line => line.lineId === lineId);
    if (position < 0) return fail(state, 'missingLine');
    const lines = state.lines.slice();
    const [line] = lines.splice(position, 1);
    return { state: { ...state, lines, lastRemovedLine: { line, position } }, lineId };
}

export function undoRemove(state) {
    if (!state.lastRemovedLine) return fail(state, 'nothingToUndo');
    const { line, position } = state.lastRemovedLine;
    const lines = state.lines.slice();
    lines.splice(position, 0, line);
    return { state: { ...state, lines, lastRemovedLine: null }, lineId: line.lineId };
}

export function buildOrderPayload(state, paymentMethod) {
    if (!payments.includes(paymentMethod)) return { error: 'payment' };
    if (!state.lines.length) return { error: 'emptyCart' };
    const items = state.lines.map(({ menuItemId, quantity, customizations }) =>
        ({ menuItemId, quantity, customizations: [...customizations] }));
    return { paymentMethod, items };
}
