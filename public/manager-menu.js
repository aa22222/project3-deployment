const menuRows = [...document.querySelectorAll('#manager-menu-list .menu-edit-row')];
const menuSearch = document.getElementById('manager-menu-search');
function filterMenu() {
    const search = menuSearch.value.trim().toLowerCase();
    menuRows.forEach(row => {
        row.hidden = !row.elements.name.value.toLowerCase().includes(search);
    });
    if (document.getElementById('add-menu-item')) {
        document.getElementById('manager-menu-message').textContent = !menuRows.length ? 'No menu items found.' :
            menuRows.some(row => !row.hidden) ? '' : 'No matching menu items.';
    }
}
menuSearch.addEventListener('input', filterMenu);

async function requestMenuChange(path, method, body) {
    const response = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: method === 'GET' ? AbortSignal.timeout(15000) : undefined
    });
    if (response.status === 204) return;
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not save the change.');
    return result;
}

function selectSavedSection(select, sectionId) {
    const saved = String(sectionId);
    select.dataset.savedSection = saved;
    for (const option of select.options) option.defaultSelected = option.value === saved;
    select.value = saved;
}

function initializeMenuRow(row) {
    const feedback = row.querySelector('.menu-edit-feedback');
    const remove = row.querySelector('[data-delete-menu-item]');
    const controls = [...row.querySelectorAll('input, select, button')];
    const setPending = pending => controls.forEach(control => { control.disabled = pending; });
    const recipeButton = row.querySelector('[data-edit-recipe]');
    recipeButton.addEventListener('click', () => editRecipe(row));
    const updateDeleteLabel = () => {
        remove.setAttribute('aria-label', `Delete ${row.elements.name.defaultValue}`);
        recipeButton.setAttribute('aria-label', `View or edit recipe for ${row.elements.name.defaultValue}`);
    };
    updateDeleteLabel();
    row.addEventListener('input', () => { feedback.textContent = 'Unsaved changes'; });
    row.addEventListener('reset', () => { feedback.textContent = ''; });
    row.addEventListener('submit', async event => {
        event.preventDefault();
        const name = row.elements.name;
        const price = row.elements.price;
        const isSeasonal = row.elements.isSeasonal;
        const section = row.elements.sectionId;
        if (!name.value.trim()) {
            feedback.textContent = 'Enter an item name.';
            name.focus();
            return;
        }
        const submit = row.querySelector('[type="submit"]');
        if (submit.disabled) return;
        setPending(true);
        feedback.textContent = 'Saving...';
        try {
            const item = await requestMenuChange(`/api/menu/${row.dataset.id}`, 'PATCH', {
                name: name.value.trim(),
                price: price.valueAsNumber,
                isSeasonal: isSeasonal.checked,
                sectionId: Number(section.value)
            });
            name.value = name.defaultValue = item.item_name;
            price.value = price.defaultValue = Number(item.current_price).toFixed(2);
            isSeasonal.checked = isSeasonal.defaultChecked = item.is_seasonal;
            selectSavedSection(section, item.section_id);
            updateDeleteLabel();
            feedback.textContent = 'Saved';
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            setPending(false);
        }
    });
    remove.addEventListener('click', async () => {
        const name = row.elements.name.defaultValue;
        if (remove.disabled || !window.confirm(`Delete “${name}” from the menu? Past orders will still include it.`)) return;
        setPending(true);
        feedback.textContent = 'Deleting…';
        try {
            await requestMenuChange(`/api/menu/${row.dataset.id}`, 'DELETE');
            const restoreFocus = document.activeElement === document.body || row.contains(document.activeElement);
            menuRows.splice(menuRows.indexOf(row), 1);
            row.remove();
            document.getElementById('manager-menu-count').textContent = menuRows.length;
            filterMenu();
            document.getElementById('menu-item-status').textContent = `Deleted ${name}.`;
            if (restoreFocus) menuSearch.focus();
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            if (row.isConnected) {
                setPending(false);
                if (document.activeElement === document.body) remove.focus();
            }
        }
    });
}
menuRows.forEach(initializeMenuRow);

