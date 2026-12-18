document.addEventListener('DOMContentLoaded', function () {
    const toggleButton = document.querySelector('.js-toggle-vista');
    const toggleIcon = toggleButton?.querySelector('i');
    const toggleLabel = toggleButton?.querySelector('span');

    if (toggleButton && toggleIcon && toggleLabel) {
        toggleButton.addEventListener('click', () => {
            const grid = document.getElementById('rutasGrid');
            if (!grid) {
                return;
            }

            const isListView = grid.classList.toggle('ruta-grid--list');
            toggleButton.setAttribute('aria-pressed', String(isListView));
            toggleIcon.classList.toggle('fa-list', !isListView);
            toggleIcon.classList.toggle('fa-grip', isListView);
            toggleLabel.textContent = isListView ? 'Vista de cuadrícula' : 'Vista de lista';
        });
    }

    const stage = document.getElementById('routesHeroStage');
    const hudLabel = document.getElementById('routesSceneHudLabel');
    const sceneButtons = Array.from(document.querySelectorAll('[data-route-scene-mode]'));

    const sceneLabels = {
        corridor: 'Corredor costero · Bus en marcha',
        stops: 'Paradas activas · Red iluminada',
        night: 'Turno nocturno · Faros activos'
    };

    if (stage && sceneButtons.length > 0) {
        sceneButtons.forEach((button) => {
            button.addEventListener('click', () => {
                const mode = button.dataset.routeSceneMode || 'corridor';
                stage.setAttribute('data-scene-mode', mode);
                sceneButtons.forEach((candidate) => {
                    const active = candidate === button;
                    candidate.classList.toggle('is-active', active);
                    candidate.setAttribute('aria-pressed', String(active));
                });
                if (hudLabel && sceneLabels[mode]) {
                    hudLabel.textContent = sceneLabels[mode];
                }
            });
        });
    }
});
