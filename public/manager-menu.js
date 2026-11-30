const menuRows = [...document.querySelectorAll('#manager-menu-list .menu-edit-row')];
const menuSearch = document.getElementById('manager-menu-search');
function filterMenu() {
    const search = menuSearch.value.trim().toLowerCase();
    menuRows.forEach(row => {
        row.hidden = !row.elements.name.value.toLowerCase().includes(search);
    });
    if (menuRows.length) {
        document.getElementById('manager-menu-message').textContent = menuRows.some(row => !row.hidden) ? '' : 'No matching menu items.';
    }
}
menuSearch.addEventListener('input', filterMenu);

async function requestMenuChange(path, method, body) {
    const response = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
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

menuRows.forEach(row => {
    const feedback = row.querySelector('.menu-edit-feedback');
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
        const controls = [...row.querySelectorAll('input, select, button')];
        controls.forEach(control => { control.disabled = true; });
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
            feedback.textContent = 'Saved';
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            controls.forEach(control => { control.disabled = false; });
        }
    });
});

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
