import {
    createCart, parsePriceCents, unitCents, getTotalCents, addLine, editWholeLine,
    editSubset, changeQuantity, removeLine, undoRemove, buildOrderPayload
} from './cart-model.mjs';

const byId = id => document.getElementById(id);
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = cents => currency.format(cents / 100);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
let cart = createCart();
let placingOrder = false;
let checkoutAttempt;
const bootstrap = JSON.parse(byId('order-bootstrap').textContent);
const toppingPrices = new Map(bootstrap.toppingPrices);
const drinkLevels = Object.entries(bootstrap.drinkLevels);
const levelOptions = Object.values(bootstrap.drinkLevels);
const drinkSizes = bootstrap.drinkSizes;
const drinkSizePrices = new Map(drinkSizes);
const drinkSizeOptions = drinkSizes.map(([value]) => value);
const menuById = new Map(bootstrap.menuItems.map(item => [item.menuItemId, item]));
const submitLabel = bootstrap.mode === 'cashier' ? 'Submit order' : 'Place order';
const paymentMethod = byId('payment-method');
const notice = byId('notice');
const isKiosk = bootstrap.mode === 'kiosk';
const reviewDialog = byId('kiosk-review-dialog');
const paymentDialog = byId('kiosk-payment-dialog');
const paymentChoices = [...document.querySelectorAll('[name="kiosk-payment-method"]')];
const payButton = byId('kiosk-pay');
const paymentStatus = byId('kiosk-payment-status');

function showNotice(message) { notice.textContent = message; }
paymentMethod.addEventListener('change', () => {
    paymentMethod.removeAttribute('aria-invalid');
    paymentMethod.removeAttribute('aria-describedby');
    showNotice('');
});
const categoryNav = document.querySelector('.kiosk-category-nav');
const stickyTools = document.querySelector('.kiosk-sticky-tools');
const stickyHeightSource = stickyTools || categoryNav;
if (stickyHeightSource) {
    const updateNavHeight = () => document.body.style.setProperty('--category-nav-height', `${stickyHeightSource.getBoundingClientRect().height}px`);
    new ResizeObserver(updateNavHeight).observe(stickyHeightSource);
    updateNavHeight();
}

const categoryDisclosure = document.querySelector('.kiosk-category-disclosure');
const categoryLinks = [...document.querySelectorAll('.kiosk-category-nav a')];
stickyTools?.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    if (categoryDisclosure) categoryDisclosure.open = false;
    byId(link.hash.slice(1))?.focus({ preventScroll: true });
});
categoryDisclosure?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !categoryDisclosure.open) return;
    event.preventDefault();
    categoryDisclosure.open = false;
    categoryDisclosure.querySelector('summary').focus();
});
categoryDisclosure?.addEventListener('focusout', event => {
    if (!categoryDisclosure.contains(event.relatedTarget)) categoryDisclosure.open = false;
});

const search = byId('menu-search');
const menuFocusTarget = search ?? byId('menu-heading');
const cards = [...document.querySelectorAll('.drink')];
const categories = [...document.querySelectorAll('.kiosk-menu-category')];
search?.addEventListener('input', () => {
    const query = search.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const card of cards) {
        const isMatch = [card.dataset.name, card.textContent].some(value => value.toLocaleLowerCase().includes(query));
        card.hidden = !isMatch;
        const menuItem = card.closest('.kiosk-menu-item');
        if (menuItem) menuItem.hidden = !isMatch;
        if (!card.hidden) matches++;
    }
    for (const category of categories) {
        category.hidden = !category.querySelector('.drink:not([hidden])');
    }
    for (const link of categoryLinks) {
        link.hidden = Boolean(byId(link.hash.slice(1))?.hidden);
    }
    byId('menu-results').textContent = matches === 0 ? 'No matching menu items.' :
        matches === 1 ? '1 menu item found.' : `${matches} menu items found.`;
});

