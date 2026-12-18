document.addEventListener('DOMContentLoaded', function () {
    const searchInput = document.getElementById('historySearchInput');
    const filterButtons = Array.from(document.querySelectorAll('[data-history-filter]'));
    const timelineItems = Array.from(document.querySelectorAll('.history-timeline-item'));
    const visibleCountEl = document.getElementById('historyVisibleCount');
    const noMatchBox = document.getElementById('historyNoMatch');
    const dockButtons = Array.from(document.querySelectorAll('[data-history-scene-filter]'));
    const hudLabel = document.getElementById('historySceneHudLabel');
    const heroStage = document.getElementById('historyHeroStage');
    const sceneStatusText = document.getElementById('historySceneStatusText');

    let activeStatus = 'all';

    function normalizeText(value) {
        return String(value || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
    }

    function applyHistoryFilters() {
        const query = normalizeText(searchInput?.value);
        let visibleCount = 0;

        timelineItems.forEach((item) => {
            const text = normalizeText(item.textContent);
            const itemStatus = normalizeText(item.dataset.tripStatus);
            const matchesStatus = activeStatus === 'all' || itemStatus.includes(activeStatus);
            const matchesQuery = !query || text.includes(query);
            const show = matchesStatus && matchesQuery;
            item.hidden = !show;
            if (show) {
                visibleCount += 1;
            }
        });

        if (visibleCountEl) {
            visibleCountEl.textContent = `${visibleCount} en vista`;
        }
        if (noMatchBox && timelineItems.length > 0) {
            noMatchBox.hidden = visibleCount > 0;
        }
    }

    function setFilter(status) {
        activeStatus = status;
        if (heroStage) {
            heroStage.setAttribute('data-scene-filter', status);
        }
        filterButtons.forEach((btn) => {
            const active = btn.dataset.historyFilter === status;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        dockButtons.forEach((btn) => {
            const active = btn.dataset.historySceneFilter === status;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        const labels = {
            all: { hud: 'Bitácora · Todos los trayectos', svg: 'PASE COMPLETO' },
            completado: { hud: 'Bitácora · Viajes completados', svg: 'COMPLETADOS' },
            pendiente: { hud: 'Bitácora · Recorridos pendientes', svg: 'EN CURSO' },
            cancelado: { hud: 'Bitácora · Registros cancelados', svg: 'ANULADOS' }
        };
        if (hudLabel) {
            hudLabel.textContent = (labels[status] || labels.all).hud;
        }
        if (sceneStatusText) {
            sceneStatusText.textContent = (labels[status] || labels.all).svg;
        }
        applyHistoryFilters();
    }

    filterButtons.forEach((btn) => {
        btn.addEventListener('click', () => setFilter(btn.dataset.historyFilter || 'all'));
    });

    dockButtons.forEach((btn) => {
        btn.addEventListener('click', () => setFilter(btn.dataset.historySceneFilter || 'all'));
    });

    if (searchInput) {
        searchInput.addEventListener('input', applyHistoryFilters);
    }
});
