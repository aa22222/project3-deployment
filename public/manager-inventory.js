const rows = [...document.querySelectorAll('.inventory-row')];
const lowStockCount = document.getElementById('low-stock-count');
const updateLowStockCount = () => {
    lowStockCount.textContent = rows.filter(row => Number(row.dataset.savedQuantity) <= Number(row.dataset.reorderLevel)).length;
};
document.getElementById('inventory-search').addEventListener('input', event => {
    const search = event.target.value.trim().toLowerCase();
    rows.forEach(row => row.hidden = !row.querySelector('label').textContent.toLowerCase().includes(search));
    if (rows.length) document.getElementById('inventory-message').textContent = rows.some(row => !row.hidden) ? '' : 'No matching inventory items.';
});
rows.forEach(row => {
    const button = row.querySelector('button'), input = row.querySelector('input');
    const feedback = row.querySelector('.inventory-feedback'), error = row.querySelector('.inventory-error');
    const name = row.querySelector('label').textContent;
    function clearFeedback() {
        error.textContent = feedback.textContent = '';
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
    }
    function invalidQuantity() {
        error.textContent = `Enter a total for ${name} from 0 to 9999999999.99 with at most six decimal places.`;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);
        if (row.contains(document.activeElement)) input.focus();
    }
    input.addEventListener('input', clearFeedback);
    row.addEventListener('submit', async event => {
        event.preventDefault();
        if (input.readOnly) return;
        clearFeedback();
        if (!input.validity.valid) return invalidQuantity();
        const quantity = input.valueAsNumber;
        button.setAttribute('aria-disabled', 'true');
        input.readOnly = true;
        feedback.textContent = `Saving ${name} stock…`;
        try {
            const response = await fetch(`/api/inventory/${row.dataset.id}`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ quantity, version: row.dataset.stockVersion })
            });
            if (response.status === 400) {
                feedback.textContent = '';
                invalidQuantity();
                return;
            }
            if (response.status === 409) {
                error.textContent = 'Stock changed. Refresh inventory before saving.';
                feedback.textContent = '';
                return;
            }
            if (!response.ok) throw new Error('Inventory save failed');
            const result = await response.json();
            input.value = row.dataset.savedQuantity = result.quantity_in_stock;
            row.dataset.stockVersion = result.stock_version;
            const saved = Number(result.quantity_in_stock), isLow = saved <= Number(row.dataset.reorderLevel);
            row.querySelector('[data-stock-status]').textContent = saved <= 0 ? 'Out of stock' : (isLow ? 'At reorder point' : 'In stock');
            updateLowStockCount();
            feedback.textContent = `Saved ${name} stock.`;
        } catch {
            feedback.textContent = '';
            error.textContent = `Could not save ${name} stock. Check the total and try again.`;
        } finally {
            button.removeAttribute('aria-disabled');
            input.readOnly = false;
        }
    });
});

let refreshing = false;
async function refreshInventory(discardEdits = false) {
    if (refreshing || document.hidden) return;
    refreshing = true;
    try {
        const response = await fetch('/api/inventory', { cache: 'no-store' });
        if (!response.ok) throw new Error('Refresh failed');
        const items = await response.json();
        for (const item of items) {
            const row = rows.find(row => row.dataset.id === String(item.inventory_item_id));
            if (!row) continue;
            const input = row.querySelector('input');
            if (input.readOnly) continue;
            if (!discardEdits && Number(input.value) !== Number(row.dataset.savedQuantity)) {
                if (String(item.stock_version) !== row.dataset.stockVersion) row.querySelector('.inventory-error').textContent = 'Stock changed. Refresh inventory before saving.';
                continue;
            }
            input.value = row.dataset.savedQuantity = item.quantity_in_stock;
            row.dataset.stockVersion = item.stock_version;
            const quantity = Number(item.quantity_in_stock);
            row.querySelector('[data-stock-status]').textContent = quantity <= 0 ? 'Out of stock' : quantity <= Number(item.reorder_level) ? 'At reorder point' : 'In stock';
            if (discardEdits) row.querySelectorAll('.inventory-feedback').forEach(el => el.textContent = '');
        }
        lowStockCount.textContent = items.filter(item => Number(item.quantity_in_stock) <= Number(item.reorder_level)).length;
        document.getElementById('inventory-message').textContent = '';
    } catch {
        document.getElementById('inventory-message').textContent = 'Inventory could not refresh. Displayed quantities may be outdated.';
    } finally { refreshing = false; }
}
document.querySelector('.inventory-toolbar').addEventListener('submit', event => {
    event.preventDefault(); refreshInventory(true);
});
window.addEventListener('focus', () => refreshInventory());
document.addEventListener('visibilitychange', () => refreshInventory());
setInterval(refreshInventory, 5000);