const editor = byId('drink-editor');
const form = byId('drink-form');
const orderItemsScroll = document.querySelector('.order-items-scroll');
const toppingOptions = byId('topping-options');
const toppingInputs = [...toppingOptions.querySelectorAll('[name="topping"]')];
const wholeQuantity = { value: 1, max: 1000 };
const subsetQuantity = { value: 1, max: 1 };
const activeQuantity = () => form.elements.scope.value === 'some' ? subsetQuantity : wholeQuantity;
const editorError = byId('editor-error');
const undo = byId('undo-remove');
let draft, editorTrigger, editorFocusId;

const cartButton = (id, action = 'edit') =>
    document.querySelector(`#cart [data-line-id="${id}"][data-action="${action}"]`);

function openEditor(line, trigger) {
    if (placingOrder || checkoutAttempt) return;
    draft = line;
    editorTrigger = trigger;
    editorFocusId = null;
    form.reset();
    wholeQuantity.value = line.quantity;
    subsetQuantity.value = 1;
    subsetQuantity.max = line.quantity;
    byId('edit-scope').hidden = !line.lineId || line.quantity < 2;
    const currentStock = menuById.get(line.menuItemId);
    const available = line.customizationOptions;
    const sizeFieldset = byId('size-options');
    sizeFieldset.hidden = sizeFieldset.disabled = !drinkSizeOptions.some(value => available.includes(value));
    if (!sizeFieldset.disabled) {
        const selectedSize = line.customizations.find(value => drinkSizeOptions.includes(value));
        for (const input of form.querySelectorAll('[name="size"]')) input.disabled = Boolean(currentStock?.availableSizes && !currentStock.availableSizes.includes(input.value));
        form.elements.size.value = currentStock?.availableSizes?.includes(selectedSize) ? selectedSize : currentStock?.availableSizes?.[0] ?? selectedSize ?? drinkSizeOptions[0];
    }
    for (const input of toppingInputs) {
        input.closest('label').hidden = !available.includes(input.value);
        input.disabled = !available.includes(input.value) || Boolean(currentStock?.unavailableToppings?.includes(input.value));
        input.checked = line.customizations.includes(input.value);
    }
    toppingOptions.hidden = toppingInputs.every(input => input.disabled);
    for (const [name, options] of drinkLevels) {
        const fieldset = byId(`${name}-options`);
        fieldset.hidden = fieldset.disabled = !options.some(value => available.includes(value));
        const savedLevel = line.customizations.find(value => options.includes(value));
        if (savedLevel !== undefined) form.elements[name].value = savedLevel;
    }
    byId('editor-no-customizations').hidden = available.length > 0;
    byId('editor-title').textContent = `Customize ${line.name}`;
    byId('editor-price').textContent = money(line.basePriceCents);
    byId('save-drink').textContent = line.lineId ? 'Save changes' : 'Add to order';
    updateEditor();
    editor.showModal();
    (byId('edit-scope').hidden ? byId('drink-quantity-increase') : form.elements.scope[0]).focus();
}

function editorChoices() {
    const toppings = toppingInputs.filter(input => !input.disabled && input.checked).map(input => input.value);
    const size = byId('size-options').disabled ? [] : [form.elements.size.value];
    return [...toppings, ...drinkLevels.map(([name]) => form.elements[name].value), ...size]
        .filter(value => draft.customizationOptions.includes(value));
}

