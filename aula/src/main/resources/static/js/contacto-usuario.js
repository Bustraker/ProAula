document.addEventListener('DOMContentLoaded', function () {
    const fieldIds = [
        'contacto-nombre',
        'contacto-apellido',
        'contacto-email',
        'contacto-telefono',
        'contacto-mensaje'
    ];
    const inputs = fieldIds
        .map((id) => document.getElementById(id))
        .filter(Boolean);
    const fillBar = document.getElementById('contactCompletenessFill');
    const badge = document.getElementById('contactCompletenessBadge');
    const topicButtons = Array.from(document.querySelectorAll('[data-contact-topic]'));
    const hudLabel = document.getElementById('contactSceneHudLabel');
    const heroStage = document.getElementById('contactHeroStage');
    const svgTopicLabel = document.getElementById('contactSvgTopicLabel');
    const topicGuideLabel = document.getElementById('contactTopicGuideLabel');
    const insertTemplateBtn = document.getElementById('contactInsertTemplateBtn');
    const messageArea = document.getElementById('contacto-mensaje');

    let currentTopic = 'ruta';

    function updateProgress() {
        if (inputs.length === 0) {
            return;
        }
        const completed = inputs.filter((el) => String(el.value || '').trim().length > 0).length;
        const pct = Math.round((completed / inputs.length) * 100);
        if (fillBar) {
            fillBar.style.width = `${pct}%`;
        }
        if (badge) {
            badge.textContent = `${completed}/${inputs.length} campos`;
        }
    }

    inputs.forEach((input) => {
        input.addEventListener('input', updateProgress);
    });
    updateProgress();

    const topicHints = {
        ruta: {
            hud: 'Enlace · Consulta sobre ruta o parada',
            svg: 'CANAL · RUTAS',
            guide: 'Tema activo: consulta sobre trazado, parada u horario.',
            template: 'Hola, me gustaría consultar información sobre el recorrido o paradas de la ruta [nombre de la ruta] en Cartagena: ',
            placeholder: 'Cuéntanos qué ruta, barrio o horario deseas consultar o reportar...'
        },
        servicio: {
            hud: 'Enlace · Atención de servicio y flota',
            svg: 'CANAL · FLOTA',
            guide: 'Tema activo: experiencia a bordo o atención de buses.',
            template: 'Hola equipo Bustraker, quiero compartir una observación sobre el servicio de la unidad [placa o ruta]: ',
            placeholder: 'Describe la novedad con el servicio, placa aproximada o recorrido...'
        },
        cuenta: {
            hud: 'Enlace · Soporte de cuenta y acceso',
            svg: 'CANAL · CUENTA',
            guide: 'Tema activo: acceso, perfil o historial personal.',
            template: 'Hola, necesito orientación respecto a mi cuenta o historial en Bustraker: ',
            placeholder: 'Explícanos cómo podemos ayudarte con tu perfil o acceso a Bustraker...'
        }
    };

    topicButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const topic = btn.dataset.contactTopic || 'ruta';
            currentTopic = topic;
            if (heroStage) {
                heroStage.setAttribute('data-contact-topic', topic);
            }
            topicButtons.forEach((b) => {
                const active = b === btn;
                b.classList.toggle('is-active', active);
                b.setAttribute('aria-pressed', String(active));
            });
            const meta = topicHints[topic];
            if (meta) {
                if (hudLabel) hudLabel.textContent = meta.hud;
                if (svgTopicLabel) svgTopicLabel.textContent = meta.svg;
                if (topicGuideLabel) topicGuideLabel.textContent = meta.guide;
                if (messageArea) messageArea.placeholder = meta.placeholder;
            }
        });
    });

    if (insertTemplateBtn && messageArea) {
        insertTemplateBtn.addEventListener('click', () => {
            const meta = topicHints[currentTopic] || topicHints.ruta;
            if (!messageArea.value.trim()) {
                messageArea.value = meta.template;
            } else {
                messageArea.value = `${meta.template}\n${messageArea.value}`;
            }
            updateProgress();
            messageArea.focus();
        });
    }
});
