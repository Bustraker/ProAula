(function initializeProjectLoading() {
    if (!document.documentElement.dataset.btFormConfirmBound) {
        document.documentElement.dataset.btFormConfirmBound = 'true';
        document.addEventListener('submit', function(event) {
            const form = event.target;
            if (form && form.dataset && form.dataset.confirm) {
                if (!window.confirm(form.dataset.confirm)) {
                    event.preventDefault();
                }
            }
        });
    }
    const activeLoads = new WeakMap();
    const SVG_NS = 'http://www.w3.org/2000/svg';
    let progressIndicator;
    let blockTemplate;
    const defaultHints = [
        'Estamos preparando la información para que puedas consultarla sin contratiempos.',
        'Los datos aparecerán automáticamente aquí en cuanto terminen de procesarse.',
        'Gracias por tu paciencia; la vista sigue respondiendo con normalidad.'
    ];
    const reducedMotionQuery = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    function isMotionReduced() {
        return Boolean(
            (reducedMotionQuery && reducedMotionQuery.matches)
            || document.documentElement.classList.contains('accessibility-reduced-motion')
        );
    }

    function getBlockTemplate() {
        if (blockTemplate) return blockTemplate;

        const block = document.createElement('div');
        block.className = 'app-loading-block';
        block.setAttribute('role', 'status');
        block.setAttribute('aria-live', 'polite');

        const visual = document.createElement('span');
        visual.className = 'app-loading-block__visual';
        visual.setAttribute('aria-hidden', 'true');

        const ring = document.createElement('span');
        ring.className = 'app-loading-block__ring';

        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'app-loading-block__emblem');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.innerHTML =
            '<rect x="5" y="4.5" width="14" height="12.5" rx="3.5" stroke="currentColor" stroke-width="1.8"/>' +
            '<path d="M5 9.5h14M8.5 13.5h.01M15.5 13.5h.01M7.5 17v1.8M16.5 17v1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
        visual.append(ring, svg);

        const content = document.createElement('span');
        content.className = 'app-loading-block__content';

        const header = document.createElement('span');
        header.className = 'app-loading-block__header';
        const label = document.createElement('span');
        label.className = 'app-loading-block__label';
        const badge = document.createElement('span');
        badge.className = 'app-loading-block__badge';
        badge.textContent = 'En curso';
        header.append(label, badge);

        const meter = document.createElement('span');
        meter.className = 'app-loading-block__meter';
        meter.setAttribute('aria-hidden', 'true');
        const meterFill = document.createElement('span');
        meterFill.className = 'app-loading-block__meter-fill';
        meter.appendChild(meterFill);

        const skeleton = document.createElement('span');
        skeleton.className = 'app-loading-block__skeleton';
        skeleton.setAttribute('aria-hidden', 'true');
        for (let index = 0; index < 2; index += 1) {
            const line = document.createElement('span');
            line.className = 'app-loading-block__line app-loading-block__line--' + (index + 1);
            skeleton.appendChild(line);
        }

        const note = document.createElement('span');
        note.className = 'app-loading-block__note';

        content.append(header, meter, skeleton, note);
        block.append(visual, content);
        blockTemplate = block;
        return blockTemplate;
    }

    function createLoadingBlock(message, compact, hints, tableColspan, detail) {
        const contentBlock = getBlockTemplate().cloneNode(true);
        if (compact) {
            contentBlock.classList.add('app-loading-block--compact');
        }

        const label = contentBlock.querySelector('.app-loading-block__label');
        const note = contentBlock.querySelector('.app-loading-block__note');
        label.textContent = message;

        const initialNote = typeof detail === 'string' && detail.trim()
            ? detail.trim()
            : Array.isArray(hints) && hints.length
                ? String(hints[0])
                : '';
        if (initialNote) {
            note.textContent = initialNote;
        } else {
            note.hidden = true;
        }

        if (tableColspan > 0) {
            contentBlock.classList.add('app-loading-block--table');
            const row = document.createElement('tr');
            row.className = 'app-loading-table-row';
            const cell = document.createElement('td');
            cell.colSpan = tableColspan;
            cell.appendChild(contentBlock);
            row.appendChild(cell);
            return { wrapper: row, card: contentBlock, label: label, note: note, badge: contentBlock.querySelector('.app-loading-block__badge') };
        }

        return { wrapper: contentBlock, card: contentBlock, label: label, note: note, badge: contentBlock.querySelector('.app-loading-block__badge') };
    }

    function resolveTarget(target) {
        const resolved = typeof target === 'string'
            ? document.querySelector(target)
            : target;
        if (!(resolved instanceof HTMLElement)) {
            throw new TypeError('ProjectLoading.start requiere un selector válido o un elemento HTML.');
        }
        return resolved;
    }

    function start(target, message, options) {
        const region = resolveTarget(target || document.querySelector('main') || document.body);
        const labelText = typeof message === 'string' && message.trim()
            ? message.trim()
            : 'Cargando información…';
        const settings = options || {};
        const hints = Array.isArray(settings.hints) && settings.hints.length
            ? settings.hints.map(String)
            : defaultHints;
        let state = activeLoads.get(region);

        if (!state) {
            const created = createLoadingBlock(
                labelText,
                settings.compact === true,
                hints,
                settings.tableColspan,
                settings.detail
            );
            state = {
                count: 0,
                startedAt: Date.now(),
                previousAriaBusy: region.getAttribute('aria-busy'),
                block: created.wrapper,
                card: created.card,
                labelEl: created.label,
                noteEl: created.note,
                badgeEl: created.badge,
                hintIndex: 0,
                observer: null,
                pendingNodes: [],
                enterFrame: 0,
                showTimer: null,
                elapsedTimer: null,
                hintTimer: null
            };
            region.setAttribute('aria-busy', 'true');
            state.block.style.visibility = 'hidden';
            region.appendChild(state.block);
            activeLoads.set(region, state);

            const delayMs = Number.isFinite(settings.delay) ? Math.max(0, settings.delay) : 120;
            state.showTimer = window.setTimeout(function () {
                state.block.style.visibility = '';
                state.card.classList.add('app-loading-block--visible');
            }, delayMs);

            if (settings.compact !== true) {
                state.elapsedTimer = window.setInterval(function () {
                    if (!state.card.isConnected || !state.badgeEl) return;
                    const seconds = Math.floor((Date.now() - state.startedAt) / 1000);
                    if (seconds >= 5) {
                        state.card.classList.add('app-loading-block--slow');
                        state.badgeEl.textContent = 'Un momento más · ' + seconds + ' s';
                    } else if (seconds >= 2) {
                        state.badgeEl.textContent = 'Procesando · ' + seconds + ' s';
                    }
                }, 1000);
            }

            if (hints.length > 1 && settings.compact !== true && state.noteEl) {
                state.hintTimer = window.setInterval(function () {
                    if (!state.card.isConnected) return;
                    state.hintIndex = (state.hintIndex + 1) % hints.length;
                    state.noteEl.textContent = hints[state.hintIndex];
                    state.noteEl.hidden = false;
                    if (!isMotionReduced()) {
                        state.card.classList.remove('app-loading-block--hint-change');
                        window.requestAnimationFrame(function () {
                            if (state.card.isConnected) {
                                state.card.classList.add('app-loading-block--hint-change');
                            }
                        });
                    }
                }, 3800);
            }
        }
        state.count += 1;

        if (settings.progressive === true && !state.observer && !isMotionReduced() && typeof MutationObserver !== 'undefined') {
            const flushPendingNodes = function () {
                state.enterFrame = 0;
                const batch = state.pendingNodes.splice(0, 12);
                state.pendingNodes.length = 0;
                if (!batch.length) return;

                batch.forEach(function (node, index) {
                    if (!node.isConnected) return;
                    node.style.setProperty('--app-loading-enter-delay', (index * 26) + 'ms');
                    node.classList.add('app-loading-enter');
                });

                window.setTimeout(function () {
                    batch.forEach(function (node) {
                        node.classList.remove('app-loading-enter');
                        node.style.removeProperty('--app-loading-enter-delay');
                    });
                }, 650);
            };

            state.observer = new MutationObserver(function (records) {
                for (let r = 0; r < records.length; r += 1) {
                    const added = records[r].addedNodes;
                    for (let a = 0; a < added.length; a += 1) {
                        const node = added[a];
                        if (node instanceof HTMLElement && !state.block.contains(node) && state.pendingNodes.length < 12) {
                            state.pendingNodes.push(node);
                        }
                    }
                    if (state.pendingNodes.length >= 12) break;
                }
                if (state.pendingNodes.length && !state.enterFrame) {
                    state.enterFrame = window.requestAnimationFrame(flushPendingNodes);
                }
            });
            state.observer.observe(region, { childList: true, subtree: true });
        }

        let released = false;
        return {
            update: function (nextMessage, nextDetail) {
                if (released || !state.card.isConnected) return;
                if (typeof nextMessage === 'string' && nextMessage.trim() && state.labelEl) {
                    state.labelEl.textContent = nextMessage.trim();
                }
                if (typeof nextDetail === 'string' && nextDetail.trim() && state.noteEl) {
                    state.noteEl.textContent = nextDetail.trim();
                    state.noteEl.hidden = false;
                }
            },
            stop: function () {
                if (released) {
                    return;
                }
                released = true;
                state.count -= 1;
                if (state.count > 0) {
                    return;
                }
                if (state.observer) {
                    state.observer.disconnect();
                }
                if (state.enterFrame) {
                    window.cancelAnimationFrame(state.enterFrame);
                }
                window.clearTimeout(state.showTimer);
                window.clearInterval(state.elapsedTimer);
                window.clearInterval(state.hintTimer);
                state.block.remove();
                if (state.previousAriaBusy === null) {
                    region.removeAttribute('aria-busy');
                } else {
                    region.setAttribute('aria-busy', state.previousAriaBusy);
                }
                activeLoads.delete(region);
            }
        };
    }

    function track(target, operation, message, options) {
        const loading = start(target, message, options);
        let result;
        try {
            result = typeof operation === 'function' ? operation() : operation;
        } catch (error) {
            loading.stop();
            throw error;
        }
        return Promise.resolve(result).finally(loading.stop);
    }

    function showNavigationProgress() {
        if (!progressIndicator) {
            progressIndicator = document.createElement('div');
            progressIndicator.className = 'app-loading-progress';
            progressIndicator.setAttribute('aria-hidden', 'true');
            document.body.appendChild(progressIndicator);
        }
        progressIndicator.classList.add('is-active');
    }

    window.addEventListener('pageshow', function () {
        if (progressIndicator) {
            progressIndicator.classList.remove('is-active');
        }
    });

    window.ProjectLoading = Object.freeze({ start: start, track: track });

    let activeInteractionTarget = null;
    let interactionTimeout;

    function rememberInteractiveAction(event) {
        const origin = event.target instanceof Element ? event.target : null;
        const action = origin && origin.closest('button, [role="button"], form');
        if (!action || action.dataset.loading === 'false'
            || action.closest('[data-loading-skip]')) {
            if (activeInteractionTarget) {
                activeInteractionTarget = null;
                window.clearTimeout(interactionTimeout);
            }
            return;
        }
        if (event.type === 'change' && !action.closest('[data-loading-target]')) {
            if (activeInteractionTarget) {
                activeInteractionTarget = null;
                window.clearTimeout(interactionTimeout);
            }
            return;
        }
        activeInteractionTarget = action;
        window.clearTimeout(interactionTimeout);
        interactionTimeout = window.setTimeout(function () {
            activeInteractionTarget = null;
        }, 0);
    }

    ['click', 'submit', 'change'].forEach(function (eventName) {
        document.addEventListener(eventName, rememberInteractiveAction, true);
    });

    function resolveInteractionRegion(source) {
        const targetOwner = source.closest('[data-loading-target]');
        if (targetOwner) {
            const target = document.querySelector(targetOwner.dataset.loadingTarget);
            return target instanceof HTMLElement ? target : null;
        }
        const markedRegion = source.closest('[data-loading-region]');
        if (markedRegion) {
            return markedRegion;
        }
        if (source instanceof HTMLFormElement) {
            return source;
        }
        return source.closest('form, article, li, section, .card, .panel-card')
            || source.parentElement;
    }

    const nativeFetch = window.fetch;
    if (nativeFetch) {
        window.fetch = function () {
            const source = activeInteractionTarget;
            const region = source ? resolveInteractionRegion(source) : null;
            if (!region) {
                return nativeFetch.apply(this, arguments);
            }

            const loading = start(
                region,
                region.dataset.loadingMessage || 'Actualizando información…',
                { progressive: true }
            );
            try {
                return nativeFetch.apply(this, arguments).finally(loading.stop);
            } catch (error) {
                loading.stop();
                throw error;
            }
        };
    }

    document.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey
            || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        const origin = event.target instanceof Element ? event.target : null;
        const link = origin && origin.closest('a[href]');
        if (!link || link.hasAttribute('download')
            || (link.target && link.target.toLowerCase() !== '_self')
            || link.dataset.loading === 'false' || link.closest('[data-loading-skip]')) {
            return;
        }
        const destination = new URL(link.href, window.location.href);
        if (!['http:', 'https:'].includes(destination.protocol)
            || destination.origin !== window.location.origin
            || (destination.pathname === window.location.pathname
                && destination.search === window.location.search)) {
            return;
        }
        if (destination.href !== window.location.href) {
            window.setTimeout(function () {
                if (!event.defaultPrevented) {
                    showNavigationProgress();
                }
            }, 0);
        }
    });

    document.addEventListener('submit', function (event) {
        const form = event.target;
        if (event.defaultPrevented || !(form instanceof HTMLFormElement)
            || (form.target && form.target.toLowerCase() !== '_self')
            || form.dataset.loading === 'false' || form.hasAttribute('data-loading-skip')) {
            return;
        }
        const loading = start(form, form.dataset.loadingMessage || 'Enviando solicitud…', {
            compact: true,
            delay: 0
        });
        showNavigationProgress();
        window.addEventListener('pagehide', loading.stop, { once: true });
        window.addEventListener('pageshow', function onPageShow() {
            loading.stop();
            window.removeEventListener('pageshow', onPageShow);
        });
    });

    function markPageReady() {
        document.body.dataset.appReady = 'true';
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', markPageReady, { once: true });
        window.addEventListener('load', markPageReady, { once: true });
    } else {
        markPageReady();
    }
})();