function updateEditor() {
    const stock = menuById.get(draft.menuItemId);
    for (const input of form.querySelectorAll('[name="size"]')) input.disabled = Boolean(stock?.availableSizes && !stock.availableSizes.includes(input.value));
    for (const input of toppingInputs) input.disabled = !draft.customizationOptions.includes(input.value) || Boolean(stock?.unavailableToppings?.includes(input.value));
    const subset = form.elements.scope.value === 'some';
    byId('whole-quantity').hidden = subset;
    byId('subset-quantity').hidden = !subset;
    const quantity = activeQuantity();
    byId('drink-quantity').textContent = wholeQuantity.value;
    byId('subset-count').textContent = subsetQuantity.value;
    byId('drink-quantity-decrease').disabled = wholeQuantity.value <= 1;
    byId('drink-quantity-increase').disabled = wholeQuantity.value >= wholeQuantity.max;
    byId('subset-count-decrease').disabled = subsetQuantity.value <= 1;
    byId('subset-count-increase').disabled = subsetQuantity.value >= subsetQuantity.max;
    byId('quantity-hint').textContent = '';
    byId('item-total').textContent = money(unitCents({ ...draft, customizations: editorChoices() }) * quantity.value);
    const sizeUnavailable = stock?.availableSizes && drinkSizeOptions.some(value => draft.customizationOptions.includes(value)) && !stock.availableSizes.includes(form.elements.size.value);
    const toppingUnavailable = toppingInputs.some(input => input.checked && input.disabled);
    byId('save-drink').disabled = stock?.available === false || sizeUnavailable || toppingUnavailable;
    editorError.textContent = byId('save-drink').disabled ? 'This size or topping is out of stock. Choose another option.' : '';
}

for (const [id, quantity, delta] of [
    ['drink-quantity-decrease', wholeQuantity, -1], ['drink-quantity-increase', wholeQuantity, 1],
    ['subset-count-decrease', subsetQuantity, -1], ['subset-count-increase', subsetQuantity, 1]
]) {
    byId(id).addEventListener('click', () => {
        quantity.value = Math.max(1, Math.min(quantity.max, quantity.value + delta));
        updateEditor();
    });
}
form.addEventListener('input', event => {
    if (event.target.name) updateEditor();
});
function closeEditor() {
    editor.close();
    (cartButton(editorFocusId) || (editorTrigger?.isConnected ? editorTrigger : menuFocusTarget)).focus();
    draft = null;
}
byId('cancel-drink').addEventListener('click', closeEditor);
editor.addEventListener('cancel', event => {
    event.preventDefault();
    closeEditor();
});
form.addEventListener('submit', event => {
    event.preventDefault();
    if (!draft || placingOrder || checkoutAttempt || byId('save-drink').disabled) return;
    const quantity = activeQuantity();
    const changes = { quantity: quantity.value, customizations: editorChoices() };
    const addingItem = !draft.lineId;
    const result = addingItem ? addLine(cart, { ...draft, ...changes }) :
        form.elements.scope.value === 'some' ? editSubset(cart, draft.lineId, changes.quantity, changes.customizations) :
        editWholeLine(cart, draft.lineId, changes);
    if (result.error === 'quantity') {
        editorError.textContent = byId('quantity-hint').textContent;
        return;
    }
    if (result.error) {
        editorError.textContent = 'Could not update this item. Close the editor and try again.';
        return;
    }
    cart = result.state;
    editorFocusId = draft.lineId ? result.lineId : null;
    renderCart(result.unchanged ? `Options for ${draft.name} are unchanged.` :
        draft.lineId ? `Updated ${draft.name}.` : `Added ${draft.name}.`);
    closeEditor();
    if (addingItem && orderItemsScroll) {
        const newestItem = byId('cart-items').lastElementChild;
        const visibleBottom = orderItemsScroll.getBoundingClientRect().top + orderItemsScroll.clientHeight;
        orderItemsScroll.scrollTop += newestItem.getBoundingClientRect().bottom - visibleBottom;
    }
});

for (const card of cards) {
    card.addEventListener('click', () => {
        const item = menuById.get(Number(card.dataset.id));
        const basePriceCents = parsePriceCents(item.basePrice);
        if (basePriceCents === null) {
            byId('cart-error').textContent = 'This item price is unavailable. Ask a staff member for help.';
            return;
        }
        openEditor({
            menuItemId: item.menuItemId, name: item.name, basePriceCents, quantity: 1,
            customizations: [], customizationOptions: item.customizationOptions, toppingPrices, levelOptions,
            sizeOptions: drinkSizeOptions.filter(value => item.customizationOptions.includes(value)), drinkSizePrices
        }, card);
    });
}

