/*
 * Bustraker · Escena 3D interactiva de bus urbano de Cartagena
 * Renderiza un bus realista en Three.js sobre un paseo costero cartagenero
 * con selector de 3 acabados de color, órbita 360°, presets de vista y fallback SVG.
 */
(() => {
    'use strict';

    const stage = document.getElementById('busShowcaseStage');
    const canvas = document.getElementById('busShowcaseCanvas');
    const fallbackEl = document.getElementById('busShowcaseFallback');
    const liveryNameEl = document.getElementById('busLiveryLabel');
    const liveStatusEl = document.getElementById('busShowcaseAnnouncement');
    const colorButtons = Array.from(document.querySelectorAll('[data-bus-color]'));
    const viewButtons = Array.from(document.querySelectorAll('[data-bus-view]'));
    const lightsButton = document.getElementById('busLightsToggle');

    if (!stage) return;

    const COLOR_PALETTES = {
        azul: {
            id: 'azul',
            name: 'Azul Bustraker',
            badge: 'Edición Principal · Azul Bustraker',
            paintHex: '#1976d2',
            roofAccentHex: '#0f56a3',
            stripePrimary: '#061d38',
            stripeSecondary: '#7fdbff',
            rimAccent: '#7fdbff',
            caliperHex: '#2d8cf0',
            envHue: '#7fdbff'
        },
        amarillo: {
            id: 'amarillo',
            name: 'Amarillo Cartagena',
            badge: 'Edición Urbana · Amarillo Cartagena',
            paintHex: '#ebb022',
            roofAccentHex: '#d99a14',
            stripePrimary: '#082b50',
            stripeSecondary: '#7fdbff',
            rimAccent: '#f4c542',
            caliperHex: '#1a73e8',
            envHue: '#f6bd58'
        },
        verde: {
            id: 'verde',
            name: 'Verde Ruta',
            badge: 'Edición Ambiental · Verde Cartagena',
            paintHex: '#12945a',
            roofAccentHex: '#0b6b40',
            stripePrimary: '#072a20',
            stripeSecondary: '#7ef5bc',
            rimAccent: '#7ef5bc',
            caliperHex: '#10b981',
            envHue: '#7ef5bc'
        }
    };

    const VIEW_PRESETS = {
        hero: { yaw: 0.68, pitch: 0.14, zoom: 1.0, label: 'Vista 3/4' },
        front: { yaw: 1.34, pitch: 0.08, zoom: 0.94, label: 'Frontal' },
        side: { yaw: 0.06, pitch: 0.06, zoom: 1.04, label: 'Lateral' }
    };

    let currentColorKey = 'azul';
    let lightsOn = true;
    let currentViewKey = 'hero';

    const motionMedia = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const isReducedMotion = () => Boolean(
        (motionMedia && motionMedia.matches)
        || document.documentElement.classList.contains('accessibility-reduced-motion')
    );

    function announceChange(text) {
        if (liveStatusEl) {
            liveStatusEl.textContent = text;
        }
    }

    function syncButtonStates() {
        const palette = COLOR_PALETTES[currentColorKey] || COLOR_PALETTES.azul;
        colorButtons.forEach((btn) => {
            const active = btn.dataset.busColor === currentColorKey;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-checked', String(active));
        });
        viewButtons.forEach((btn) => {
            const active = btn.dataset.busView === currentViewKey;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        if (lightsButton) {
            lightsButton.classList.toggle('is-active', lightsOn);
            lightsButton.setAttribute('aria-pressed', String(lightsOn));
            const label = lightsButton.querySelector('span');
            if (label) label.textContent = lightsOn ? 'Faros encendidos' : 'Faros tenues';
        }
        if (liveryNameEl) {
            liveryNameEl.textContent = palette.badge;
        }
        stage.dataset.busColorActive = currentColorKey;
        stage.dataset.busLights = lightsOn ? 'on' : 'dim';
    }

    function activateFallback(reason) {
        stage.classList.add('is-fallback');
        if (canvas) canvas.hidden = true;
        if (fallbackEl) fallbackEl.hidden = false;
        if (reason) console.warn(reason);
    }

    // Siempre vincula controles incluso en modo fallback SVG
    let onThreeColorUpdate = null;
    let onThreeViewUpdate = null;
    let onThreeLightsUpdate = null;

    colorButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const nextKey = btn.dataset.busColor;
            if (!nextKey || !COLOR_PALETTES[nextKey]) return;
            currentColorKey = nextKey;
            syncButtonStates();
            if (onThreeColorUpdate) onThreeColorUpdate(COLOR_PALETTES[nextKey]);
            announceChange(`Color del bus cambiado a ${COLOR_PALETTES[nextKey].name}`);
        });
    });

    viewButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const viewKey = btn.dataset.busView;
            if (!viewKey || !VIEW_PRESETS[viewKey]) return;
            currentViewKey = viewKey;
            syncButtonStates();
            if (onThreeViewUpdate) onThreeViewUpdate(VIEW_PRESETS[viewKey]);
            announceChange(`Ángulo de cámara: ${VIEW_PRESETS[viewKey].label}`);
        });
    });

    if (lightsButton) {
        lightsButton.addEventListener('click', () => {
            lightsOn = !lightsOn;
            syncButtonStates();
            if (onThreeLightsUpdate) onThreeLightsUpdate(lightsOn);
            announceChange(lightsOn ? 'Faros delanteros activados' : 'Faros delanteros atenuados');
        });
    }

    syncButtonStates();

    if (!window.THREE || !canvas) {
        activateFallback('Three.js no disponible; mostrando vista SVG interactiva.');
        return;
    }

    const THREE = window.THREE;
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance'
        });
    } catch (error) {
        activateFallback('No se pudo inicializar WebGL para la escena del bus.');
        return;
    }

    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#0c2946', 0.022);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.2, 160);

    // Entorno HDR procedimental para reflejos realistas sobre pintura y vidrio
    function createCartagenaEnvMap() {
        const envCanvas = document.createElement('canvas');
        envCanvas.width = 512;
        envCanvas.height = 256;
        const ctx = envCanvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0.0, '#04142b');
        grad.addColorStop(0.32, '#0e3f73');
        grad.addColorStop(0.49, '#79c6f7');
        grad.addColorStop(0.54, '#c7ecff');
        grad.addColorStop(0.58, '#104470');
        grad.addColorStop(1.0, '#061527');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 256);

        // Sol suave y reflejos cálidos para brillos especulares en carrocería
        const sunGrad = ctx.createRadialGradient(380, 118, 4, 380, 118, 72);
        sunGrad.addColorStop(0, 'rgba(255, 246, 214, 0.95)');
        sunGrad.addColorStop(0.35, 'rgba(255, 198, 122, 0.45)');
        sunGrad.addColorStop(1, 'rgba(255, 198, 122, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 0, 512, 256);

        const tex = new THREE.CanvasTexture(envCanvas);
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.encoding = THREE.sRGBEncoding;

        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const envRT = pmrem.fromEquirectangular(tex);
        tex.dispose();
        pmrem.dispose();
        return envRT;
    }

    const envRT = createCartagenaEnvMap();
    scene.environment = envRT.texture;

    // Iluminación de estudio + atardecer cartagenero
    const hemiLight = new THREE.HemisphereLight('#b9dcff', '#162738', 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#ffe4ba', 1.65);
    sunLight.position.set(10, 11, 9);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 36;
    sunLight.shadow.camera.left = -8;
    sunLight.shadow.camera.right = 8;
    sunLight.shadow.camera.top = 7;
    sunLight.shadow.camera.bottom = -4;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#60c5ff', 1.15);
    rimLight.position.set(-10, 5.5, -8);
    scene.add(rimLight);

    const underFillLight = new THREE.DirectionalLight('#f4b461', 0.48);
    underFillLight.position.set(4, 1.5, -9);
    scene.add(underFillLight);

    // ===================== TEXTURAS PROCEDIMENTALES =====================
    function createAsphaltTexture() {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 512;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#14212e';
        ctx.fillRect(0, 0, 512, 512);

        // Grano mineral fino del asfalto
        for (let i = 0; i < 6500; i++) {
            const x = (i * 73) % 512;
            const y = ((i * 197) + ((i * 13) % 47)) % 512;
            const v = 18 + (i % 24);
            ctx.fillStyle = `rgb(${v}, ${v + 8}, ${v + 16})`;
            ctx.fillRect(x, y, 2, 2);
        }

        // Líneas discontinuas amarillas viales
        ctx.fillStyle = 'rgba(244, 197, 75, 0.78)';
        ctx.fillRect(0, 246, 175, 16);
        ctx.fillRect(265, 246, 175, 16);

        // Líneas de borde sutiles
        ctx.fillStyle = 'rgba(182, 212, 232, 0.25)';
        ctx.fillRect(0, 32, 512, 6);
        ctx.fillRect(0, 474, 512, 6);

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(7, 1.4);
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = 4;
        return tex;
    }

    function createLedMatrixTexture() {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 96;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#070c12';
        ctx.fillRect(0, 0, 512, 96);

        // Rejilla LED sutil
        ctx.fillStyle = 'rgba(255, 178, 40, 0.08)';
        for (let x = 6; x < 512; x += 8) {
            ctx.fillRect(x, 6, 2, 84);
        }

        ctx.font = '800 33px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = '#ffb703';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#ffd15c';
        ctx.fillText('C01 · BOCAGRANDE - CENTRO', 256, 48);

        const tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding;
        return tex;
    }

    function createLiveryTexture(palette) {
        const c = document.createElement('canvas');
        c.width = 1024;
        c.height = 256;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 1024, 256);

        // Franja inferior dinámica estilo flota moderna
        ctx.fillStyle = palette.stripePrimary;
        ctx.beginPath();
        ctx.moveTo(0, 145);
        ctx.bezierCurveTo(280, 130, 560, 185, 1024, 118);
        ctx.lineTo(1024, 224);
        ctx.lineTo(0, 224);
        ctx.closePath();
        ctx.fill();

        // Filete luminoso secundario
        ctx.strokeStyle = palette.stripeSecondary;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(0, 138);
        ctx.bezierCurveTo(280, 123, 560, 178, 1024, 110);
        ctx.stroke();

        // Franja crema institucional
        ctx.fillStyle = 'rgba(255, 251, 240, 0.92)';
        ctx.fillRect(62, 168, 220, 6);

        // Emblema y tipografía lateral
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 40px "Segoe UI", Arial, sans-serif';
        ctx.fillText('BUSTRAKER', 320, 198);

        ctx.fillStyle = palette.stripeSecondary;
        ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
        ctx.fillText('CARTAGENA · MOVILIDAD URBANA', 580, 196);

        const tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = 4;
        return tex;
    }

    function createPlateTexture(text) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 80;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#f6c945';
        ctx.fillRect(0, 0, 256, 80);
        ctx.strokeStyle = '#182330';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, 248, 72);
        ctx.fillStyle = '#111924';
        ctx.font = '900 36px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 128, 37);
        ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
        ctx.fillText('CARTAGENA D.T. y C.', 128, 65);
        const tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding;
        return tex;
    }

    function createTireBumpTexture() {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 64;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#505050';
        ctx.fillRect(0, 0, 256, 64);
        ctx.fillStyle = '#dcdcdc';
        for (let x = 0; x < 256; x += 16) {
            ctx.fillRect(x, 6, 9, 20);
            ctx.fillRect((x + 8) % 256, 36, 9, 20);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(8, 1);
        return tex;
    }

    function createBeamGlowTexture() {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(32, 128, 6, 130, 128, 140);
        g.addColorStop(0, 'rgba(255, 248, 210, 0.85)');
        g.addColorStop(0.42, 'rgba(255, 232, 168, 0.28)');
        g.addColorStop(1, 'rgba(255, 232, 168, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
        const tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding;
        return tex;
    }

    // ===================== ESCENARIO COSTERO DE CARTAGENA =====================
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const asphaltTex = createAsphaltTexture();
    const roadMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(54, 7.6),
        new THREE.MeshStandardMaterial({
            map: asphaltTex,
            roughness: 0.72,
            metalness: 0.14
        })
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.receiveShadow = true;
    stageGroup.add(roadMesh);

    // Bordillo y malecón cartagenero detrás del bus
    const curbMesh = new THREE.Mesh(
        new THREE.BoxGeometry(54, 0.22, 0.45),
        new THREE.MeshStandardMaterial({ color: '#4c677d', roughness: 0.8 })
    );
    curbMesh.position.set(0, 0.11, -4.0);
    curbMesh.receiveShadow = true;
    stageGroup.add(curbMesh);

    const promenadeMesh = new THREE.Mesh(
        new THREE.BoxGeometry(54, 0.16, 4.2),
        new THREE.MeshStandardMaterial({ color: '#3b4f62', roughness: 0.86 })
    );
    promenadeMesh.position.set(0, 0.08, -6.2);
    promenadeMesh.receiveShadow = true;
    stageGroup.add(promenadeMesh);

    // Franja de agua de la bahía detrás del malecón
    const bayMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(90, 42),
        new THREE.MeshPhysicalMaterial({
            color: '#0e3c5c',
            roughness: 0.22,
            metalness: 0.55,
            clearcoat: 0.85,
            clearcoatRoughness: 0.18
        })
    );
    bayMesh.rotation.x = -Math.PI / 2;
    bayMesh.position.set(0, -0.18, -28);
    stageGroup.add(bayMesh);

    // Muralla histórica baja y silueta arquitectónica de Cartagena al fondo
    const murallaMat = new THREE.MeshStandardMaterial({ color: '#8f694e', roughness: 0.9 });
    const muralla = new THREE.Mesh(new THREE.BoxGeometry(46, 0.85, 0.9), murallaMat);
    muralla.position.set(-2, 0.5, -8.5);
    stageGroup.add(muralla);

    const skylineGroup = new THREE.Group();
    skylineGroup.position.set(0, 0, -24);
    const towerMat = new THREE.MeshStandardMaterial({
        color: '#112c49',
        roughness: 0.72,
        metalness: 0.22,
        emissive: '#091b30',
        emissiveIntensity: 0.45
    });
    const warmWindowMat = new THREE.MeshBasicMaterial({ color: '#ffd485' });

    const skylineSpecs = [
        [-14, 5.2, 2.2], [-11, 7.6, 2.0], [-8.4, 4.1, 1.8], [-5.8, 9.2, 2.4],
        [-2.8, 6.0, 2.1], [2.4, 4.8, 2.0], [5.4, 8.4, 2.2], [8.5, 6.2, 2.1],
        [11.8, 9.8, 2.5], [15.2, 5.5, 2.0]
    ];
    skylineSpecs.forEach(([bx, bh, bw], idx) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 2.0), towerMat);
        b.position.set(bx, bh / 2 - 0.2, (idx % 2) * -1.8);
        skylineGroup.add(b);
        for (let wy = 1.2; wy < bh - 0.8; wy += 1.4) {
            if ((idx + Math.round(wy)) % 2 === 0) {
                const winStrip = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.58, 0.24, 0.08), warmWindowMat);
                winStrip.position.set(bx, wy, (idx % 2) * -1.8 + 1.02);
                skylineGroup.add(winStrip);
            }
        }
    });

    // Silueta emblemática de la Torre del Reloj al fondo central
    const clockBody = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 5.2, 1.7),
        new THREE.MeshStandardMaterial({ color: '#c49664', roughness: 0.82 })
    );
    clockBody.position.set(-0.2, 2.4, 1.6);
    skylineGroup.add(clockBody);
    const clockRoof = new THREE.Mesh(
        new THREE.ConeGeometry(1.35, 2.1, 4),
        new THREE.MeshStandardMaterial({ color: '#9c4b3f', roughness: 0.72 })
    );
    clockRoof.rotation.y = Math.PI / 4;
    clockRoof.position.set(-0.2, 6.0, 1.6);
    skylineGroup.add(clockRoof);
    const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), warmWindowMat);
    clockFace.position.set(-0.2, 4.1, 2.47);
    skylineGroup.add(clockFace);
    stageGroup.add(skylineGroup);

    // Palmeras y faroles del paseo costero
    const palmGroup = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#3b2e28', roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1b5b49', roughness: 0.72 });
    [-12, -4.5, 4.5, 12].forEach((px, idx) => {
        const tree = new THREE.Group();
        tree.position.set(px, 0.16, -6.9);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 4.2, 7), trunkMat);
        trunk.position.y = 2.1;
        trunk.rotation.z = (idx % 2 ? 1 : -1) * 0.08;
        tree.add(trunk);

        for (let f = 0; f < 6; f++) {
            const frond = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.75, 4), leafMat);
            frond.position.set((idx % 2 ? 0.16 : -0.16), 4.15, 0);
            frond.rotation.z = 1.1;
            frond.rotation.y = (f / 6) * Math.PI * 2;
            tree.add(frond);
        }
        palmGroup.add(tree);
    });
    stageGroup.add(palmGroup);

    // Faroles costeros
    const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#22384b', metalness: 0.65, roughness: 0.35 });
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#ffe1a1' });
    const streetLamps = [];
    [-9.5, 0, 9.5].forEach((lx) => {
        const lamp = new THREE.Group();
        lamp.position.set(lx, 0.16, -4.5);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4.4, 8), lampPoleMat);
        pole.position.y = 2.2;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), lampPoleMat);
        arm.position.set(0, 4.35, 0.42);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), lampBulbMat);
        head.position.set(0, 4.26, 0.82);
        lamp.add(pole, arm, head);
        stageGroup.add(lamp);
        streetLamps.push(lamp);
    });

    // ===================== CONSTRUCCIÓN DEL BUS 3D REALISTA =====================
    const busRoot = new THREE.Group();
    scene.add(busRoot);

    const busChassis = new THREE.Group();
    busRoot.add(busChassis);

    const initialPalette = COLOR_PALETTES[currentColorKey];

    // Materiales PBR clave (carrocería animable entre 3 colores)
    const paintMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(initialPalette.paintHex),
        metalness: 0.42,
        roughness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.35
    });

    const roofAccentMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(initialPalette.roofAccentHex),
        metalness: 0.36,
        roughness: 0.32,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18
    });

    const darkSkirtMaterial = new THREE.MeshStandardMaterial({
        color: '#192430',
        metalness: 0.38,
        roughness: 0.52
    });

    const chromeMaterial = new THREE.MeshStandardMaterial({
        color: '#dce5ef',
        metalness: 0.92,
        roughness: 0.16,
        envMapIntensity: 1.4
    });

    const glassMaterial = new THREE.MeshPhysicalMaterial({
        color: '#0e283c',
        metalness: 0.12,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.44,
        envMapIntensity: 1.6
    });

    const interiorSeatMat = new THREE.MeshStandardMaterial({
        color: '#1e3c5c',
        roughness: 0.72,
        metalness: 0.08
    });

    const interiorHeadrestMat = new THREE.MeshStandardMaterial({
        color: '#d4e2ee',
        roughness: 0.65
    });

    // 1) Carcasa inferior esculpida con pasos de rueda arqueados (ExtrudeGeometry)
    const HALF_W = 1.06;
    const lowerShape = new THREE.Shape();
    lowerShape.moveTo(-3.68, 0.36);
    lowerShape.lineTo(-2.58, 0.32);
    lowerShape.absarc(-2.04, 0.36, 0.54, Math.PI, 0, true);
    lowerShape.lineTo(1.60, 0.30);
    lowerShape.absarc(2.14, 0.36, 0.54, Math.PI, 0, true);
    lowerShape.lineTo(3.72, 0.32);
    lowerShape.quadraticCurveTo(3.96, 0.38, 3.98, 0.64);
    lowerShape.lineTo(3.96, 1.24);
    lowerShape.quadraticCurveTo(3.92, 1.44, 3.74, 1.46);
    lowerShape.lineTo(-3.72, 1.46);
    lowerShape.quadraticCurveTo(-3.84, 1.42, -3.84, 1.22);
    lowerShape.lineTo(-3.80, 0.54);
    lowerShape.quadraticCurveTo(-3.78, 0.38, -3.68, 0.36);

    const lowerBodyGeo = new THREE.ExtrudeGeometry(lowerShape, {
        depth: HALF_W * 2 - 0.12,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.06,
        bevelSegments: 4,
        curveSegments: 22
    });
    lowerBodyGeo.translate(0, 0, -(HALF_W - 0.06));
    const lowerBodyMesh = new THREE.Mesh(lowerBodyGeo, paintMaterial);
    lowerBodyMesh.castShadow = true;
    lowerBodyMesh.receiveShadow = true;
    busChassis.add(lowerBodyMesh);

    // 2) Faldón inferior aerodinámico y guardabarros oscuros internos
    const wheelWellMat = new THREE.MeshStandardMaterial({ color: '#0b1016', roughness: 0.95 });
    [-2.04, 2.14].forEach((axX) => {
        const liner = new THREE.Mesh(
            new THREE.CylinderGeometry(0.54, 0.54, 2.02, 22, 1, false, 0, Math.PI),
            wheelWellMat
        );
        liner.rotation.x = Math.PI / 2;
        liner.rotation.z = Math.PI / 2;
        liner.position.set(axX, 0.36, 0);
        busChassis.add(liner);

        // Moldura semicircular exterior sobre cada arco de rueda
        [-1, 1].forEach((sideZ) => {
            const flare = new THREE.Mesh(
                new THREE.TorusGeometry(0.555, 0.036, 8, 22, Math.PI),
                darkSkirtMaterial
            );
            flare.position.set(axX, 0.37, sideZ * 1.07);
            busChassis.add(flare);
        });
    });

    // Piso oscuro y parachoques delantero/trasero
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.14, 1.96), darkSkirtMaterial);
    floorDeck.position.set(0.06, 0.64, 0);
    busChassis.add(floorDeck);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 2.16), darkSkirtMaterial);
    frontBumper.position.set(3.92, 0.48, 0);
    frontBumper.castShadow = true;
    busChassis.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 2.16), darkSkirtMaterial);
    rearBumper.position.set(-3.76, 0.50, 0);
    rearBumper.castShadow = true;
    busChassis.add(rearBumper);

    // Moldura cromada lateral
    [-1, 1].forEach((sideZ) => {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.045, 0.04), chromeMaterial);
        trim.position.set(0.04, 1.44, sideZ * 1.075);
        busChassis.add(trim);
    });

    // 3) Techo esculpido + frente superior con inclinación aerodinámica + pilares
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-3.80, 2.42);
    roofShape.lineTo(3.48, 2.42);
    roofShape.quadraticCurveTo(3.64, 2.52, 3.44, 2.74);
    roofShape.quadraticCurveTo(3.26, 2.86, 2.88, 2.87);
    roofShape.lineTo(-3.44, 2.87);
    roofShape.quadraticCurveTo(-3.78, 2.84, -3.82, 2.62);
    roofShape.closePath();

    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
        depth: HALF_W * 2 - 0.14,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 4,
        curveSegments: 16
    });
    roofGeo.translate(0, 0, -(HALF_W - 0.07));
    const roofMesh = new THREE.Mesh(roofGeo, paintMaterial);
    roofMesh.castShadow = true;
    busChassis.add(roofMesh);

    // Franja superior frontal del letrero LED + visera (grupo inclinado en Z para evitar ambigüedad Euler)
    const frontFaceGroup = new THREE.Group();
    frontFaceGroup.position.set(3.64, 2.02, 0);
    frontFaceGroup.rotation.z = 0.26;
    busChassis.add(frontFaceGroup);

    const ledBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.25, 1.54),
        new THREE.MeshStandardMaterial({ color: '#0b121a', roughness: 0.4 })
    );
    ledBox.position.set(-0.02, 0.56, 0);
    frontFaceGroup.add(ledBox);

    const ledScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.46, 0.21),
        new THREE.MeshBasicMaterial({ map: createLedMatrixTexture() })
    );
    ledScreen.position.set(0.075, 0.56, 0);
    ledScreen.rotation.y = Math.PI / 2;
    frontFaceGroup.add(ledScreen);

    // Unidad de Aire Acondicionado en el techo con rejillas y carcasas
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.26, 1.38), roofAccentMaterial);
    acPod.position.set(-0.35, 3.01, 0);
    acPod.castShadow = true;
    busChassis.add(acPod);

    const acCap = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.08, 1.24),
        new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.2 })
    );
    acCap.position.set(-0.35, 3.16, 0);
    busChassis.add(acCap);

    [-1.0, -0.35, 0.3].forEach((fx) => {
        const fanRing = new THREE.Mesh(
            new THREE.CylinderGeometry(0.24, 0.24, 0.04, 16),
            darkSkirtMaterial
        );
        fanRing.position.set(fx, 3.20, 0);
        busChassis.add(fanRing);
    });

    // Escotilla delantera de ventilación y antena GPS trasera
    const roofHatch = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.06, 0.72),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4 })
    );
    roofHatch.position.set(1.85, 2.94, 0);
    busChassis.add(roofHatch);

    const gpsFin = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), darkSkirtMaterial);
    gpsFin.position.set(-2.95, 3.01, 0);
    gpsFin.rotation.z = 0.28;
    busChassis.add(gpsFin);

    // 4) Pilares de cabina (A, B y traseros) + Marcos de ventanas
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#111b24', roughness: 0.35, metalness: 0.45 });

    // Pilares delanteros inclinados (A-pillar)
    [-0.98, 0.98].forEach((pz) => {
        const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.08, 0.1), pillarMat);
        aPillar.position.set(3.64, 1.94, pz);
        aPillar.rotation.z = 0.27;
        busChassis.add(aPillar);
    });

    // Pilares laterales divisorios entre ventanas
    [-3.1, -1.88, -0.66, 0.56, 1.78, 2.74].forEach((px) => {
        [-1.02, 1.02].forEach((pz) => {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.0, 0.06), pillarMat);
            p.position.set(px, 1.94, pz);
            busChassis.add(p);
        });
    });

    // Pilar C trasero pintado sólido para aspecto de bus moderno real
    [-1, 1].forEach((sideZ) => {
        const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.02, 0.08), paintMaterial);
        cPillar.position.set(-3.55, 1.94, sideZ * 1.0);
        busChassis.add(cPillar);
    });

    const rearHeader = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 2.02), paintMaterial);
    rearHeader.position.set(-3.79, 2.34, 0);
    busChassis.add(rearHeader);

    // 5) Cristalería panorámica transparente
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 1.05), glassMaterial);
    windshield.position.set(0.03, -0.08, 0);
    windshield.rotation.y = Math.PI / 2;
    frontFaceGroup.add(windshield);

    // Ventanas laterales continuas por ambos costados
    [-1, 1].forEach((sideZ) => {
        const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(6.75, 0.96, 0.03), glassMaterial);
        sideGlass.position.set(0.05, 1.94, sideZ * 1.01);
        busChassis.add(sideGlass);
    });

    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.78), glassMaterial);
    rearGlass.position.set(-3.84, 1.88, 0);
    rearGlass.rotation.y = -Math.PI / 2;
    busChassis.add(rearGlass);

    // Puerta acristalada lateral derecha lado acera (+Z = 1.04) con barra divisora y peldaño iluminado
    const doorFrame = new THREE.Mesh(
        new THREE.BoxGeometry(0.94, 2.04, 0.055),
        new THREE.MeshStandardMaterial({ color: '#1b2b39', roughness: 0.4, metalness: 0.45 })
    );
    doorFrame.position.set(2.96, 1.44, 1.04);
    busChassis.add(doorFrame);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.72, 0.065), glassMaterial);
    doorGlass.position.set(2.96, 1.48, 1.04);
    busChassis.add(doorGlass);
    const doorCrossBar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.075), chromeMaterial);
    doorCrossBar.position.set(2.96, 1.46, 1.045);
    busChassis.add(doorCrossBar);
    const stepGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.78, 0.05, 0.22),
        new THREE.MeshBasicMaterial({ color: '#ffe39b' })
    );
    stepGlow.position.set(2.96, 0.44, 0.94);
    busChassis.add(stepGlow);

    // 6) Interior visible a través del vidrio: asientos, pasamanos y cabina del conductor
    const seatBaseGeo = new THREE.BoxGeometry(0.38, 0.12, 0.42);
    const seatBackGeo = new THREE.BoxGeometry(0.11, 0.52, 0.40);
    const headrestGeo = new THREE.BoxGeometry(0.09, 0.16, 0.28);
    const poleGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.74, 8);

    const interiorGroup = new THREE.Group();
    for (let sx = -2.9; sx <= 2.1; sx += 0.82) {
        [-0.58, 0.58].forEach((sz) => {
            const seat = new THREE.Group();
            seat.position.set(sx, 0.98, sz);
            const cushion = new THREE.Mesh(seatBaseGeo, interiorSeatMat);
            const backrest = new THREE.Mesh(seatBackGeo, interiorSeatMat);
            backrest.position.set(-0.14, 0.26, 0);
            backrest.rotation.z = 0.12;
            const head = new THREE.Mesh(headrestGeo, interiorHeadrestMat);
            head.position.set(-0.19, 0.56, 0);
            seat.add(cushion, backrest, head);
            interiorGroup.add(seat);
        });
    }

    // Pasamanos verticales y barras horizontales del techo
    [-2.0, -0.4, 1.2, 2.3].forEach((px) => {
        [-0.3, 0.3].forEach((pz) => {
            const pole = new THREE.Mesh(poleGeo, chromeMaterial);
            pole.position.set(px, 1.56, pz);
            interiorGroup.add(pole);
        });
    });

    [-0.3, 0.3].forEach((pz) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 5.2, 8), chromeMaterial);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(-0.1, 2.38, pz);
        interiorGroup.add(rail);
    });

    // Puesto del conductor lado izquierdo (-Z) en Colombia, tablero iluminado y volante
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.85), darkSkirtMaterial);
    dash.position.set(3.45, 1.22, -0.45);
    const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.026, 8, 18), darkSkirtMaterial);
    wheelRing.position.set(3.22, 1.48, -0.45);
    wheelRing.rotation.y = Math.PI / 2;
    wheelRing.rotation.x = 0.42;
    const cabinStrip = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.04, 0.18),
        new THREE.MeshBasicMaterial({ color: '#fff3d1' })
    );
    cabinStrip.position.set(-0.1, 2.52, 0);
    interiorGroup.add(dash, wheelRing, cabinStrip);
    busChassis.add(interiorGroup);

    const cabinLight = new THREE.PointLight('#ffe8b6', 0.65, 5.5);
    cabinLight.position.set(0.4, 2.32, 0);
    busChassis.add(cabinLight);

    // 7) Paneles de decoración lateral (Livery dinámica actualizable con los 3 colores)
    let currentLiveryTex = createLiveryTexture(initialPalette);
    const liveryMat = new THREE.MeshStandardMaterial({
        map: currentLiveryTex,
        transparent: true,
        roughness: 0.32,
        metalness: 0.25,
        depthWrite: false
    });
    const liveryLeft = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.12), liveryMat);
    liveryLeft.position.set(0.05, 0.94, 1.078);
    const liveryRight = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.12), liveryMat);
    liveryRight.position.set(0.05, 0.94, -1.078);
    liveryRight.rotation.y = Math.PI;
    busChassis.add(liveryLeft, liveryRight);

    // 8) Parrilla frontal, placa de Cartagena, limpiaparabrisas y espejos retrovisores
    const grille = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.26, 0.98),
        new THREE.MeshStandardMaterial({ color: '#101820', metalness: 0.65, roughness: 0.4 })
    );
    grille.position.set(3.99, 0.84, 0);
    busChassis.add(grille);

    const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 1.08), chromeMaterial);
    chromeBar.position.set(4.0, 0.98, 0);
    busChassis.add(chromeBar);

    const plateTex = createPlateTexture('CTG·048');
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.45 });
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.48), plateMat);
    frontPlate.position.set(4.06, 0.56, 0);
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.48), plateMat);
    rearPlate.position.set(-3.89, 0.64, 0);
    busChassis.add(frontPlate, rearPlate);

    // Limpiaparabrisas apoyados sobre el parabrisas inclinado
    [-0.36, 0.38].forEach((wz) => {
        const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.56, 0.03), darkSkirtMaterial);
        wiper.position.set(0.04, -0.34, wz);
        wiper.rotation.x = 0.65;
        frontFaceGroup.add(wiper);
    });

    // Espejos retrovisores aerodinámicos con carcasa del color del bus
    [-1, 1].forEach((sideZ) => {
        const mirrorGroup = new THREE.Group();
        mirrorGroup.position.set(3.66, 1.88, sideZ * 1.04);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.22), darkSkirtMaterial);
        arm.position.set(0.12, 0.06, sideZ * 0.08);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), paintMaterial);
        cap.position.set(0.22, -0.04, sideZ * 0.17);
        const glassFace = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.28), chromeMaterial);
        glassFace.position.set(0.145, -0.04, sideZ * 0.17);
        glassFace.rotation.y = -Math.PI / 2;
        mirrorGroup.add(arm, cap, glassFace);
        busChassis.add(mirrorGroup);
    });

    // 9) Ópticas: faros delanteros LED, proyección en asfalto, luces de freno y marcadores laterales
    const headlightMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#fff4c8',
        emissiveIntensity: 2.2,
        roughness: 0.1
    });
    const drlMat = new THREE.MeshBasicMaterial({ color: '#c4f2ff' });
    const amberLedMat = new THREE.MeshBasicMaterial({ color: '#ffae2b' });
    const tailLedMat = new THREE.MeshStandardMaterial({
        color: '#8f1119',
        emissive: '#ff2b3a',
        emissiveIntensity: 1.5
    });

    const beamGlowMat = new THREE.MeshBasicMaterial({
        map: createBeamGlowTexture(),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending
    });

    const headSpotLight = new THREE.SpotLight('#fff0c4', 1.8, 15, Math.PI / 4, 0.65, 1.4);
    headSpotLight.position.set(3.9, 1.0, 0);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(10.5, 0, 0);
    busChassis.add(headSpotLight, spotTarget);
    headSpotLight.target = spotTarget;

    [-0.78, 0.78].forEach((lz) => {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.34), darkSkirtMaterial);
        pod.position.set(3.99, 0.80, lz);
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.24), headlightMat);
        bulb.position.set(4.0, 0.79, lz);
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.035, 0.30), drlMat);
        drl.position.set(4.0, 0.89, lz);
        busChassis.add(pod, bulb, drl);

        // Proyección luminosa sobre el pavimento
        const beamPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.9), beamGlowMat);
        beamPlane.rotation.x = -Math.PI / 2;
        beamPlane.position.set(6.8, 0.02, lz * 0.9);
        busRoot.add(beamPlane);

        // Luces traseras LED
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.22), tailLedMat);
        tail.position.set(-3.86, 0.96, lz * 1.05);
        busChassis.add(tail);
    });

    // Luces ámbar laterales de gálibo
    [-2.7, -0.8, 1.1, 3.0].forEach((mx) => {
        [-1, 1].forEach((sideZ) => {
            const marker = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.03), amberLedMat);
            marker.position.set(mx, 0.50, sideZ * 1.075);
            busChassis.add(marker);
        });
    });

    // 10) Ruedas de alta definición (neumáticos con banda, llantas 5 radios, frenos de disco + pinzas)
    const wheels = [];
    const tireBumpTex = createTireBumpTexture();
    const tireMat = new THREE.MeshStandardMaterial({
        color: '#171b21',
        roughness: 0.82,
        metalness: 0.08,
        bumpMap: tireBumpTex,
        bumpScale: 0.025
    });
    const rimMat = new THREE.MeshStandardMaterial({
        color: '#dce5f0',
        metalness: 0.88,
        roughness: 0.2
    });
    const rotorMat = new THREE.MeshStandardMaterial({
        color: '#738291',
        metalness: 0.85,
        roughness: 0.32
    });
    const caliperMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(initialPalette.caliperHex),
        metalness: 0.55,
        roughness: 0.35
    });

    const wheelPositions = [
        [2.14, 0.44, 0.95],
        [2.14, 0.44, -0.95],
        [-2.04, 0.44, 0.95],
        [-2.04, 0.44, -0.95]
    ];

    wheelPositions.forEach(([wx, wy, wz]) => {
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(wx, wy, wz);
        const sideSign = wz > 0 ? 1 : -1;

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.28, 28), tireMat);
        tire.rotation.x = Math.PI / 2;
        tire.castShadow = true;
        wheelGroup.add(tire);

        const rimOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.295, 22), rimMat);
        rimOuter.rotation.x = Math.PI / 2;
        wheelGroup.add(rimOuter);

        const rimDish = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.305, 22), darkSkirtMaterial);
        rimDish.rotation.x = Math.PI / 2;
        wheelGroup.add(rimDish);

        for (let s = 0; s < 5; s++) {
            const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.43, 0.04), rimMat);
            spoke.rotation.z = (s / 5) * Math.PI;
            spoke.position.z = sideSign * 0.145;
            wheelGroup.add(spoke);
        }

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.32, 14), chromeMaterial);
        hub.rotation.x = Math.PI / 2;
        wheelGroup.add(hub);

        // Disco y mordaza de freno detrás de los radios
        const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.05, 18), rotorMat);
        rotor.rotation.x = Math.PI / 2;
        rotor.position.z = sideSign * 0.09;
        wheelGroup.add(rotor);

        const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.09), caliperMat);
        caliper.position.set(0.11, 0.08, sideSign * 0.09);
        wheelGroup.add(caliper);

        busRoot.add(wheelGroup);
        wheels.push(wheelGroup);
    });

    // Sombra suave debajo del chasis para anclaje realista
    const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(8.5, 3.0),
        new THREE.MeshBasicMaterial({
            color: '#030811',
            transparent: true,
            opacity: 0.56,
            depthWrite: false
        })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0.05, 0.015, 0);
    busRoot.add(shadowPlane);

    // ===================== ANIMACIÓN DE COLOR Y CÁMARA INTERACTIVA =====================
    const paintTarget = new THREE.Color(initialPalette.paintHex);
    const roofTarget = new THREE.Color(initialPalette.roofAccentHex);
    const caliperTarget = new THREE.Color(initialPalette.caliperHex);
    const rimLightTarget = new THREE.Color(initialPalette.envHue);

    onThreeColorUpdate = (palette) => {
        paintTarget.set(palette.paintHex);
        roofTarget.set(palette.roofAccentHex);
        caliperTarget.set(palette.caliperHex);
        rimLightTarget.set(palette.envHue);

        const nextLiveryTex = createLiveryTexture(palette);
        const oldTex = currentLiveryTex;
        currentLiveryTex = nextLiveryTex;
        liveryMat.map = nextLiveryTex;
        liveryMat.needsUpdate = true;
        if (oldTex) oldTex.dispose();
        renderIfStatic();
    };

    onThreeLightsUpdate = (enabled) => {
        headlightMat.emissiveIntensity = enabled ? 2.2 : 0.35;
        headSpotLight.intensity = enabled ? 1.85 : 0.25;
        beamGlowMat.opacity = enabled ? 0.42 : 0.06;
        drlMat.color.set(enabled ? '#c4f2ff' : '#4a7a8a');
        renderIfStatic();
    };

    let targetYaw = VIEW_PRESETS.hero.yaw;
    let targetPitch = VIEW_PRESETS.hero.pitch;
    let targetZoom = VIEW_PRESETS.hero.zoom;
    let currentYaw = targetYaw;
    let currentPitch = targetPitch;
    let currentZoom = targetZoom;

    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragYawOrigin = targetYaw;
    let dragPitchOrigin = targetPitch;
    let lastInteractionTime = 0;

    onThreeViewUpdate = (preset) => {
        targetYaw = preset.yaw;
        targetPitch = preset.pitch;
        targetZoom = preset.zoom;
        lastInteractionTime = performance.now();
        renderIfStatic();
    };

    canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragYawOrigin = targetYaw;
        dragPitchOrigin = targetPitch;
        lastInteractionTime = performance.now();
        stage.classList.add('is-dragging');
        canvas.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        targetYaw = dragYawOrigin - dx * 0.0068;
        targetPitch = Math.max(0.03, Math.min(0.42, dragPitchOrigin + dy * 0.0038));
        lastInteractionTime = performance.now();
        renderIfStatic();
    });

    const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        stage.classList.remove('is-dragging');
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Ajuste de tamaño y renderizado responsivo
    function resizeScene() {
        const rect = stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const maxDpr = window.matchMedia('(max-width: 720px)').matches ? 1.25 : 1.75;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
        renderer.setSize(rect.width, rect.height, false);
        camera.aspect = rect.width / rect.height;

        // Desplazamiento de perspectiva sutil en escritorio para balancear copy a la izquierda
        if (rect.width >= 820) {
            camera.setViewOffset(rect.width, rect.height, -rect.width * 0.08, 0, rect.width, rect.height);
        } else {
            camera.clearViewOffset();
        }
        camera.updateProjectionMatrix();
        renderFrame(0.016, true);
    }

    let resizeObserver = null;
    if ('ResizeObserver' in window) {
        resizeObserver = new ResizeObserver(resizeScene);
        resizeObserver.observe(stage);
    }
    window.addEventListener('resize', resizeScene);

    // Bucle eficiente: se detiene si sale de pantalla o la pestaña está oculta
    let rafId = 0;
    let isVisible = true;
    let clockTime = 0;
    let lastTimestamp = performance.now();

    function renderFrame(dt, forceCameraSnap = false) {
        const reduced = isReducedMotion();
        const factor = forceCameraSnap ? 1 : Math.min(1, dt * 6.5);

        // Transición suave de pintura hacia el color elegido
        paintMaterial.color.lerp(paintTarget, forceCameraSnap ? 1 : Math.min(1, dt * 7.5));
        roofAccentMaterial.color.lerp(roofTarget, forceCameraSnap ? 1 : Math.min(1, dt * 7.5));
        caliperMat.color.lerp(caliperTarget, forceCameraSnap ? 1 : Math.min(1, dt * 7.5));
        rimLight.color.lerp(rimLightTarget, forceCameraSnap ? 1 : Math.min(1, dt * 4.5));

        const now = performance.now();
        const idleAutoOrbit = !reduced && !dragging && (now - lastInteractionTime > 4500);
        const displayYaw = idleAutoOrbit
            ? targetYaw + Math.sin(clockTime * 0.36) * 0.24
            : targetYaw;

        currentYaw += (displayYaw - currentYaw) * factor;
        currentPitch += (targetPitch - currentPitch) * factor;
        currentZoom += (targetZoom - currentZoom) * factor;

        const baseRadius = camera.aspect < 1.15 ? 10.6 : 9.1;
        const radius = baseRadius * currentZoom;
        const camX = Math.sin(currentYaw) * Math.cos(currentPitch) * radius;
        const camY = 1.38 + Math.sin(currentPitch) * radius;
        const camZ = Math.cos(currentYaw) * Math.cos(currentPitch) * radius;

        camera.position.set(camX, camY, camZ);
        camera.lookAt(0.25, 1.38, 0);

        if (!reduced) {
            const roadSpeed = 1.9;
            asphaltTex.offset.x = (asphaltTex.offset.x + dt * 0.28 * roadSpeed) % 1;
            const wheelSpin = dt * 3.1;
            wheels.forEach((wheel) => {
                wheel.rotation.z -= wheelSpin;
            });
            // Suspensión sutil realista sobre asfalto
            busChassis.position.y = Math.sin(clockTime * 5.2) * 0.012;
            busChassis.rotation.z = Math.sin(clockTime * 2.6) * 0.004;

            // Desplazamiento suave del paisaje costero para reforzar movimiento
            palmGroup.children.forEach((tree) => {
                tree.position.x -= dt * 2.1;
                if (tree.position.x < -16) tree.position.x = 16;
            });
            streetLamps.forEach((lamp) => {
                lamp.position.x -= dt * 2.1;
                if (lamp.position.x < -15) lamp.position.x = 15;
            });
        } else {
            busChassis.position.y = 0;
            busChassis.rotation.z = 0;
        }

        renderer.render(scene, camera);
    }

    function tick(now) {
        rafId = 0;
        if (!isVisible || document.hidden) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;
        clockTime += dt;
        renderFrame(dt);
        if (!isReducedMotion() || dragging || Math.abs(targetYaw - currentYaw) > 0.002) {
            rafId = window.requestAnimationFrame(tick);
        }
    }

    function startLoop() {
        if (!rafId && isVisible && !document.hidden) {
            lastTimestamp = performance.now();
            rafId = window.requestAnimationFrame(tick);
        }
    }

    function renderIfStatic() {
        if (isReducedMotion()) {
            renderFrame(0.016, true);
        } else {
            startLoop();
        }
    }

    if ('IntersectionObserver' in window) {
        const visObserver = new IntersectionObserver((entries) => {
            isVisible = entries[0]?.isIntersecting ?? true;
            if (isVisible) {
                startLoop();
            } else if (rafId) {
                window.cancelAnimationFrame(rafId);
                rafId = 0;
            }
        }, { threshold: 0.05 });
        visObserver.observe(stage);
    }

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && isVisible) startLoop();
    });

    window.addEventListener('bustraker:accessibility-changed', () => {
        if (isReducedMotion()) {
            renderFrame(0.016, true);
        } else {
            startLoop();
        }
    });

    resizeScene();
    startLoop();
})();
