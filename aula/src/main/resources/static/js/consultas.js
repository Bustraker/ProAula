document.addEventListener('DOMContentLoaded', function () {
    const busItems = Array.from(document.querySelectorAll('#base > .bus-card'));
    const searchInput = document.getElementById('searchInput');
    const routeFilter = document.getElementById('routeFilter');
    const clearButton = document.getElementById('clearButton');
    const emptyClearButton = document.getElementById('emptyClearButton');
    const verifiedFilterBtn = document.getElementById('verifiedFilterBtn');
    const toggleExpandAll = document.getElementById('toggleExpandAll');
    const toggleCards = document.getElementById('toggleCards');
    const toggleTable = document.getElementById('toggleTable');
    const filterForm = document.getElementById('busFilterForm');
    const base = document.getElementById('base');
    const tableContainer = document.getElementById('busTableContainer');
    const tableBody = document.querySelector('#busTable tbody');
    const visibleCount = document.getElementById('visibleCount');
    const visibleCountLabel = document.getElementById('visibleCountLabel');
    const resultsMessage = document.getElementById('resultsMessage');
    const noResults = document.getElementById('noResults');
    const authenticated = document.body.classList.contains('bus-directory-page--authenticated');

    if (!searchInput || !routeFilter || !base || !tableContainer || !tableBody) {
        return;
    }

    if (filterForm) {
        filterForm.addEventListener('submit', function (event) {
            event.preventDefault();
        });
    }

    let listView = false;
    let onlyVerified = false;
    let allExpanded = false;

    function normalize(value) {
        return (value || '')
            .toLocaleLowerCase('es')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
    }

    const busEntries = busItems.map((item) => {
        const neighborhoods = Array.from(item.querySelectorAll('.barrios li'))
            .map((neighborhood) => neighborhood.textContent.trim())
            .filter(Boolean);
        const neighborhoodsText = neighborhoods.join(', ');
        return {
            item,
            route: item.dataset.ruta || '',
            verified: item.dataset.verificada === 'true',
            neighborhoodsText,
            searchableText: normalize([
                item.dataset.placa,
                item.dataset.ruta,
                item.dataset.conductor,
                item.dataset.modelo,
                item.dataset.color,
                neighborhoods.join(' ')
            ].join(' '))
        };
    });

    function buildRouteOptions() {
        const routes = [...new Set(busItems
            .map((item) => item.dataset.ruta.trim())
            .filter(Boolean))]
            .sort((first, second) => first.localeCompare(second, 'es'));

        const fragment = document.createDocumentFragment();
        routes.forEach((route) => {
            const option = document.createElement('option');
            option.value = route;
            option.textContent = route;
            fragment.appendChild(option);
        });
        routeFilter.appendChild(fragment);
    }

    function matchesFilter(entry, query, selectedRoute) {
        return (!query || entry.searchableText.includes(query))
            && (!selectedRoute || entry.route === selectedRoute)
            && (!onlyVerified || entry.verified);
    }

    function appendCell(row, value) {
        const cell = document.createElement('td');
        cell.textContent = value || '—';
        row.appendChild(cell);
    }

    function appendStatusCell(row, verified) {
        const cell = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = `bus-status-pill ${verified ? 'is-verified' : 'is-pending'}`;
        const icon = document.createElement('i');
        icon.className = verified ? 'fas fa-circle-check' : 'fas fa-clock';
        icon.setAttribute('aria-hidden', 'true');
        badge.append(icon, document.createTextNode(verified ? 'Verificada' : 'Pendiente'));
        cell.appendChild(badge);
        row.appendChild(cell);
    }

    function renderTable(entries) {
        const fragment = document.createDocumentFragment();
        entries.forEach(({ item, neighborhoodsText }) => {
            const row = document.createElement('tr');

            if (authenticated) {
                appendCell(row, `#${item.dataset.id}`);
                appendCell(row, item.dataset.placa || 'Placa no registrada');
                appendCell(row, item.dataset.ruta || 'Sin ruta asignada');
                appendCell(row, item.dataset.conductor || 'Sin asignar');
                appendCell(row, item.dataset.modelo || 'No registrado');
                appendCell(row, item.dataset.color || 'No registrado');
                appendCell(row, neighborhoodsText || 'Sin barrios registrados');
                appendCell(row, item.dataset.hora || 'No registrada');
                appendStatusCell(row, item.dataset.verificada === 'true');
            } else {
                appendCell(row, item.dataset.ruta || 'Ruta sin nombre');
                appendCell(row, neighborhoodsText || 'Sin barrios registrados');
            }
            fragment.appendChild(row);
        });
        tableBody.replaceChildren(fragment);
    }

    function updateViewControls() {
        base.classList.toggle('is-list', listView);
        base.hidden = listView;
        tableContainer.hidden = !listView;
        toggleCards.classList.toggle('is-active', !listView);
        toggleTable.classList.toggle('is-active', listView);
        toggleCards.setAttribute('aria-pressed', String(!listView));
        toggleTable.setAttribute('aria-pressed', String(listView));
        if (toggleExpandAll) {
            toggleExpandAll.hidden = listView;
        }
    }

    function setCardOpen(item, open) {
        const trigger = item.querySelector('.bus-card-trigger');
        const details = item.querySelector('.bus-card-details');
        if (!trigger || !details) return;
        item.classList.toggle('is-open', open);
        trigger.setAttribute('aria-expanded', String(open));
        details.setAttribute('aria-hidden', String(!open));
    }

    function applyFilter() {
        const query = normalize(searchInput.value);
        const selectedRoute = routeFilter.value;
        const matchingEntries = [];
        const queryActive = Boolean(query || selectedRoute || onlyVerified);

        busEntries.forEach((entry) => {
            const visible = matchesFilter(entry, query, selectedRoute);
            entry.item.hidden = !visible;
            if (visible) {
                matchingEntries.push(entry);
            }
        });

        visibleCount.textContent = String(matchingEntries.length);
        visibleCountLabel.textContent = matchingEntries.length === 1 ? 'unidad' : 'unidades';
        resultsMessage.textContent = queryActive
            ? `Mostrando ${matchingEntries.length} de ${busItems.length} unidades`
            : 'Mostrando todas las unidades';
        noResults.hidden = busItems.length === 0 || matchingEntries.length > 0;

        if (listView) {
            renderTable(matchingEntries);
        }
    }

    function resetFilters() {
        searchInput.value = '';
        routeFilter.value = '';
        if (onlyVerified && verifiedFilterBtn) {
            onlyVerified = false;
            verifiedFilterBtn.classList.remove('is-active');
            verifiedFilterBtn.setAttribute('aria-pressed', 'false');
        }
        applyFilter();
        searchInput.focus();
    }

    busItems.forEach((item) => {
        const trigger = item.querySelector('.bus-card-trigger');
        const details = item.querySelector('.bus-card-details');
        if (!trigger || !details) {
            return;
        }

        trigger.addEventListener('click', () => {
            setCardOpen(item, !item.classList.contains('is-open'));
        });
    });

    if (verifiedFilterBtn) {
        verifiedFilterBtn.addEventListener('click', () => {
            onlyVerified = !onlyVerified;
            verifiedFilterBtn.classList.toggle('is-active', onlyVerified);
            verifiedFilterBtn.setAttribute('aria-pressed', String(onlyVerified));
            applyFilter();
        });
    }

    if (toggleExpandAll) {
        const expandIcon = toggleExpandAll.querySelector('i');
        const expandLabel = toggleExpandAll.querySelector('span');
        toggleExpandAll.addEventListener('click', () => {
            allExpanded = !allExpanded;
            busItems.forEach((item) => {
                if (!item.hidden) setCardOpen(item, allExpanded);
            });
            toggleExpandAll.classList.toggle('is-active', allExpanded);
            toggleExpandAll.setAttribute('aria-pressed', String(allExpanded));
            if (expandIcon) {
                expandIcon.className = allExpanded ? 'fas fa-angles-up' : 'fas fa-angles-down';
            }
            if (expandLabel) {
                expandLabel.textContent = allExpanded ? 'Contraer detalles' : 'Expandir detalles';
            }
        });
    }

    if (clearButton) {
        clearButton.addEventListener('click', resetFilters);
    }
    if (emptyClearButton) {
        emptyClearButton.addEventListener('click', resetFilters);
    }

    searchInput.addEventListener('input', applyFilter);
    routeFilter.addEventListener('change', applyFilter);

    toggleCards.addEventListener('click', () => {
        listView = false;
        updateViewControls();
        applyFilter();
    });

    toggleTable.addEventListener('click', () => {
        listView = true;
        updateViewControls();
        applyFilter();
    });

    document.addEventListener('keydown', (event) => {
        const target = event.target;
        const isTyping = target instanceof HTMLElement
            && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));

        if (event.key === '/' && !isTyping) {
            event.preventDefault();
            searchInput.focus();
        } else if (event.key === 'Escape' && target === searchInput && searchInput.value) {
            resetFilters();
        }
    });

    buildRouteOptions();
    updateViewControls();
    applyFilter();
});