function renderCart(announcement) {
    const itemCount = cart.lines.reduce((sum, line) => sum + line.quantity, 0);
    const cartItems = byId('cart-items');
    cartItems.innerHTML = cart.lines.map((line, index) => {
        const name = escapeHtml(line.name);
        const context = `${name}, line ${index + 1}`;
        return `
            <div class="cart-line" role="listitem">
                <div>
                    <div class="line-name">${name}</div>
                    <div class="line-meta">${line.quantity} × ${money(unitCents(line))} · ${money(unitCents(line) * line.quantity)}</div>
                    <div class="line-custom">${escapeHtml(line.customizations.join(', '))}</div>
                    <div class="line-actions">
                        <button class="qty-btn" type="button" data-action="decrease" data-line-id="${line.lineId}" aria-label="Decrease quantity of ${context}"><span aria-hidden="true">−</span></button>
                        <span>${line.quantity}</span>
                        <button class="qty-btn" type="button" data-action="increase" data-line-id="${line.lineId}" aria-label="Increase quantity of ${context}"><span aria-hidden="true">+</span></button>
                        <button class="edit-drink" type="button" data-action="edit" data-line-id="${line.lineId}" aria-label="Edit ${context}">Edit</button>
                        <button class="edit-drink" type="button" data-action="remove" data-line-id="${line.lineId}" aria-label="Remove ${context}">Remove</button>
                    </div>
                </div>
            </div>`;
    }).join('');
    cartItems.hidden = cart.lines.length === 0;
    byId('cart-empty').hidden = !cartItems.hidden;
    window.rewardsWidget.updateSubtotal(getTotalCents(cart));
    byId('order-count').textContent = `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`;
    const mobileCount = byId('mobile-cart-count');
    if (mobileCount) mobileCount.textContent = itemCount;
    undo.hidden = !cart.lastRemovedLine;
    byId('submit').disabled = placingOrder || !cart.lines.length;
    byId('cart-error').textContent = '';
    if (announcement) byId('cart-status').textContent = announcement;
}

function renderKioskReview() {
    if (!isKiosk) return;
    byId('kiosk-review-items').innerHTML = cart.lines.map(line => `
        <div class="kiosk-review-line" role="listitem">
            <div><strong>${escapeHtml(line.name)}</strong><small>${line.quantity} x ${money(unitCents(line))}${line.customizations.length ? ` / ${escapeHtml(line.customizations.join(", "))}` : ""}</small></div>
            <strong>${money(unitCents(line) * line.quantity)}</strong>
        </div>`).join('');
    byId('kiosk-review-total').textContent = money(getTotalCents(cart) - window.rewardsWidget.discountCents);
}

byId('submit').addEventListener('click', () => {
    if (!isKiosk) return submitOrder();
    if (placingOrder || cart.lines.length === 0) return;
    renderKioskReview();
    reviewDialog.showModal();
    byId('kiosk-review-title').focus();
});
byId('kiosk-review-back')?.addEventListener('click', () => reviewDialog.close());
byId('kiosk-continue-payment')?.addEventListener('click', () => {
    reviewDialog.close();
    paymentDialog.showModal();
    byId('kiosk-payment-title').focus();
});
byId('kiosk-payment-back')?.addEventListener('click', () => {
    paymentDialog.close();
    reviewDialog.showModal();
    byId('kiosk-review-title').focus();
});
paymentChoices.forEach(choice => choice.addEventListener('change', () => {
    paymentMethod.value = choice.value;
    payButton.disabled = !paymentMethod.value || placingOrder;
    paymentStatus.textContent = `${choice.value} selected.`;
}));
payButton?.addEventListener('click', () => submitOrder());