document.addEventListener('DOMContentLoaded', function () {
    const root = document.documentElement;
    const baseRootFontSize = Number.parseFloat(window.getComputedStyle(root).fontSize) || 16;
    const textScales = [80, 90, 100, 110, 125, 150, 175, 200];
    const readingSpacingValues = [100, 125, 150];
    const panelThemes = ['auto', 'light', 'dark'];
    const userDensities = ['compact', 'comfortable', 'spacious'];
    const adminChartPalettes = ['operations', 'colorblind', 'high-contrast'];
    const adminTableDensities = ['compact', 'comfortable', 'spacious'];
    const globalPreferenceKey = 'bustraker.accessibility.global';
    const preferenceKeys = {
        global: globalPreferenceKey,
        user: 'bustraker.accessibility.user',
        admin: 'bustraker.accessibility.admin',
        public: 'bustraker.accessibility.public'
    };
    const defaults = {
        panelTheme: 'auto',
        userDensity: 'comfortable',
        adminChartPalette: 'operations',
        adminTableDensity: 'comfortable',
        reduceTransparency: false,
        textScale: 100,
        readingSpacing: 100,
        highContrast: false,
        readableText: false,
        underlineLinks: false,
        reducedMotion: false,
        enhancedFocus: false,
        largeTargets: false,
        visualAlerts: false,
        readingGuide: false,
        speechRate: 1,
        voiceURI: ''
    };
    const toggleKeys = [
        'reduceTransparency',
        'highContrast',
        'readableText',
        'underlineLinks',
        'reducedMotion',
        'enhancedFocus',
        'largeTargets',
        'visualAlerts',
        'readingGuide'
    ];
    let storageAvailable = true;

    function resolveScope() {
        const explicitScope = document.body.dataset.accessibilityScope;
        if (Object.prototype.hasOwnProperty.call(preferenceKeys, explicitScope)) {
            return explicitScope;
        }

        const path = window.location.pathname.replace(/\/+$/, '') || '/';
        const adminRoutes = [
            '/admin-login', '/index_2', '/reportes', '/gestionar-usuarios', '/editar-usuario',
            '/eliminar-usuario', '/actualizar-usuario', '/rutas/admin',
            '/registro-buses', '/actualizarbuses', '/eliminarbuses',
            '/actualizar-bus', '/eliminar-buses', '/editar-ruta',
            '/eliminar-ruta', '/mensajes_contacto', '/contacto/mensajes',
            '/eliminar_mensaje', '/incidentes/panel'
        ];
        if (document.querySelector('.admin-sidebar')
            || path.startsWith('/admin/')
            || adminRoutes.some(function (route) {
                return path === route || path.startsWith(route + '/');
            })) {
            return 'admin';
        }

        const userRoutes = [
            '/dashboard', '/index_3', '/perfil', '/viajar', '/historial',
            '/consultas', '/rutas', '/ruta', '/buses', '/usuario',
            '/incidentes', '/contacto_usuario', '/perfil-usuario'
        ];
        if (userRoutes.some(function (route) {
            return path === route || path.startsWith(route + '/');
        })) {
            return 'user';
        }
        return 'public';
    }

    const scope = resolveScope();
    if (!document.body.dataset.accessibilityScope) {
        document.body.dataset.accessibilityScope = scope;
    }
    const authenticatedUser = scope === 'admin'
        ? null
        : document.querySelector('[data-accessibility-user]');
    const directUserIdentity = authenticatedUser
        ? authenticatedUser.getAttribute('data-accessibility-user')
        : '';
    const identitySessionKey = 'bustraker.accessibility.session-user';
    let userIdentity = '';
    if (scope !== 'admin') {
        try {
            userIdentity = directUserIdentity
                || window.sessionStorage.getItem(identitySessionKey)
                || '';
            if (directUserIdentity) {
                window.sessionStorage.setItem(identitySessionKey, directUserIdentity);
            }
        } catch (error) {
            userIdentity = directUserIdentity || '';
            console.warn('No se pudo conservar la identidad de accesibilidad en esta sesión:', error);
        }
    }

    document.querySelectorAll('form[action$="/logout"]').forEach(function (form) {
        form.addEventListener('submit', function (event) {
            if (event.defaultPrevented) {
                return;
            }
            try {
                window.sessionStorage.removeItem(identitySessionKey);
            } catch (error) {
                console.warn('No se pudo limpiar la identidad de accesibilidad al cerrar sesión:', error);
            }
        });
    });

    function resolveAccountPreferenceKey(key) {
        return userIdentity ? key + '.' + encodeURIComponent(userIdentity) : key;
    }

    function resolvePreferenceKey() {
        if (scope === 'global') {
            return resolveAccountPreferenceKey(globalPreferenceKey);
        }
        if (scope !== 'user' || !userIdentity) {
            return preferenceKeys[scope];
        }

        const accountKey = resolveAccountPreferenceKey(preferenceKeys.user);
        const migrationKey = 'bustraker.accessibility.user.migration-complete';
        try {
            if (window.localStorage.getItem(migrationKey) !== 'true') {
                const accountPreferences = window.localStorage.getItem(accountKey);
                const legacyPreferences = window.localStorage.getItem(preferenceKeys.user);
                if (accountPreferences === null && legacyPreferences) {
                    try {
                        const parsed = JSON.parse(legacyPreferences);
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            window.localStorage.setItem(accountKey, legacyPreferences);
                        }
                    } catch (error) {
                        console.warn('No se pudieron migrar las preferencias locales antiguas:', error);
                    }
                }
                window.localStorage.setItem(migrationKey, 'true');
            }
        } catch (error) {
            storageAvailable = false;
            console.warn('No se pudieron preparar las preferencias locales de la cuenta:', error);
        }
        return accountKey;
    }

    const preferenceKey = resolvePreferenceKey();

    function readStoredPreferences(key) {
        try {
            const serialized = window.localStorage.getItem(key);
            if (!serialized) {
                return {};
            }
            const saved = JSON.parse(serialized);
            return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
        } catch (error) {
            storageAvailable = false;
            console.warn('No se pudieron leer las preferencias de accesibilidad:', error);
            return {};
        }
    }

    function normalizePreferences(saved, baseline) {
        const normalized = { ...baseline };
        Object.keys(defaults).forEach(function (key) {
            if (Object.prototype.hasOwnProperty.call(saved, key)) {
                normalized[key] = saved[key];
            }
        });

        const scale = Number(normalized.textScale);
        normalized.textScale = textScales.includes(scale) ? scale : baseline.textScale;
        const spacing = Number(normalized.readingSpacing);
        normalized.readingSpacing = readingSpacingValues.includes(spacing) ? spacing : baseline.readingSpacing;
        normalized.panelTheme = panelThemes.includes(normalized.panelTheme)
            ? normalized.panelTheme
            : baseline.panelTheme;
        normalized.userDensity = userDensities.includes(normalized.userDensity)
            ? normalized.userDensity
            : baseline.userDensity;
        normalized.adminChartPalette = adminChartPalettes.includes(normalized.adminChartPalette)
            ? normalized.adminChartPalette
            : baseline.adminChartPalette;
        normalized.adminTableDensity = adminTableDensities.includes(normalized.adminTableDensity)
            ? normalized.adminTableDensity
            : baseline.adminTableDensity;
        const rate = Number(normalized.speechRate);
        normalized.speechRate = Number.isFinite(rate)
            ? Math.min(1.4, Math.max(0.7, rate))
            : baseline.speechRate;
        toggleKeys.forEach(function (key) {
            normalized[key] = typeof normalized[key] === 'boolean'
                ? normalized[key]
                : baseline[key];
        });
        normalized.voiceURI = typeof normalized.voiceURI === 'string'
            ? normalized.voiceURI
            : baseline.voiceURI;
        return normalized;
    }

    function normalizeOverrides(saved) {
        const overrides = {};
        if (scope === 'user' && panelThemes.includes(saved.panelTheme)) {
            overrides.panelTheme = saved.panelTheme;
        }
        if (scope === 'user' && userDensities.includes(saved.userDensity)) {
            overrides.userDensity = saved.userDensity;
        }
        if (scope === 'admin' && adminChartPalettes.includes(saved.adminChartPalette)) {
            overrides.adminChartPalette = saved.adminChartPalette;
        }
        if (scope === 'admin' && adminTableDensities.includes(saved.adminTableDensity)) {
            overrides.adminTableDensity = saved.adminTableDensity;
        }
        if (textScales.includes(Number(saved.textScale))) {
            overrides.textScale = Number(saved.textScale);
        }
        if (readingSpacingValues.includes(Number(saved.readingSpacing))) {
            overrides.readingSpacing = Number(saved.readingSpacing);
        }
        toggleKeys.forEach(function (key) {
            if (key === 'reduceTransparency' && scope !== 'user') {
                return;
            }
            if (typeof saved[key] === 'boolean') {
                overrides[key] = saved[key];
            }
        });
        const rate = Number(saved.speechRate);
        if (Number.isFinite(rate)) {
            overrides.speechRate = Math.min(1.4, Math.max(0.7, rate));
        }
        if (typeof saved.voiceURI === 'string') {
            overrides.voiceURI = saved.voiceURI;
        }
        return overrides;
    }

    const accountGlobalPreferenceKey = scope === 'admin'
        ? null
        : resolveAccountPreferenceKey(globalPreferenceKey);
    const globalPreferences = normalizePreferences(
        accountGlobalPreferenceKey ? readStoredPreferences(accountGlobalPreferenceKey) : {},
        defaults
    );
    const localOverrides = scope === 'global'
        ? {}
        : normalizeOverrides(readStoredPreferences(preferenceKey));
    const preferences = scope === 'global'
        ? { ...globalPreferences }
        : normalizePreferences(localOverrides, globalPreferences);
    const controls = document.querySelector('.accessibility-controls');
    const triggers = document.querySelectorAll('[data-accessibility-trigger]');
    const status = document.getElementById('accessibilityControlsStatus');
    const scopeCopy = {
        global: {
            eyebrow: 'CONFIGURACIÓN GENERAL',
            title: 'Configuración general',
            description: userIdentity
                ? 'Ajusta Bustraker a tu manera. Tus cambios no afectan al área administrativa.'
                : 'Ajusta Bustraker a tu manera.',
            reset: 'Restablecer mis ajustes',
            opened: userIdentity
                ? 'Estás editando tus preferencias generales de accesibilidad.'
                : 'Estás editando preferencias de este navegador.',
            saved: userIdentity
                ? 'Se guardó en este navegador para tu cuenta.'
                : 'Se guardó en este navegador.'
        },
        user: {
            eyebrow: 'PREFERENCIAS PERSONALES',
            title: 'Tu panel, a tu manera',
            description: 'Tus ajustes se guardan en este navegador y no cambian la configuración general.',
            reset: 'Restablecer ajustes del panel',
            opened: 'Preferencias locales de tu panel.',
            saved: 'Guardado automáticamente para tu panel.'
        },
        admin: {
            eyebrow: 'PANEL DE ADMINISTRACIÓN',
            title: 'Preferencias del panel',
            description: 'Personaliza lectura, gráficas y tablas. Se guardan en este navegador y solo afectan el área administrativa.',
            reset: 'Restablecer preferencias de administración',
            opened: 'Estás editando las preferencias locales del panel de administración.',
            saved: 'Se guardó en este navegador para el área administrativa.'
        },
        public: {
            eyebrow: 'PREFERENCIAS LOCALES',
            title: 'Accesibilidad',
            description: 'Estas preferencias se aplican a las páginas públicas. La configuración general de la portada se conserva.',
            reset: 'Restablecer preferencias locales',
            opened: 'Estás editando preferencias locales de las páginas públicas.',
            saved: 'Se guardó en las preferencias locales.'
        }
    }[scope];

    if (controls) {
        controls.dataset.preferenceScope = scope;
        const scopeEyebrow = document.getElementById('accessibilityControlsScope');
        const title = document.getElementById('accessibilityControlsTitle');
        const description = document.getElementById('accessibilityControlsDescription');
        const resetAll = document.getElementById('accessibilityResetAll');
        if (scopeEyebrow) scopeEyebrow.textContent = scopeCopy.eyebrow;
        if (title) title.textContent = scopeCopy.title;
        if (description) description.textContent = scopeCopy.description;
        if (resetAll) resetAll.textContent = scopeCopy.reset;
    }

    let activeTrigger = null;
    let stopSpeechReading = function () {};
    const readingGuide = document.createElement('div');
    readingGuide.className = 'accessibility-reading-guide';
    readingGuide.setAttribute('aria-hidden', 'true');
    document.body.appendChild(readingGuide);

    function announce(message) {
        if (status) {
            status.textContent = message;
        }
    }

    let saveFeedbackTimer = 0;
    let preferenceTransitionTimer = 0;

    function flashSaveBadge() {
        const badge = document.getElementById('accessibilitySaveBadge');
        const badgeText = document.getElementById('accessibilitySaveBadgeText');
        if (!badge || (scope !== 'user' && scope !== 'global' && scope !== 'admin')) {
            return;
        }
        badge.classList.add('is-saving');
        if (badgeText) {
            badgeText.textContent = storageAvailable ? 'Guardado' : 'Solo visita';
        }
        window.clearTimeout(saveFeedbackTimer);
        saveFeedbackTimer = window.setTimeout(function () {
            badge.classList.remove('is-saving');
            if (badgeText) {
                badgeText.textContent = !storageAvailable
                    ? 'Sin guardado local'
                    : scope === 'admin'
                        ? 'Admin · local'
                        : (userIdentity ? 'Cuenta · local' : 'Este navegador');
            }
        }, 1600);
    }

    function savePreferences() {
        try {
            const toSave = scope === 'global' ? preferences : localOverrides;
            window.localStorage.setItem(preferenceKey, JSON.stringify(toSave));
            storageAvailable = true;
            flashSaveBadge();
        } catch (error) {
            storageAvailable = false;
            console.warn('No se pudieron guardar las preferencias de accesibilidad:', error);
        }
    }

    function updatePreference(key, value) {
        preferences[key] = value;
        if (scope === 'global') {
            globalPreferences[key] = value;
        } else {
            localOverrides[key] = value;
        }
    }

    function updatePreferences(values) {
        Object.keys(values).forEach(function (key) {
            updatePreference(key, values[key]);
        });
    }

    function getActivePreferencesCount() {
        return (scope === 'user' && preferences.panelTheme !== defaults.panelTheme ? 1 : 0)
            + (scope === 'user' && preferences.userDensity !== defaults.userDensity ? 1 : 0)
            + (scope === 'admin' && preferences.adminChartPalette !== defaults.adminChartPalette ? 1 : 0)
            + (scope === 'admin' && preferences.adminTableDensity !== defaults.adminTableDensity ? 1 : 0)
            + (preferences.textScale !== defaults.textScale ? 1 : 0)
            + (preferences.readingSpacing !== defaults.readingSpacing ? 1 : 0)
            + toggleKeys.filter(function (key) {
                return (key !== 'reduceTransparency' || scope === 'user') && preferences[key];
            }).length
            + (preferences.speechRate !== defaults.speechRate ? 1 : 0)
            + (preferences.voiceURI ? 1 : 0);
    }

    function updateTriggerIndicators(activeCount) {
        if (scope !== 'user') {
            return;
        }
        const overrideCount = Object.keys(localOverrides).length;
        triggers.forEach(function (trigger) {
            trigger.classList.toggle('is-customized', activeCount > 0 || overrideCount > 0);
            let pill = trigger.querySelector('.accessibility-trigger-count');
            if (activeCount > 0) {
                if (!pill) {
                    pill = document.createElement('span');
                    pill.className = 'accessibility-trigger-count';
                    pill.setAttribute('aria-hidden', 'true');
                    trigger.appendChild(pill);
                }
                pill.textContent = String(activeCount);
            } else if (pill) {
                pill.remove();
            }
        });

        const summary = document.getElementById('accessibilityScopeSummary');
        if (summary) {
            summary.textContent = overrideCount > 0
                ? overrideCount + (overrideCount === 1 ? ' ajuste propio del panel' : ' ajustes propios del panel')
                : 'Base general activa';
            summary.classList.toggle('is-personalized', overrideCount > 0);
        }
    }

    function updateLivePreview() {
        const preview = document.getElementById('accessibilityLivePreview');
        const previewState = document.getElementById('accessibilityPreviewState');
        if (!preview || scope !== 'user') {
            return;
        }
        const themeLabels = { auto: 'Automático', light: 'Día', dark: 'Noche' };
        const densityLabels = { compact: 'Compacta', comfortable: 'Normal', spacious: 'Amplia' };
        if (previewState) {
            previewState.textContent = themeLabels[preferences.panelTheme]
                + ' · ' + densityLabels[preferences.userDensity]
                + ' · ' + preferences.textScale + '%';
        }
        preview.classList.toggle('is-theme-light', preferences.panelTheme === 'light');
        preview.classList.toggle('is-theme-dark', preferences.panelTheme === 'dark');
        preview.classList.toggle('is-density-compact', preferences.userDensity === 'compact');
        preview.classList.toggle('is-density-spacious', preferences.userDensity === 'spacious');
        preview.classList.toggle('is-solid', Boolean(preferences.reduceTransparency));
        preview.classList.toggle('is-high-contrast', Boolean(preferences.highContrast));
        preview.classList.toggle('is-readable', Boolean(preferences.readableText));
        preview.classList.toggle('is-underlined', Boolean(preferences.underlineLinks));
        preview.classList.toggle('is-large-targets', Boolean(preferences.largeTargets));
        preview.style.setProperty('--preview-scale', String(Math.min(1.3, Math.max(0.85, preferences.textScale / 100))));
    }

    function updateActivePreferencesCount() {
        const activeCount = getActivePreferencesCount();
        updateTriggerIndicators(activeCount);
        if (!controls) {
            return;
        }
        const countOutput = document.getElementById('accessibilityActiveCount');
        const countLabel = document.getElementById('accessibilityActiveLabel');
        if (countOutput) countOutput.textContent = String(activeCount);
        if (countLabel) countLabel.textContent = activeCount === 1 ? 'ajuste activo' : 'ajustes activos';
    }

    function applyPreferences() {
        const scaleClass = 'accessibility-text-' + preferences.textScale;
        Array.from(root.classList).forEach(function (className) {
            if (/^accessibility-text-\d+$/.test(className)) {
                root.classList.remove(className);
            }
        });
        if (preferences.textScale !== 100) {
            root.classList.add(scaleClass);
        }
        if (preferences.textScale === 100) {
            root.style.removeProperty('font-size');
        } else {
            root.style.setProperty(
                'font-size',
                (baseRootFontSize * preferences.textScale / 100) + 'px',
                'important'
            );
        }
        Array.from(root.classList).forEach(function (className) {
            if (/^accessibility-reading-spacing-(125|150)$/.test(className)) {
                root.classList.remove(className);
            }
        });
        if (preferences.readingSpacing !== defaults.readingSpacing) {
            root.classList.add('accessibility-reading-spacing-' + preferences.readingSpacing);
        }

        if (scope === 'user') {
            if (preferences.panelTheme === 'light' || preferences.panelTheme === 'dark') {
                root.dataset.theme = preferences.panelTheme;
            } else {
                delete root.dataset.theme;
            }
            root.classList.toggle('user-density-compact', preferences.userDensity === 'compact');
            root.classList.toggle('user-density-spacious', preferences.userDensity === 'spacious');
            root.classList.toggle('accessibility-solid-surfaces', Boolean(preferences.reduceTransparency));
        }
        if (scope === 'admin') {
            root.dataset.adminChartPalette = preferences.adminChartPalette;
            root.dataset.adminTableDensity = preferences.adminTableDensity;
        }

        toggleKeys.forEach(function (key) {
            if (key === 'reduceTransparency') {
                return;
            }
            root.classList.toggle('accessibility-' + key.replace(/[A-Z]/g, function (letter) {
                return '-' + letter.toLowerCase();
            }), preferences[key]);
        });

        if (controls) {
            controls.querySelectorAll('[data-accessibility-toggle]').forEach(function (button) {
                const key = button.getAttribute('data-accessibility-toggle');
                const enabled = preferences[key] === true;
                button.setAttribute('aria-pressed', String(enabled));
                button.classList.toggle('is-active', enabled);
            });
            controls.querySelectorAll('[data-user-theme]').forEach(function (button) {
                const active = button.getAttribute('data-user-theme') === preferences.panelTheme;
                button.setAttribute('aria-pressed', String(active));
                button.classList.toggle('is-active', active);
            });
            controls.querySelectorAll('[data-user-density]').forEach(function (button) {
                const active = button.getAttribute('data-user-density') === preferences.userDensity;
                button.setAttribute('aria-pressed', String(active));
                button.classList.toggle('is-active', active);
            });
            controls.querySelectorAll('[data-admin-chart-palette-option]').forEach(function (button) {
                const active = button.getAttribute('data-admin-chart-palette-option') === preferences.adminChartPalette;
                button.setAttribute('aria-pressed', String(active));
                button.classList.toggle('is-active', active);
            });
            controls.querySelectorAll('[data-admin-table-density-option]').forEach(function (button) {
                const active = button.getAttribute('data-admin-table-density-option') === preferences.adminTableDensity;
                button.setAttribute('aria-pressed', String(active));
                button.classList.toggle('is-active', active);
            });

            updateActivePreferencesCount();
            updateLivePreview();
        } else {
            updateActivePreferencesCount();
        }

        window.dispatchEvent(new CustomEvent('bustraker:accessibility-changed', {
            detail: { scope: scope, preferences: { ...preferences } }
        }));
    }

    function applyPreferencesWithTransition() {
        const prefersReducedMotion = typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (preferenceTransitionTimer) {
            window.clearTimeout(preferenceTransitionTimer);
        }
        if (preferences.reducedMotion || prefersReducedMotion) {
            root.classList.remove('accessibility-preference-transition');
            preferenceTransitionTimer = 0;
            applyPreferences();
            return;
        }

        root.classList.add('accessibility-preference-transition');
        applyPreferences();
        preferenceTransitionTimer = window.setTimeout(function () {
            root.classList.remove('accessibility-preference-transition');
            preferenceTransitionTimer = 0;
        }, 320);
    }

    function updateTextScale(value) {
        const index = Math.min(textScales.length - 1, Math.max(0, value));
        updatePreference('textScale', textScales[index]);
        applyPreferencesWithTransition();
        savePreferences();

        const slider = document.getElementById('accessibilityTextScale');
        const output = document.getElementById('accessibilityTextValue');
        if (slider) {
            slider.value = String(index);
            slider.setAttribute('aria-valuetext', preferences.textScale + ' por ciento');
        }
        if (output) {
            output.value = preferences.textScale + '%';
            output.textContent = output.value;
        }
        const decrease = document.getElementById('accessibilityTextDecrease');
        const increase = document.getElementById('accessibilityTextIncrease');
        if (decrease) decrease.disabled = index === 0;
        if (increase) increase.disabled = index === textScales.length - 1;
        announce('Tamaño del texto: ' + preferences.textScale + ' por ciento. ' + scopeCopy.saved);
    }

    function syncTextScaleControl() {
        const index = textScales.indexOf(preferences.textScale);
        const slider = document.getElementById('accessibilityTextScale');
        const output = document.getElementById('accessibilityTextValue');
        if (slider) {
            slider.value = String(index);
            slider.setAttribute('aria-valuetext', preferences.textScale + ' por ciento');
        }
        if (output) {
            output.value = preferences.textScale + '%';
            output.textContent = output.value;
        }
        const decrease = document.getElementById('accessibilityTextDecrease');
        const increase = document.getElementById('accessibilityTextIncrease');
        if (decrease) decrease.disabled = index === 0;
        if (increase) increase.disabled = index === textScales.length - 1;
    }

    function updateReadingSpacingControl() {
        const index = readingSpacingValues.indexOf(preferences.readingSpacing);
        const slider = document.getElementById('accessibilityReadingSpacing');
        const output = document.getElementById('accessibilityReadingSpacingValue');
        const labels = ['Normal', 'Cómodo', 'Amplio'];
        if (slider) {
            slider.value = String(index);
            slider.setAttribute('aria-valuetext', labels[index]);
        }
        if (output) {
            output.value = labels[index];
            output.textContent = output.value;
        }
    }

    function updateReadingSpacing(index) {
        const boundedIndex = Math.min(readingSpacingValues.length - 1, Math.max(0, index));
        updatePreference('readingSpacing', readingSpacingValues[boundedIndex]);
        applyPreferencesWithTransition();
        updateReadingSpacingControl();
        savePreferences();
        announce('Espaciado de lectura: ' + ['normal', 'cómodo', 'amplio'][boundedIndex] + '. ' + scopeCopy.saved);
    }

    function updateSpeechRateOutput() {
        const rateInput = document.getElementById('accessibilitySpeechRate');
        const rateOutput = document.getElementById('accessibilitySpeechRateValue');
        if (rateInput) {
            rateInput.value = String(preferences.speechRate);
        }
        if (rateOutput) {
            rateOutput.value = Number(preferences.speechRate).toFixed(1) + '×';
            rateOutput.textContent = rateOutput.value;
        }
        updateActivePreferencesCount();
    }

    function setToggle(key, enabled) {
        updatePreference(key, enabled);
        applyPreferencesWithTransition();
        savePreferences();
        const labels = {
            reduceTransparency: 'Superficies sólidas',
            highContrast: 'Alto contraste',
            readableText: 'Lectura clara',
            underlineLinks: 'Identificar enlaces',
            reducedMotion: 'Reducir movimiento',
            enhancedFocus: 'Resaltar foco del teclado',
            largeTargets: 'Controles más amplios',
            visualAlerts: 'Avisos visuales reforzados',
            readingGuide: 'Guía de lectura'
        };
        announce(labels[key] + (enabled ? ' activado. ' : ' desactivado. ') + scopeCopy.saved);
    }

    function applyPreset(values, message) {
        updatePreferences(values);
        applyPreferencesWithTransition();
        syncTextScaleControl();
        updateReadingSpacingControl();
        savePreferences();
        announce(message + ' ' + scopeCopy.saved);
    }

    function setupAccessibilityWorkspace() {
        if (!controls || (scope !== 'user' && scope !== 'global' && scope !== 'admin')) {
            return;
        }
        const isUserWorkspace = scope === 'user';
        const isAdminWorkspace = scope === 'admin';
        const userBar = controls.querySelector('.accessibility-user-bar');
        const saveBadge = controls.querySelector('[data-accessibility-save-badge]');
        controls.classList.add(isUserWorkspace
            ? 'is-user-workspace'
            : isAdminWorkspace
                ? 'is-admin-workspace'
                : 'is-general-workspace');
        if (userBar) userBar.hidden = false;
        if (saveBadge) {
            saveBadge.hidden = false;
            const badgeText = document.getElementById('accessibilitySaveBadgeText');
            if (badgeText) {
                badgeText.textContent = isAdminWorkspace
                    ? (storageAvailable ? 'Admin · local' : 'Sin guardado local')
                    : (userIdentity ? 'Cuenta · local' : 'Este navegador');
            }
        }
        const tabsCaption = controls.querySelector('.accessibility-tabs__caption');
        if (tabsCaption && isAdminWorkspace) {
            tabsCaption.textContent = 'PERSONALIZA TU PANEL';
        }

        if (isUserWorkspace) {
            controls.querySelectorAll('[data-accessibility-only-scope="user"]').forEach(function (el) {
                el.hidden = false;
            });
        } else {
            const userOnlyElements = controls.querySelectorAll('[data-accessibility-only-scope="user"]');
            userOnlyElements.forEach(function (el) {
                el.hidden = true;
            });
            const summary = document.getElementById('accessibilityScopeSummary');
            if (summary) {
                summary.hidden = true;
            }
        }
        controls.querySelectorAll('[data-accessibility-only-scope="admin"]').forEach(function (el) {
            el.hidden = !isAdminWorkspace;
        });

        const availableTabs = isUserWorkspace
            ? ['panel', 'reading', 'interaction']
            : isAdminWorkspace
                ? ['admin-data', 'reading', 'interaction', 'voice']
                : ['reading', 'interaction', 'voice'];
        const allTabs = Array.from(controls.querySelectorAll('[data-accessibility-tab]'));
        allTabs.forEach(function (tab) {
            tab.hidden = !availableTabs.includes(tab.getAttribute('data-accessibility-tab'));
        });
        const tabs = allTabs
            .filter(function (tab) {
                return availableTabs.includes(tab.getAttribute('data-accessibility-tab'));
            });
        const panels = Array.from(controls.querySelectorAll('[data-accessibility-panel]'));
        panels.forEach(function (panel) {
            const panelName = panel.getAttribute('data-accessibility-panel');
            panel.hidden = !availableTabs.includes(panelName);
            if (panel.getAttribute('role') === 'tabpanel') {
                panel.tabIndex = -1;
            }
            if (panel.tagName === 'DETAILS' && availableTabs.includes(panelName)) {
                panel.open = true;
            }
        });

        function selectTab(tabName) {
            tabs.forEach(function (tab) {
                const isSelected = tab.getAttribute('data-accessibility-tab') === tabName;
                tab.classList.toggle('is-active', isSelected);
                tab.setAttribute('aria-selected', String(isSelected));
                tab.setAttribute('tabindex', isSelected ? '0' : '-1');
            });
            panels.forEach(function (panel) {
                const isMatch = panel.getAttribute('data-accessibility-panel') === tabName;
                if (availableTabs.includes(panel.getAttribute('data-accessibility-panel'))) {
                    panel.hidden = !isMatch;
                    if (panel.getAttribute('role') === 'tabpanel') {
                        panel.tabIndex = isMatch ? 0 : -1;
                    }
                }
            });
        }

        tabs.forEach(function (tab, index) {
            tab.addEventListener('click', function () {
                selectTab(tab.getAttribute('data-accessibility-tab'));
            });
            tab.addEventListener('keydown', function (event) {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') {
                    return;
                }
                event.preventDefault();
                const dir = event.key === 'ArrowRight' ? 1 : -1;
                const next = tabs[(index + dir + tabs.length) % tabs.length];
                selectTab(next.getAttribute('data-accessibility-tab'));
                next.focus();
            });
        });

        selectTab(isUserWorkspace ? 'panel' : isAdminWorkspace ? 'admin-data' : 'reading');
    }

    function closeControls(returnFocus) {
        if (!controls || !controls.open) {
            return;
        }
        controls.close();
        triggers.forEach(function (trigger) {
            trigger.setAttribute('aria-expanded', 'false');
        });
        stopSpeechReading();
        if (returnFocus && returnFocus.isConnected) {
            returnFocus.focus();
        }
    }

    function bindSettingsControls() {
        if (!controls) {
            return;
        }

        const decrease = document.getElementById('accessibilityTextDecrease');
        const increase = document.getElementById('accessibilityTextIncrease');
        const resetText = document.getElementById('accessibilityTextReset');
        const slider = document.getElementById('accessibilityTextScale');
        const readingSpacingSlider = document.getElementById('accessibilityReadingSpacing');
        const resetAll = document.getElementById('accessibilityResetAll');
        const readingPreset = document.getElementById('accessibilityReadingPreset');
        const contrastPreset = document.getElementById('accessibilityContrastPreset');
        const calmPreset = document.getElementById('accessibilityCalmPreset');
        const motorPreset = document.getElementById('accessibilityMotorPreset');
        const closeButton = controls.querySelector('[data-accessibility-close]');

        setupAccessibilityWorkspace();

        if (decrease) {
            decrease.addEventListener('click', function () {
                updateTextScale(textScales.indexOf(preferences.textScale) - 1);
            });
        }
        if (increase) {
            increase.addEventListener('click', function () {
                updateTextScale(textScales.indexOf(preferences.textScale) + 1);
            });
        }
        if (resetText) {
            resetText.addEventListener('click', function () {
                updateTextScale(textScales.indexOf(100));
            });
        }
        if (slider) {
            slider.addEventListener('input', function () {
                updateTextScale(Number(slider.value));
            });
        }
        if (readingSpacingSlider) {
            readingSpacingSlider.addEventListener('input', function () {
                updateReadingSpacing(Number(readingSpacingSlider.value));
            });
        }

        controls.querySelectorAll('[data-accessibility-toggle]').forEach(function (button) {
            button.addEventListener('click', function () {
                const key = button.getAttribute('data-accessibility-toggle');
                setToggle(key, !preferences[key]);
            });
        });

        controls.querySelectorAll('[data-user-theme]').forEach(function (button) {
            button.addEventListener('click', function () {
                const nextTheme = button.getAttribute('data-user-theme');
                if (!panelThemes.includes(nextTheme)) {
                    return;
                }
                updatePreference('panelTheme', nextTheme);
                applyPreferencesWithTransition();
                savePreferences();
                const labels = { auto: 'automático', light: 'día (claro)', dark: 'noche (oscuro)' };
                announce('Tema del panel cambiado a ' + labels[nextTheme] + '. ' + scopeCopy.saved);
            });
        });

        controls.querySelectorAll('[data-user-density]').forEach(function (button) {
            button.addEventListener('click', function () {
                const nextDensity = button.getAttribute('data-user-density');
                if (!userDensities.includes(nextDensity)) {
                    return;
                }
                updatePreference('userDensity', nextDensity);
                applyPreferencesWithTransition();
                savePreferences();
                const labels = { compact: 'compacta', comfortable: 'normal', spacious: 'amplia' };
                announce('Densidad del panel cambiada a ' + labels[nextDensity] + '. ' + scopeCopy.saved);
            });
        });

        controls.querySelectorAll('[data-admin-chart-palette-option]').forEach(function (button) {
            button.addEventListener('click', function () {
                if (scope !== 'admin') {
                    return;
                }
                const nextPalette = button.getAttribute('data-admin-chart-palette-option');
                if (!adminChartPalettes.includes(nextPalette)) {
                    return;
                }
                updatePreference('adminChartPalette', nextPalette);
                applyPreferencesWithTransition();
                savePreferences();
                const labels = {
                    operations: 'Operativa',
                    colorblind: 'Diferenciable',
                    'high-contrast': 'Alto contraste'
                };
                announce('Paleta de gráficas: ' + labels[nextPalette] + '. ' + scopeCopy.saved);
            });
        });

        controls.querySelectorAll('[data-admin-table-density-option]').forEach(function (button) {
            button.addEventListener('click', function () {
                if (scope !== 'admin') {
                    return;
                }
                const nextDensity = button.getAttribute('data-admin-table-density-option');
                if (!adminTableDensities.includes(nextDensity)) {
                    return;
                }
                updatePreference('adminTableDensity', nextDensity);
                applyPreferencesWithTransition();
                savePreferences();
                const labels = { compact: 'Compacta', comfortable: 'Normal', spacious: 'Amplia' };
                announce('Espaciado de tablas: ' + labels[nextDensity] + '. ' + scopeCopy.saved);
            });
        });

        function activateReadingPreset() {
            applyPreset({
                textScale: 125,
                readingSpacing: 125,
                readableText: true,
                underlineLinks: true
            }, 'Lectura cómoda activada: texto amplio, lectura clara y enlaces destacados.');
        }

        function activateContrastPreset() {
            applyPreset({
                textScale: 110,
                highContrast: true,
                readableText: true,
                underlineLinks: true,
                enhancedFocus: true
            }, 'Contraste cómodo activado: paleta equilibrada, texto claro y foco visible.');
        }

        if (readingPreset) {
            readingPreset.addEventListener('click', activateReadingPreset);
        }

        if (contrastPreset) {
            contrastPreset.addEventListener('click', activateContrastPreset);
        }

        controls.querySelectorAll('[data-accessibility-quick-preset]').forEach(function (button) {
            button.addEventListener('click', function () {
                const type = button.getAttribute('data-accessibility-quick-preset');
                if (type === 'reading') {
                    activateReadingPreset();
                } else if (type === 'contrast') {
                    activateContrastPreset();
                }
            });
        });

        if (calmPreset) {
            calmPreset.addEventListener('click', function () {
                applyPreset({
                    reducedMotion: true,
                    reduceTransparency: true,
                    readingSpacing: 125,
                    enhancedFocus: true
                }, 'Vista serena activada: menos movimiento y tarjetas sólidas sin transparencia.');
            });
        }

        if (motorPreset) {
            motorPreset.addEventListener('click', function () {
                applyPreset({
                    largeTargets: true,
                    enhancedFocus: true,
                    textScale: 110,
                    userDensity: 'spacious'
                }, 'Interacción amplia activada: controles más grandes y mayor separación.');
            });
        }

        if (resetAll) {
            resetAll.addEventListener('click', function () {
                if (scope === 'global') {
                    Object.assign(preferences, defaults);
                    Object.assign(globalPreferences, defaults);
                } else {
                    Object.keys(localOverrides).forEach(function (key) {
                        delete localOverrides[key];
                    });
                    Object.assign(preferences, globalPreferences);
                }
                applyPreferencesWithTransition();
                syncTextScaleControl();
                updateReadingSpacingControl();
                const voiceInput = document.getElementById('accessibilityVoice');
                if (voiceInput) {
                    voiceInput.value = preferences.voiceURI;
                }
                updateSpeechRateOutput();
                savePreferences();
                stopSpeechReading();
                announce(scope === 'global'
                    ? 'Se restablecieron tus preferencias generales.'
                    : 'Se restablecieron tus ajustes locales; se conserva la configuración general.');
            });
        }

        if (closeButton) {
            closeButton.addEventListener('click', function () {
                closeControls(activeTrigger);
            });
        }

        controls.addEventListener('cancel', function (event) {
            event.preventDefault();
            closeControls(activeTrigger);
        });

        controls.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape' || !controls.open) {
                return;
            }
            event.preventDefault();
            closeControls(activeTrigger);
        });

        controls.addEventListener('click', function (event) {
            if (event.target !== controls) {
                return;
            }
            const bounds = controls.getBoundingClientRect();
            const clickedOutside = event.clientX < bounds.left
                || event.clientX > bounds.right
                || event.clientY < bounds.top
                || event.clientY > bounds.bottom;
            if (clickedOutside) {
                closeControls(activeTrigger);
            }
        });

        triggers.forEach(function (trigger) {
            trigger.addEventListener('click', function () {
                if (controls.open) {
                    closeControls(trigger);
                    return;
                }

                activeTrigger = trigger;
                controls.showModal();
                triggers.forEach(function (item) {
                    item.setAttribute('aria-expanded', String(item === trigger));
                });
                const firstControl = scope === 'user'
                    ? document.getElementById('accessibilityTabPanel')
                    : (scope === 'global'
                        ? document.getElementById('accessibilityTabReading')
                        : document.getElementById('accessibilityTextDecrease'));
                if (firstControl) {
                    firstControl.focus();
                }
                announce(storageAvailable
                    ? scopeCopy.opened
                    : 'Las preferencias se aplican, pero el navegador no permite guardarlas.');
            });
        });
    }

    function bindReadingGuide() {
        let framePending = false;
        let guideTop = window.innerHeight / 2;

        function positionGuide(top) {
            guideTop = Math.max(24, Math.min(window.innerHeight - 24, top));
            if (framePending) {
                return;
            }
            framePending = true;
            window.requestAnimationFrame(function () {
                root.style.setProperty('--accessibility-reading-guide-top', guideTop + 'px');
                framePending = false;
            });
        }

        document.addEventListener('pointermove', function (event) {
            if (preferences.readingGuide && event.pointerType !== 'touch') {
                positionGuide(event.clientY);
            }
        }, { passive: true });

        document.addEventListener('focusin', function (event) {
            if (preferences.readingGuide && !(controls && controls.contains(event.target))) {
                const bounds = event.target.getBoundingClientRect();
                positionGuide(bounds.top + Math.min(bounds.height / 2, 20));
            }
        });
    }

    function splitSpeechText(text) {
        const words = text.replace(/\s+/g, ' ').trim().split(' ');
        const chunks = [];
        let chunk = '';
        words.forEach(function (word) {
            if (chunk && (chunk.length + word.length + 1) > 180) {
                chunks.push(chunk);
                chunk = '';
            }
            chunk += (chunk ? ' ' : '') + word;
        });
        if (chunk) {
            chunks.push(chunk);
        }
        return chunks;
    }

    function bindSpeechControls() {
        const readButton = document.getElementById('accessibilityReadAloud');
        if (!readButton) {
            return;
        }

        const pauseButton = document.getElementById('accessibilityPauseReading');
        const stopButton = document.getElementById('accessibilityStopReading');
        const voiceSelect = document.getElementById('accessibilityVoice');
        const rateInput = document.getElementById('accessibilitySpeechRate');
        const supported = typeof window.speechSynthesis !== 'undefined'
            && typeof window.SpeechSynthesisUtterance !== 'undefined';
        let speechChunks = [];

        function populateVoices() {
            if (!supported || !voiceSelect) {
                return;
            }
            const voices = window.speechSynthesis.getVoices().slice().sort(function (a, b) {
                const spanishOrder = Number(b.lang.toLowerCase().startsWith('es'))
                    - Number(a.lang.toLowerCase().startsWith('es'));
                return spanishOrder || a.name.localeCompare(b.name);
            });
            voiceSelect.replaceChildren();
            const defaultOption = document.createElement('option');
            defaultOption.value = '';
            defaultOption.textContent = 'Voz predeterminada del dispositivo';
            voiceSelect.appendChild(defaultOption);
            voices.forEach(function (voice) {
                const option = document.createElement('option');
                option.value = voice.voiceURI;
                option.textContent = voice.name + ' · ' + voice.lang;
                voiceSelect.appendChild(option);
            });
            voiceSelect.value = voices.some(function (voice) {
                return voice.voiceURI === preferences.voiceURI;
            }) ? preferences.voiceURI : '';
        }

        function setPausedState(paused) {
            if (!pauseButton) {
                return;
            }
            pauseButton.textContent = paused ? 'Reanudar' : 'Pausar';
            pauseButton.setAttribute('aria-pressed', String(paused));
        }

        function speakNextChunk() {
            if (!supported || !speechChunks.length) {
                if (!speechChunks.length) {
                    announce('Terminó la lectura del contenido principal.');
                }
                return;
            }
            const utterance = new window.SpeechSynthesisUtterance(speechChunks.shift());
            const selectedVoice = window.speechSynthesis.getVoices().find(function (voice) {
                return voice.voiceURI === preferences.voiceURI;
            });
            if (selectedVoice) {
                utterance.voice = selectedVoice;
            }
            utterance.rate = preferences.speechRate;
            utterance.lang = selectedVoice ? selectedVoice.lang : document.documentElement.lang || 'es';
            utterance.onend = speakNextChunk;
            utterance.onerror = function (event) {
                if (event.error !== 'canceled' && event.error !== 'interrupted') {
                    announce('No se pudo continuar la lectura en voz alta.');
                }
            };
            window.speechSynthesis.speak(utterance);
        }

        function startReading() {
            if (!supported) {
                announce('La lectura en voz alta no está disponible en este navegador.');
                return;
            }
            if (window.speechSynthesis.paused) {
                window.speechSynthesis.resume();
                setPausedState(false);
                announce('Lectura reanudada.');
                return;
            }
            const main = document.querySelector('main') || document.body;
            const copy = main.cloneNode(true);
            copy.querySelectorAll('script, style, noscript, svg, [aria-hidden="true"], [hidden], .accessibility-controls, [data-accessibility-trigger]')
                .forEach(function (element) {
                    element.remove();
                });
            const text = copy.innerText || copy.textContent || '';
            speechChunks = splitSpeechText(text);
            if (!speechChunks.length) {
                announce('No se encontró contenido principal para leer.');
                return;
            }
            window.speechSynthesis.cancel();
            setPausedState(false);
            announce('Leyendo el contenido principal.');
            speakNextChunk();
        }

        function stopReading() {
            if (supported) {
                window.speechSynthesis.cancel();
            }
            speechChunks = [];
            setPausedState(false);
        }

        stopSpeechReading = stopReading;
        if (!supported) {
            readButton.disabled = true;
            if (pauseButton) pauseButton.disabled = true;
            if (stopButton) stopButton.disabled = true;
            if (voiceSelect) voiceSelect.disabled = true;
            announce('La lectura en voz alta no está disponible en este navegador.');
        } else {
            populateVoices();
            if (typeof window.speechSynthesis.addEventListener === 'function') {
                window.speechSynthesis.addEventListener('voiceschanged', populateVoices);
            }
            window.setTimeout(populateVoices, 250);
            readButton.addEventListener('click', startReading);
            if (pauseButton) {
                pauseButton.addEventListener('click', function () {
                    if (!window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
                        announce('Inicia primero la lectura del contenido.');
                    } else if (window.speechSynthesis.paused) {
                        window.speechSynthesis.resume();
                        setPausedState(false);
                        announce('Lectura reanudada.');
                    } else {
                        window.speechSynthesis.pause();
                        setPausedState(true);
                        announce('Lectura pausada.');
                    }
                });
            }
            if (stopButton) {
                stopButton.addEventListener('click', function () {
                    stopReading();
                    announce('Lectura detenida.');
                });
            }
            if (voiceSelect) {
                voiceSelect.value = preferences.voiceURI;
                voiceSelect.addEventListener('change', function () {
                    updatePreference('voiceURI', voiceSelect.value);
                    savePreferences();
                    updateActivePreferencesCount();
                    announce('Se actualizó la voz de lectura. ' + scopeCopy.saved);
                });
            }
        }

        updateSpeechRateOutput();
        if (rateInput) {
            rateInput.addEventListener('input', function () {
                updatePreference('speechRate', Number(rateInput.value));
                updateSpeechRateOutput();
                savePreferences();
                announce('Velocidad de lectura: ' + preferences.speechRate.toFixed(1) + ' veces. ' + scopeCopy.saved);
            });
        }

    }

    applyPreferences();
    syncTextScaleControl();
    updateReadingSpacingControl();
    bindSettingsControls();
    bindReadingGuide();
    bindSpeechControls();

    if (!storageAvailable) {
        announce('No se pudieron cargar las preferencias guardadas; puedes cambiarlas durante esta visita.');
    }
});