function initializeSectionEditor(form) {
    const { section: picker, name, description, displayOrder } = form.elements;
    const save = form.querySelector('[type="submit"]');
    const remove = form.querySelector('[data-delete-section]');
    const feedback = form.querySelector('.menu-edit-feedback');
    const sections = new Map([...picker.options].filter(option => option.value).map(option => [
        option.value, {
            section_id: Number(option.value),
            name: option.textContent,
            description: option.dataset.description,
            display_order: Number(option.dataset.order)
        }
    ]));

    function showSection() {
        const current = sections.get(picker.value);
        const lastOrder = Math.max(0, ...[...sections.values()].map(section => section.display_order));
        name.value = current?.name || '';
        description.value = current?.description || '';
        displayOrder.value = current?.display_order ?? Math.min(lastOrder + 1, 2147483647);
        save.textContent = current ? 'Save section' : 'Add section';
        remove.hidden = !current;
    }

    function updateSectionChoices(activeId) {
        const sorted = [...sections.values()].sort((a, b) => a.display_order - b.display_order || a.section_id - b.section_id);
        picker.replaceChildren(new Option('New section', ''), ...sorted.map(section => new Option(section.name, section.section_id)));
        picker.value = activeId;
        for (const row of menuRows) {
            const select = row.elements.sectionId;
            const previous = select.value;
            const saved = select.dataset.savedSection;
            select.replaceChildren(...sorted.map(section => new Option(section.name, section.section_id, String(section.section_id) === saved)));
            select.value = sections.has(previous) ? previous : saved;
            if (previous && !sections.has(previous)) {
                row.querySelector('.menu-edit-feedback').textContent = 'The selected section was deleted. Choose another section.';
            }
        }
        updateAddItemSections(sorted);
        showSection();
    }

    function setPending(pending) {
        for (const field of [picker, name, description, displayOrder, save, remove]) field.disabled = pending;
    }

    picker.addEventListener('change', () => {
        feedback.textContent = '';
        showSection();
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (save.disabled) return;
        if (!name.value.trim()) {
            feedback.textContent = 'Enter a section name.';
            name.focus();
            return;
        }
        const id = picker.value;
        const body = { name: name.value, description: description.value, displayOrder: displayOrder.valueAsNumber };
        setPending(true);
        feedback.textContent = 'Saving section…';
        try {
            const section = await requestMenuChange(id ? `/api/menu/sections/${id}` : '/api/menu/sections', id ? 'PATCH' : 'POST', body);
            const savedId = String(section.section_id);
            sections.set(savedId, section);
            updateSectionChoices(savedId);
            feedback.textContent = `Saved ${section.name}.`;
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            setPending(false);
            if (document.activeElement === document.body) save.focus();
        }
    });
    remove.addEventListener('click', async () => {
        const current = sections.get(picker.value);
        if (remove.disabled || !current || !window.confirm(`Delete the section “${current.name}”?`)) return;
        const id = picker.value;
        setPending(true);
        feedback.textContent = 'Deleting section…';
        try {
            await requestMenuChange(`/api/menu/sections/${id}`, 'DELETE');
            sections.delete(id);
            updateSectionChoices('');
            feedback.textContent = `Deleted ${current.name}.`;
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            setPending(false);
            if (document.activeElement === document.body) (remove.hidden ? picker : remove).focus();
        }
    });
    showSection();
}

const sectionEditor = document.getElementById('menu-section-editor');
if (sectionEditor) initializeSectionEditor(sectionEditor);

const addItemButton = document.getElementById('add-menu-item');
const addItemDialog = document.getElementById('add-item-dialog');
const addItemForm = document.getElementById('add-item-form');
const ingredientTemplate = document.getElementById('add-item-ingredient-template');
const addItemSection = addItemForm?.elements.sectionId;
const canChooseIngredients = Boolean(ingredientTemplate?.content.querySelector('option[value]:not([value=""])'));

function updateAddItemSections(sections) {
    if (!addItemSection) return;
    const previous = addItemSection.value;
    addItemSection.replaceChildren(new Option('Choose a section', ''),
        ...sections.map(section => new Option(section.name, section.section_id)));
    addItemSection.value = sections.some(section => String(section.section_id) === previous) ? previous : '';
    addItemButton.disabled = !sections.length || !canChooseIngredients;
    document.getElementById('add-item-availability').textContent = !canChooseIngredients
        ? 'Add inventory before creating a menu item.'
        : sections.length ? '' : 'Add a section before creating a menu item.';
}

function insertCreatedItem(item) {
    const row = document.getElementById('new-menu-row-template').content.firstElementChild.cloneNode(true);
    row.dataset.id = item.menu_item_id;
    const { name, price, sectionId, isSeasonal } = row.elements;
    name.value = name.defaultValue = item.item_name;
    price.value = price.defaultValue = Number(item.current_price).toFixed(2);
    isSeasonal.checked = isSeasonal.defaultChecked = item.is_seasonal;
    sectionId.replaceChildren(...[...addItemSection.options].filter(option => option.value)
        .map(option => new Option(option.textContent, option.value)));
    selectSavedSection(sectionId, item.section_id);
    initializeMenuRow(row);
    const nextIndex = menuRows.findIndex(existing => existing.elements.name.defaultValue.localeCompare(item.item_name) > 0);
    const position = nextIndex < 0 ? menuRows.length : nextIndex;
    document.getElementById('manager-menu-list').insertBefore(row, menuRows[position] || null);
    menuRows.splice(position, 0, row);
    document.getElementById('manager-menu-count').textContent = menuRows.length;
    if (!item.item_name.toLowerCase().includes(menuSearch.value.trim().toLowerCase())) menuSearch.value = '';
    filterMenu();
    document.getElementById('menu-item-status').textContent = `Added ${item.item_name}.`;
}

