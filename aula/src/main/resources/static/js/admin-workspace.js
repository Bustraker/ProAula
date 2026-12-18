(function () {
    'use strict';

    function normalizeText(value) {
        return String(value || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();
    }

    function initMobileNavigation() {
        var sidebar = document.querySelector('.admin-sidebar');
        var toggle = document.getElementById('adminNavToggle');
        var drawer = document.getElementById('adminNavDrawer');
        if (!sidebar || !toggle || !drawer) return;

        document.documentElement.classList.add('admin-nav-ready');
        var label = toggle.querySelector('span');
        var media = window.matchMedia('(max-width: 920px)');

        function setOpen(open) {
            sidebar.classList.toggle('is-mobile-open', open);
            toggle.setAttribute('aria-expanded', String(open));
            if (label) label.textContent = open ? 'Cerrar menú' : 'Menú';
        }

        function syncViewport() {
            if (!media.matches) {
                sidebar.classList.remove('is-mobile-open');
                toggle.setAttribute('aria-expanded', 'true');
            } else if (!sidebar.classList.contains('is-mobile-open')) {
                toggle.setAttribute('aria-expanded', 'false');
                if (label) label.textContent = 'Menú';
            }
        }

        toggle.addEventListener('click', function () {
            var nextOpen = !sidebar.classList.contains('is-mobile-open');
            setOpen(nextOpen);
        });

        drawer.addEventListener('click', function (event) {
            if (!media.matches) return;
            if (event.target.closest('a, .admin-sidebar__accessibility')) {
                setOpen(false);
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && media.matches && sidebar.classList.contains('is-mobile-open')) {
                setOpen(false);
                toggle.focus();
            }
        });

        if (typeof media.addEventListener === 'function') {
            media.addEventListener('change', syncViewport);
        }
        syncViewport();
    }

    function initFilterRoots() {
        document.querySelectorAll('[data-admin-filter-root]').forEach(function (root) {
            var searchInput = root.querySelector('[data-admin-filter-search]');
            var filterSelect = root.querySelector('[data-admin-filter-select]');
            var countEl = root.querySelector('[data-admin-filter-count]');
            var emptyEl = root.querySelector('[data-admin-filter-empty]');
            var items = Array.prototype.slice.call(root.querySelectorAll('[data-filter-item]'));
            var noun = root.dataset.adminFilterNoun || 'elementos';
            if (!items.length) return;

            function applyFilter() {
                var query = searchInput ? normalizeText(searchInput.value) : '';
                var filterVal = filterSelect ? String(filterSelect.value || 'all') : 'all';
                var visible = 0;

                items.forEach(function (item) {
                    var text = normalizeText(item.dataset.filterText || item.textContent);
                    var textMatch = !query || text.indexOf(query) !== -1;
                    var stateMatch = true;

                    if (filterVal === 'coords-ok') {
                        stateMatch = item.dataset.hasCoords === 'true';
                    } else if (filterVal === 'coords-pending') {
                        stateMatch = item.dataset.hasCoords !== 'true';
                    } else if (filterVal === 'a11y-pending') {
                        stateMatch = item.dataset.accessibilityVerified !== 'true';
                    }

                    var show = textMatch && stateMatch;
                    item.hidden = !show;
                    if (show) visible++;
                });

                if (countEl) {
                    countEl.textContent = visible === items.length
                        ? items.length.toLocaleString('es-CO') + ' ' + noun
                        : visible.toLocaleString('es-CO') + ' de ' + items.length.toLocaleString('es-CO') + ' ' + noun;
                }
                if (emptyEl) {
                    emptyEl.hidden = visible > 0;
                }
            }

            if (searchInput) searchInput.addEventListener('input', applyFilter);
            if (filterSelect) filterSelect.addEventListener('change', applyFilter);
            applyFilter();
        });
    }

    function initCopyButtons() {
        document.querySelectorAll('[data-copy-text]').forEach(function (button) {
            var labelEl = button.querySelector('[data-copy-label]');
            var defaultLabel = labelEl ? labelEl.textContent : button.textContent;
            var resetTimer;

            button.addEventListener('click', function () {
                var text = button.dataset.copyText || '';
                if (!text) return;

                function markCopied() {
                    window.clearTimeout(resetTimer);
                    button.classList.add('is-copied');
                    if (labelEl) labelEl.textContent = 'Copiado';
                    resetTimer = window.setTimeout(function () {
                        button.classList.remove('is-copied');
                        if (labelEl) labelEl.textContent = defaultLabel;
                    }, 1800);
                }

                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                    navigator.clipboard.writeText(text).then(markCopied).catch(function () {});
                } else {
                    var temp = document.createElement('textarea');
                    temp.value = text;
                    temp.setAttribute('readonly', 'readonly');
                    temp.style.position = 'fixed';
                    temp.style.opacity = '0';
                    document.body.appendChild(temp);
                    temp.select();
                    try {
                        if (document.execCommand('copy')) markCopied();
                    } finally {
                        document.body.removeChild(temp);
                    }
                }
            });
        });
    }

    function initSearchShortcut() {
        var searchTarget = document.querySelector('[data-admin-search-focus]');
        if (!searchTarget) return;

        document.addEventListener('keydown', function (event) {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
            var active = document.activeElement;
            if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
            if (active && active.isContentEditable) return;
            event.preventDefault();
            searchTarget.focus();
            if (typeof searchTarget.select === 'function') searchTarget.select();
        });
    }

    function initSubmitGuards() {
        document.querySelectorAll('form[data-admin-submit-guard]').forEach(function (form) {
            form.addEventListener('submit', function () {
                var submitBtn = form.querySelector('button[type="submit"]');
                if (!submitBtn || submitBtn.disabled) return;
                submitBtn.classList.add('is-submitting');
                submitBtn.setAttribute('aria-busy', 'true');
                window.setTimeout(function () {
                    submitBtn.disabled = true;
                }, 0);
            });
        });
    }

    var workspaceBooted = false;
    function bootWorkspace() {
        if (workspaceBooted) return;
        workspaceBooted = true;
        initMobileNavigation();
        initFilterRoots();
        initCopyButtons();
        initSearchShortcut();
        initSubmitGuards();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootWorkspace);
    } else {
        bootWorkspace();
    }
}());