byId('cart').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button || placingOrder || checkoutAttempt) return;
    const { lineId, action } = button.dataset;
    const index = cart.lines.findIndex(line => line.lineId === lineId);
    if (index < 0) return;
    const line = cart.lines[index];
    if (action === 'edit') return openEditor(line, button);
    const result = action === 'remove' ? removeLine(cart, lineId) :
        changeQuantity(cart, lineId, action === 'increase' ? 1 : -1);
    if (result.error) {
        byId('cart-error').textContent = 'Enter a quantity from 1 to 1000.';
        return;
    }
    cart = result.state;
    const updated = cart.lines.find(item => item.lineId === lineId);
    renderCart(updated ? `${line.name}: quantity ${updated.quantity}, subtotal ${money(unitCents(updated) * updated.quantity)}.` :
        `Removed ${line.name}.`);
    const next = cart.lines[Math.min(index, cart.lines.length - 1)];
    (updated ? cartButton(lineId, action) : next ? cartButton(next.lineId, action) : undo).focus();
});
undo.addEventListener('click', () => {
    if (placingOrder || checkoutAttempt || !cart.lastRemovedLine) return;
    const { line } = cart.lastRemovedLine;
    cart = undoRemove(cart).state;
    renderCart(`Restored ${line.name}.`);
    cartButton(line.lineId).focus();
});
window.addEventListener('rewards-change', () => {
    byId('total').textContent = money(getTotalCents(cart) - window.rewardsWidget.discountCents);
});

async function submitOrder() {
    if (placingOrder) return;
    if (cart.lines.length === 0) return showNotice('Tap an item to add it to the order.');
    if (!paymentMethod.value) {
        paymentMethod.setAttribute('aria-invalid', 'true');
        paymentMethod.setAttribute('aria-describedby', 'notice');
        showNotice('Choose a payment method to continue.');
        paymentMethod.focus();
        return;
    }
    paymentMethod.removeAttribute('aria-invalid');
    paymentMethod.removeAttribute('aria-describedby');
    const submitButton = document.getElementById('submit');
    placingOrder = true;
    document.querySelector('main').inert = true;
    submitButton.disabled = true;
    if (payButton) payButton.disabled = true;
    paymentChoices.forEach(choice => { choice.disabled = true; });
    showNotice('Submitting order…');
    try {
        const body = JSON.stringify({...buildOrderPayload(cart, paymentMethod.value), ...window.rewardsWidget.checkout});
        if (!checkoutAttempt) checkoutAttempt = { body, key: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}` };
        const response = await fetch('/orders', {
            method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': checkoutAttempt.key}, body: checkoutAttempt.body
        });
        const result = await response.json();
        if (!response.ok) {
            checkoutAttempt = null;
            if (response.status === 401) {
                window.rewardsWidget.reset({ forget: false });
                window.rewardsWidget.resume();
            }
            throw new Error(result.error || 'Could not submit the order.');
        }
        if (document.getElementById('receipt')) {
            const receiptLines = cart.lines.map(line => ({...line, customizations: [...line.customizations]}));
            document.getElementById('receipt-order-number').textContent = `#${result.orderId}`;
            document.getElementById('receipt-date').textContent = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date());
            document.getElementById('receipt-payment').textContent = result.paymentMethod;
            document.getElementById('receipt-total').textContent = money(parsePriceCents(result.total));
            const rewardReceipt = document.getElementById('receipt-rewards');
            rewardReceipt.hidden = !result.rewards;
            rewardReceipt.textContent = result.rewards ? `Rewards discount: $${result.discount}. Earned ${result.rewards.pointsEarned} points. Used ${result.rewards.pointsRedeemed} points. Balance: ${result.rewards.points}.` : '';
            document.getElementById('receipt-items').innerHTML = receiptLines.map(line => `
                <div class="receipt-line">
                    <div><strong>${escapeHtml(line.name)}</strong><small>${line.quantity} × ${money(unitCents(line))}${line.customizations.length ? ` · ${escapeHtml(line.customizations.join(', '))}` : ''}</small></div>
                    <span>${money(unitCents(line) * line.quantity)}</span>
                </div>`).join('');
            paymentDialog?.close();
            reviewDialog?.close();
            const receipt = document.getElementById('receipt');
            receipt.showModal();
            document.getElementById('receipt-title').focus();
        }
        checkoutAttempt = null;
        cart = { ...cart, lines: [], lastRemovedLine: null };
        window.dispatchEvent(new Event('order-completed'));
        window.rewardsWidget.reset({ afterCheckout: true, points: result.rewards?.points });
        paymentMethod.value = '';
        paymentChoices.forEach(choice => { choice.checked = false; choice.disabled = false; });
        paymentMethod.removeAttribute('aria-invalid');
        paymentMethod.removeAttribute('aria-describedby');
        renderCart();
        const delivery = result.rewards?.notifications;
        const rewardsNotice = result.rewards ? ` Earned ${result.rewards.pointsEarned} points. Balance: ${result.rewards.points}.${delivery?.email === 'queued' ? ' Rewards email queued.' : delivery?.email === 'failed' ? ' Points saved; rewards email could not be sent.' : ''}` : '';
        showNotice(`Order #${result.orderId} submitted. Total: $${result.total}. Payment: ${result.paymentMethod}.${rewardsNotice}`);
    } catch (error) {
        showNotice(checkoutAttempt ? 'The order status is uncertain. Tap Retry order to check the same order before making changes.' : error.message);
        if (paymentStatus) paymentStatus.textContent = checkoutAttempt ? 'The order status is uncertain. Retry the same order.' : error.message;
    } finally {
        placingOrder = false;
        document.querySelector('main').inert = false;
        document.querySelectorAll('main button:not(#submit), main input, main select, main details').forEach(control => control.inert = Boolean(checkoutAttempt));
        submitButton.textContent = checkoutAttempt ? 'Retry order' : submitLabel;
        submitButton.disabled = cart.lines.length === 0;
        if (payButton) {
            payButton.textContent = checkoutAttempt ? 'Retry order' : 'Pay';
            payButton.disabled = !paymentMethod.value || Boolean(placingOrder);
            paymentChoices.forEach(choice => { choice.disabled = Boolean(checkoutAttempt); });
        }
    }
}