function initializeAddItemDialog() {
    const ingredients = document.getElementById('add-item-ingredients');
    const addIngredient = document.getElementById('add-recipe-ingredient');
    const fields = document.getElementById('add-item-fields');
    const error = document.getElementById('add-item-error');
    const save = addItemForm.querySelector('[type="submit"]');
    const cancel = document.getElementById('cancel-add-item');
    let pending = false, target = null, opener = addItemButton;

    function syncRemoveButtons() {
        const buttons = ingredients.querySelectorAll('[data-remove-ingredient]');
        for (const button of buttons) button.hidden = buttons.length === 1;
    }
    function appendIngredient(ingredient) {
        const row = ingredientTemplate.content.firstElementChild.cloneNode(true);
        if (ingredient) {
            row.querySelector('[data-inventory-id]').value = ingredient.inventoryItemId;
            row.querySelector('[data-inventory-quantity]').value = ingredient.quantity;
        }
        ingredients.append(row);
        syncRemoveButtons();
        return row.querySelector('[data-inventory-id]');
    }

    addIngredient.addEventListener('click', () => appendIngredient().focus());
    ingredients.addEventListener('click', event => {
        const button = event.target.closest('[data-remove-ingredient]');
        if (!button || ingredients.childElementCount < 2 || pending) return;
        const row = button.closest('.add-item-ingredient');
        const sibling = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        syncRemoveButtons();
        error.textContent = '';
        sibling.querySelector('[data-inventory-id]').focus();
    });
    async function openDialog(existing = null) {
        if (pending || addItemDialog.open) return;
        target = existing;
        opener = existing ? existing.querySelector('[data-edit-recipe]') : addItemButton;
        addItemForm.reset();
        ingredients.replaceChildren();
        for (const label of addItemForm.querySelectorAll('[data-item-details]')) {
            label.hidden = Boolean(existing);
            label.querySelector('input, select').disabled = Boolean(existing);
        }
        const title = document.getElementById('add-item-title');
        title.textContent = existing ? `Recipe — ${existing.elements.name.defaultValue}` : 'Add menu item';
        save.textContent = existing ? 'Save recipe' : 'Save item';
        save.disabled = false;
        fields.disabled = false;
        error.textContent = '';
        addItemDialog.showModal();
        if (!existing) { appendIngredient().focus(); return; }
        pending = true;
        fields.disabled = save.disabled = true;
        error.textContent = 'Loading recipe…';
        try {
            const recipe = await requestMenuChange(`/api/menu/${existing.dataset.id}/recipe`, 'GET');
            recipe.ingredients.forEach(appendIngredient);
            if (!recipe.ingredients.length) appendIngredient();
            fields.disabled = save.disabled = false;
            error.textContent = '';
            ingredients.querySelector('select').focus();
        } catch (failure) { error.textContent = failure.message; }
        finally { pending = false; }
    }
    addItemButton.addEventListener('click', () => openDialog());
    addItemDialog.addEventListener('close', () => (opener.isConnected && !opener.disabled ? opener : menuSearch).focus());
    addItemDialog.addEventListener('cancel', event => {
        if (pending) event.preventDefault();
    });
    cancel.addEventListener('click', () => {
        if (!pending) addItemDialog.close();
    });
    addItemForm.addEventListener('input', () => { error.textContent = ''; });
    addItemForm.addEventListener('submit', async event => {
        event.preventDefault();
        if (pending) return;
        const { name, price, sectionId, isSeasonal } = addItemForm.elements;
        if (!target && !name.value.trim()) {
            error.textContent = 'Enter an item name.';
            name.focus();
            return;
        }
        const recipe = [];
        const selected = new Set();
        for (const row of ingredients.children) {
            const select = row.querySelector('[data-inventory-id]');
            const inventoryItemId = Number(select.value);
            if (selected.has(inventoryItemId)) {
                error.textContent = 'Choose each inventory ingredient only once.';
                select.focus();
                return;
            }
            selected.add(inventoryItemId);
            recipe.push({ inventoryItemId, quantity: row.querySelector('[data-inventory-quantity]').valueAsNumber });
        }
        const body = {
            name: name.value.trim(), price: price.valueAsNumber, sectionId: Number(sectionId.value),
            isSeasonal: isSeasonal.checked, ingredients: recipe
        };
        pending = true;
        save.focus();
        fields.disabled = true;
        save.setAttribute('aria-disabled', 'true');
        cancel.setAttribute('aria-disabled', 'true');
        save.textContent = 'Saving…';
        error.textContent = '';
        try {
            if (target) {
                await requestMenuChange(`/api/menu/${target.dataset.id}/recipe`, 'PATCH', { ingredients: recipe });
                target.querySelector('.menu-edit-feedback').textContent = 'Recipe saved. Item details are saved separately.';
                document.getElementById('menu-item-status').textContent = `Saved recipe for ${target.elements.name.defaultValue}.`;
            } else {
                const item = await requestMenuChange('/api/menu', 'POST', body);
                insertCreatedItem(item);
            }
            addItemDialog.close();
        } catch (failure) {
            error.textContent = failure.message;
        } finally {
            pending = false;
            fields.disabled = false;
            save.removeAttribute('aria-disabled');
            cancel.removeAttribute('aria-disabled');
            save.textContent = target ? 'Save recipe' : 'Save item';
        }
    });
    return row => openDialog(row);
}
const editRecipe = addItemDialog ? initializeAddItemDialog() : () => {};
