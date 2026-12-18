function updateDashboardDate() {
    const date = document.getElementById('dashboardDate');
    if (!date) return;

    const now = new Date();
    date.textContent = new Intl.DateTimeFormat('es-CO', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    }).format(now);
    date.dateTime = now.toISOString();
}

function animateDashboardNumber(element) {
    if (element.dataset.counted === 'true') return;

    const target = Number(element.textContent.trim());
    if (!Number.isFinite(target) || target < 0) return;

    element.dataset.counted = 'true';
    const duration = 1100;
    const startTime = performance.now();

    function updateNumber(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const easedProgress = 1 - Math.pow(1 - progress, 4);
        element.textContent = Math.round(target * easedProgress).toLocaleString('es-CO');

        if (progress < 1) {
            requestAnimationFrame(updateNumber);
        }
    }

    requestAnimationFrame(updateNumber);
}

function initializeDashboardMotion(root = document) {
    const motionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const revealElements = root.querySelectorAll(
        '.dashboard-welcome, .stat-card, .card, .activity-item, .quick-action'
    );

    revealElements.forEach((element, index) => {
        element.classList.add('dashboard-reveal');
        element.style.setProperty('--reveal-order', index % 8);
    });

    if (motionReduced || !('IntersectionObserver' in window)) {
        revealElements.forEach(element => element.classList.add('is-visible'));
        root.querySelectorAll('.stat-info h3').forEach(element => {
            element.dataset.counted = 'true';
        });
        return;
    }

    const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;

            entry.target.classList.add('is-visible');
            const value = entry.target.querySelector('.stat-info h3');
            if (value) animateDashboardNumber(value);
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.16, rootMargin: '0px 0px -24px 0px' });

    revealElements.forEach(element => revealObserver.observe(element));

    root.querySelectorAll('.stat-card').forEach(card => {
        let tiltFrame = 0;
        let lastEvent = null;

        card.addEventListener('pointermove', event => {
            if (event.pointerType !== 'mouse') return;
            lastEvent = { x: event.clientX, y: event.clientY };
            if (tiltFrame) return;

            tiltFrame = window.requestAnimationFrame(() => {
                tiltFrame = 0;
                if (!lastEvent) return;
                const bounds = card.getBoundingClientRect();
                if (!bounds.width || !bounds.height) return;
                const x = (lastEvent.x - bounds.left) / bounds.width;
                const y = (lastEvent.y - bounds.top) / bounds.height;
                card.style.setProperty('--pointer-x', `${x * 100}%`);
                card.style.setProperty('--pointer-y', `${y * 100}%`);
                card.style.setProperty('--tilt-x', `${(x - 0.5) * 3}deg`);
                card.style.setProperty('--tilt-y', `${(0.5 - y) * 3}deg`);
            });
        });

        card.addEventListener('pointerleave', () => {
            lastEvent = null;
            if (tiltFrame) {
                window.cancelAnimationFrame(tiltFrame);
                tiltFrame = 0;
            }
            card.style.setProperty('--tilt-x', '0deg');
            card.style.setProperty('--tilt-y', '0deg');
        });
    });
}

async function refreshDashboard(button, status) {
    const statusLabel = status.querySelector('.refresh-status-label');
    const statusIcon = status.querySelector('i');
    const buttonLabel = button.querySelector('span');
    const buttonIcon = button.querySelector('i');
    const loadingTarget = document.querySelector('.content-wrapper');
    const loadingBlock = window.ProjectLoading && loadingTarget
        ? window.ProjectLoading.start(loadingTarget, 'Actualizando el resumen operativo…', {
            progressive: true,
            hints: [
                'Estamos consultando los indicadores de flota, rutas e incidentes.',
                'El panel se organizará automáticamente en cuanto lleguen los datos.',
                'Puedes seguir explorando las demás secciones sin esperar.'
            ]
        })
        : null;
    button.disabled = true;
    button.classList.add('is-loading');
    button.setAttribute('aria-busy', 'true');
    if (buttonLabel) buttonLabel.textContent = 'Actualizando…';
    if (buttonIcon) buttonIcon.className = 'fas fa-circle-notch fa-spin';
    status.classList.remove('is-error');
    status.classList.add('is-loading');
    statusLabel.textContent = 'Actualizando indicadores…';
    statusIcon.className = 'fas fa-circle-notch';

    const abortController = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = abortController ? window.setTimeout(() => abortController.abort(), 10000) : null;
    try {
        const fetchOptions = {
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            cache: 'no-store'
        };
        if (abortController) fetchOptions.signal = abortController.signal;
        const response = await fetch(window.location.href, fetchOptions);
        if (timeoutId) window.clearTimeout(timeoutId);
        if (!response.ok) {
            throw new Error(`La solicitud terminó con estado ${response.status}`);
        }

        const html = await response.text();
        const refreshedDocument = new DOMParser().parseFromString(html, 'text/html');
        const refreshedContent = refreshedDocument.querySelector('.content-wrapper');
        const currentContent = document.querySelector('.content-wrapper');
        if (!refreshedContent || !currentContent) {
            throw new Error('No se encontró el contenido del panel para actualizar');
        }

        currentContent.replaceWith(refreshedContent);
        updateDashboardDate();
        initializeDashboardMotion(refreshedContent);
        statusLabel.textContent = 'Al día';
        statusIcon.className = 'fas fa-check-circle';
    } catch (error) {
        console.error('Error al actualizar el dashboard:', error);
        status.classList.add('is-error');
        statusLabel.textContent = error && error.name === 'AbortError'
            ? 'Tiempo de espera agotado'
            : 'No se pudo actualizar';
        statusIcon.className = 'fas fa-exclamation-circle';
    } finally {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (loadingBlock) loadingBlock.stop();
        status.classList.remove('is-loading');
        button.classList.remove('is-loading');
        button.removeAttribute('aria-busy');
        if (buttonLabel) buttonLabel.textContent = 'Actualizar';
        if (buttonIcon) buttonIcon.className = 'fas fa-sync-alt';
        button.disabled = false;
    }
}

window.addEventListener('DOMContentLoaded', function() {
    updateDashboardDate();
    initializeDashboardMotion();

    const refreshBtn = document.getElementById('refreshDashboardBtn');
    const status = document.getElementById('refreshStatus');
    if (refreshBtn && status) {
        refreshBtn.addEventListener('click', () => refreshDashboard(refreshBtn, status));
    }
});