document.getElementById('print-receipt')?.addEventListener('click', () => window.print());
document.getElementById('new-order')?.addEventListener('click', () => {
    document.getElementById('receipt').close();
    menuFocusTarget.focus();
});

renderCart();

// Refresh other tabs/devices without resetting carts, search, or customization dialogs.
let refreshingStock = false;
async function refreshStock() {
    if (refreshingStock || document.hidden) return;
    refreshingStock = true;
    try {
        const response = await fetch('/api/stock', { cache: 'no-store' });
        if (!response.ok) return;
        for (const item of await response.json()) {
            const menuItem = menuById.get(item.menuItemId);
            if (menuItem) Object.assign(menuItem, item);
            const card = cards.find(card => Number(card.dataset.id) === item.menuItemId);
            if (!card) continue;
            card.disabled = !item.available;
            let status = card.querySelector('.drink-stock-status');
            if (!item.available && !status) {
                status = document.createElement('span'); status.className = 'drink-stock-status';
                status.textContent = 'Sold out'; card.append(status);
            }
            if (item.available) status?.remove();
            if (item.available && !card.querySelector('.drink-add-icon')) {
                const icon = document.createElement('span');
                icon.className = 'drink-add-icon'; icon.setAttribute('aria-hidden', 'true');
                icon.textContent = '+'; card.append(icon);
            }
            card.querySelector('.drink-add-icon')?.toggleAttribute('hidden', !item.available);
            if (draft?.menuItemId === item.menuItemId && editor.open) updateEditor();
        }
    } catch { /* Checkout still validates stock if a refresh fails. */ }
    finally { refreshingStock = false; }
}
window.addEventListener('order-completed', refreshStock);
window.addEventListener('focus', refreshStock);
document.addEventListener('visibilitychange', refreshStock);
setInterval(refreshStock, 5000);
