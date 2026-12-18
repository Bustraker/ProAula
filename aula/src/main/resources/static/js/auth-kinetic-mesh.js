/**
 * Bustraker - Motor Visual Costero de Cartagena
 * Escena atmosférica viva con la Bahía de Cartagena, Torre del Reloj,
 * Las Murallas, palmeras costeras, paraderos iluminados y busetas animadas.
 *
 * Se adapta de forma natural al contexto de cada página:
 * - Inicio de Sesión ("login"): Atardecer/noche serena en el Paradero Centro;
 *   tu buseta llega, hace parada de abordaje y parte al iniciar sesión.
 * - Registro ("register"): Amanecer caribeño sobre la Bahía; cada paso del
 *   formulario ilumina un nuevo paradero de Cartagena y avanza tu primera buseta.
 */
(function (global) {
    'use strict';

    function initCartagenaTransitScene() {
        var canvas = document.getElementById('kineticCanvas');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.id = 'kineticCanvas';
            canvas.className = 'kinetic-canvas';
            canvas.setAttribute('aria-hidden', 'true');
            document.body.prepend(canvas);
        }

        var ctx = canvas.getContext('2d');
        if (!ctx) return;

        var mode = document.body.getAttribute('data-auth-context') === 'register'
            ? 'register'
            : 'login';
        var routeSvg = document.querySelector('.route-map');
        var loginRouteMotion = document.getElementById('loginRouteMotion');
        var loginRouteBus = document.getElementById('loginRouteBus');
        var prefersReducedMotion = Boolean(
            window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        );

        var width = 0;
        var height = 0;
        var dpr = 1;
        var animId = null;
        var lastTime = performance.now();
        var elapsed = 0;

        // Estado interactivo del usuario
        var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
        var isTyping = false;
        var isHoveringSubmit = false;
        var isSubmitting = false;
        var activeInputFocus = '';

        // Progreso específico de Registro (0.0 a 1.0)
        var registerProgress = 0;
        var targetRegisterProgress = 0;
        var registerStage = 0;

        // Entidades del mundo
        var stars = [];
        var clouds = [];
        var bocagrandeTowers = [];
        var palms = [];
        var motes = [];
        var boulevardBuses = [];
        var drawOrderBuses = [];
        var sailboat = { x: 0.62, speed: 0.0045, bobPhase: 0 };

        // Colores reales inspirados en busetas de Cartagena + Bustraker
        var LIVERIES = [
            { body: '#f4f7f9', stripe1: '#0d9488', stripe2: '#f59e0b', roof: '#ffffff', sign: 'BOCAGRANDE', accent: '#2dd4bf' },
            { body: '#fbf7ef', stripe1: '#e11d48', stripe2: '#fb923c', roof: '#fffbeb', sign: 'CENTRO', accent: '#fbbf24' },
            { body: '#f0f7fc', stripe1: '#0284c7', stripe2: '#10b981', roof: '#ffffff', sign: 'MANGA', accent: '#38bdf8' },
            { body: '#f8fafc', stripe1: '#0f766e', stripe2: '#fbbf24', roof: '#ffffff', sign: 'CRESPO', accent: '#34d399' }
        ];

        function clamp(v, min, max) {
            return Math.max(min, Math.min(max, v));
        }

        function lerp(a, b, t) {
            return a + (b - a) * t;
        }

        function roundedRectPath(x, y, w, h, r) {
            var radius = Math.min(r, w / 2, h / 2);
            ctx.beginPath();
            ctx.moveTo(x + radius, y);
            ctx.lineTo(x + w - radius, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
            ctx.lineTo(x + w, y + h - radius);
            ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
            ctx.lineTo(x + radius, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
            ctx.lineTo(x, y + radius);
            ctx.quadraticCurveTo(x, y, x + radius, y);
            ctx.closePath();
        }

        function resize() {
            width = window.innerWidth;
            height = window.innerHeight;
            dpr = Math.min(window.devicePixelRatio || 1, width < 640 ? 1.25 : 1.5);
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            canvas.style.width = width + 'px';
            canvas.style.height = height + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            generateWorld();
        }

        function generateWorld() {
            stars = [];
            var starCount = width < 640 ? 45 : 85;
            for (var i = 0; i < starCount; i++) {
                stars.push({
                    x: Math.random(),
                    y: 0.03 + Math.random() * 0.34,
                    size: 0.7 + Math.random() * 1.4,
                    phase: Math.random() * Math.PI * 2,
                    speed: 0.8 + Math.random() * 1.6,
                    warm: Math.random() > 0.72
                });
            }

            clouds = [];
            for (var c = 0; c < 7; c++) {
                clouds.push({
                    x: Math.random(),
                    y: 0.1 + Math.random() * 0.22,
                    scale: 0.65 + Math.random() * 0.9,
                    speed: 0.002 + Math.random() * 0.003,
                    opacity: 0.06 + Math.random() * 0.07
                });
            }

            // Torres de Bocagrande & Castillogrande (península derecha)
            bocagrandeTowers = [
                { rx: 0.68, w: 18, h: 46, windows: 5, beacon: false, tier: true },
                { rx: 0.705, w: 22, h: 68, windows: 8, beacon: true, tier: false },
                { rx: 0.732, w: 26, h: 92, windows: 11, beacon: true, tier: true },
                { rx: 0.76, w: 20, h: 58, windows: 7, beacon: false, tier: false },
                { rx: 0.785, w: 28, h: 108, windows: 13, beacon: true, tier: true },
                { rx: 0.816, w: 22, h: 76, windows: 9, beacon: false, tier: false },
                { rx: 0.842, w: 24, h: 86, windows: 10, beacon: true, tier: true },
                { rx: 0.87, w: 19, h: 54, windows: 6, beacon: false, tier: false },
                { rx: 0.896, w: 25, h: 72, windows: 8, beacon: true, tier: false },
                { rx: 0.925, w: 20, h: 48, windows: 5, beacon: false, tier: false },
                { rx: 0.955, w: 22, h: 62, windows: 7, beacon: false, tier: true }
            ];

            // Palmeras reales a lo largo del Malecón (izquierda y derecha)
            palms = [
                { rx: 0.05, h: 74, lean: -14, phase: 0.2, fronds: 8 },
                { rx: 0.11, h: 88, lean: 10, phase: 1.5, fronds: 9 },
                { rx: 0.24, h: 66, lean: 14, phase: 2.7, fronds: 7 },
                { rx: 0.74, h: 76, lean: -12, phase: 0.9, fronds: 8 },
                { rx: 0.83, h: 94, lean: 12, phase: 2.1, fronds: 9 },
                { rx: 0.91, h: 70, lean: -8, phase: 3.4, fronds: 8 },
                { rx: 0.96, h: 84, lean: 15, phase: 4.2, fronds: 8 }
            ];

            // Motas cálidas de brisa costera
            motes = [];
            var moteCount = width < 640 ? 18 : 34;
            for (var m = 0; m < moteCount; m++) {
                motes.push({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    vx: 10 + Math.random() * 18,
                    vy: -4 - Math.random() * 8,
                    r: 0.9 + Math.random() * 1.8,
                    phase: Math.random() * Math.PI * 2,
                    gold: Math.random() > 0.45
                });
            }

            // Busetas en el bulevar costero
            if (mode === 'login') {
                boulevardBuses = [
                    {
                        isHero: true,
                        x: -0.08,
                        laneOffset: 6,
                        dir: 1,
                        baseSpeed: 0.055,
                        speed: 0.055,
                        livery: LIVERIES[0],
                        scale: width < 640 ? 0.76 : 1.0,
                        state: 'cruising', // cruising -> braking -> boarded -> departing
                        dwellTimer: 0,
                        wheelAngle: 0,
                        doorGlow: 0
                    },
                    {
                        isHero: false,
                        x: 0.85,
                        laneOffset: -12,
                        dir: -1,
                        baseSpeed: 0.044,
                        speed: 0.044,
                        livery: LIVERIES[1],
                        scale: width < 640 ? 0.68 : 0.88,
                        state: 'cruising',
                        dwellTimer: 0,
                        wheelAngle: 0,
                        doorGlow: 0
                    }
                ];
            } else {
                // Modo Registro: Buseta principal en terminal esperando que el viajero complete su ruta
                boulevardBuses = [
                    {
                        isHero: true,
                        x: 0.14,
                        laneOffset: 6,
                        dir: 1,
                        baseSpeed: 0.045,
                        speed: 0,
                        livery: LIVERIES[3],
                        scale: width < 640 ? 0.76 : 1.0,
                        state: 'register-sync',
                        dwellTimer: 0,
                        wheelAngle: 0,
                        doorGlow: 0.7
                    },
                    {
                        isHero: false,
                        x: 0.92,
                        laneOffset: -12,
                        dir: -1,
                        baseSpeed: 0.036,
                        speed: 0.036,
                        livery: LIVERIES[2],
                        scale: width < 640 ? 0.66 : 0.86,
                        state: 'cruising',
                        dwellTimer: 0,
                        wheelAngle: 0,
                        doorGlow: 0
                    }
                ];
            }

            drawOrderBuses = boulevardBuses.slice().sort(function (a, b) {
                return a.laneOffset - b.laneOffset;
            });
        }

        // ===================== CÁLCULO DE COORDENADAS PRINCIPALES =====================
        function getLayoutMetrics() {
            var horizonY = height * (width < 640 ? 0.36 : 0.44);
            var bayBottomY = horizonY + clamp(height * 0.16, 85, 145);
            var boulevardY = bayBottomY + clamp(height * 0.10, 56, 95);
            var torreX = width < 960
                ? width * 0.16
                : clamp(width * 0.15, 110, width * 0.24);
            var paraderoX = width < 960
                ? width * 0.28
                : clamp(torreX + 108, 210, width * 0.31);

            return {
                horizonY: horizonY,
                bayBottomY: bayBottomY,
                boulevardY: boulevardY,
                torreX: torreX,
                paraderoX: paraderoX
            };
        }

        // ===================== DIBUJO DEL CIELO, LUNA/AMANECER Y NUBES =====================
        function drawSky(m, px, py) {
            var skyBottom = m.horizonY + 20;
            var grad = ctx.createLinearGradient(0, 0, 0, skyBottom);

            if (mode === 'login') {
                grad.addColorStop(0, '#040e1d');
                grad.addColorStop(0.45, '#09213c');
                grad.addColorStop(0.78, '#103754');
                grad.addColorStop(1, '#26465c');
            } else {
                // Amanecer en Cartagena que se ilumina suavemente con el progreso del registro
                var p = registerProgress;
                grad.addColorStop(0, p > 0.6 ? '#071b33' : '#051225');
                grad.addColorStop(0.48, p > 0.5 ? '#0e3c59' : '#0a2944');
                grad.addColorStop(0.8, p > 0.4 ? '#15546b' : '#103c52');
                grad.addColorStop(1, p > 0.3 ? '#3b5861' : '#1c3c4f');
            }

            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, skyBottom);

            // Resplandor costero sobre el horizonte (Atardecer en Login / Amanecer en Registro)
            var sunX = mode === 'login' ? width * 0.72 + px * 6 : width * 0.28 + px * 6;
            var sunY = m.horizonY - (mode === 'register' ? registerProgress * 22 : 4);
            var glowRadius = width * (mode === 'register' ? 0.42 + registerProgress * 0.18 : 0.48);
            var horizonGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, glowRadius);

            if (mode === 'login') {
                horizonGlow.addColorStop(0, 'rgba(251, 146, 60, 0.24)');
                horizonGlow.addColorStop(0.35, 'rgba(245, 158, 11, 0.10)');
                horizonGlow.addColorStop(0.7, 'rgba(45, 212, 191, 0.05)');
                horizonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            } else {
                var dawnAlpha = 0.18 + registerProgress * 0.24;
                horizonGlow.addColorStop(0, 'rgba(253, 224, 130, ' + (dawnAlpha + 0.08).toFixed(3) + ')');
                horizonGlow.addColorStop(0.35, 'rgba(251, 146, 60, ' + (dawnAlpha * 0.6).toFixed(3) + ')');
                horizonGlow.addColorStop(0.72, 'rgba(45, 212, 191, 0.08)');
                horizonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            }

            ctx.fillStyle = horizonGlow;
            ctx.fillRect(0, 0, width, skyBottom);

            // Estrellas suaves (se atenúan en Registro conforme amanece)
            var starFade = mode === 'login' ? 1 : (1 - registerProgress * 0.65);
            for (var i = 0; i < stars.length; i++) {
                var st = stars[i];
                var sy = st.y * height + py * 3;
                if (sy > m.horizonY - 12) continue;
                var twinkle = 0.45 + 0.55 * Math.sin(elapsed * st.speed + st.phase);
                var alpha = twinkle * 0.65 * starFade;
                ctx.fillStyle = st.warm
                    ? 'rgba(254, 243, 199, ' + alpha.toFixed(3) + ')'
                    : 'rgba(186, 230, 253, ' + alpha.toFixed(3) + ')';
                ctx.beginPath();
                ctx.arc(st.x * width + px * 3, sy, st.size, 0, Math.PI * 2);
                ctx.fill();
            }

            // Luna creciente en Login / Sol naciente sutil en Registro
            if (mode === 'login') {
                var moonX = width * 0.84 + px * 5;
                var moonY = height * 0.14 + py * 4;
                var moonHalo = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 68);
                moonHalo.addColorStop(0, 'rgba(254, 249, 195, 0.28)');
                moonHalo.addColorStop(0.45, 'rgba(186, 230, 253, 0.08)');
                moonHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = moonHalo;
                ctx.beginPath();
                ctx.arc(moonX, moonY, 68, 0, Math.PI * 2);
                ctx.fill();

                ctx.save();
                ctx.fillStyle = '#fef3c7';
                ctx.beginPath();
                ctx.arc(moonX, moonY, 13, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#071b33';
                ctx.beginPath();
                ctx.arc(moonX + 5, moonY - 3, 11.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // Nubes tropicales suaves en movimiento
            for (var c = 0; c < clouds.length; c++) {
                var cl = clouds[c];
                var cx = ((cl.x + elapsed * cl.speed) % 1.25 - 0.12) * width + px * 8;
                var cy = cl.y * height + py * 5;
                if (cy > m.horizonY - 18) continue;

                ctx.save();
                var cloudAlpha = cl.opacity + (mode === 'register' ? registerProgress * 0.05 : 0);
                ctx.fillStyle = mode === 'register' && registerProgress > 0.35
                    ? 'rgba(254, 215, 170, ' + cloudAlpha.toFixed(3) + ')'
                    : 'rgba(148, 197, 224, ' + cloudAlpha.toFixed(3) + ')';
                var cw = 90 * cl.scale;
                var ch = 18 * cl.scale;
                ctx.beginPath();
                ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
                ctx.ellipse(cx - cw * 0.35, cy + 4, cw * 0.55, ch * 0.78, 0, 0, Math.PI * 2);
                ctx.ellipse(cx + cw * 0.38, cy + 5, cw * 0.5, ch * 0.72, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        // ===================== CERRO DE LA POPA Y SKYLINE DE BOCAGRANDE =====================
        function drawCartagenaHorizon(m, px, py) {
            var hy = m.horizonY + py * 6;

            // Cerro de La Popa (lado izquierdo lejano)
            ctx.save();
            ctx.fillStyle = '#06182b';
            ctx.beginPath();
            ctx.moveTo(0, hy + 2);
            ctx.lineTo(0, hy - 26);
            ctx.quadraticCurveTo(width * 0.06, hy - 34, width * 0.11, hy - 58);
            ctx.quadraticCurveTo(width * 0.145, hy - 74, width * 0.18, hy - 54);
            ctx.quadraticCurveTo(width * 0.23, hy - 24, width * 0.31, hy + 2);
            ctx.closePath();
            ctx.fill();

            // Convento de La Popa (pequeña luz cálida en la cima)
            var popaX = width * 0.145 + px * 6;
            var popaY = hy - 66;
            ctx.fillStyle = '#112a44';
            ctx.fillRect(popaX - 10, popaY, 20, 7);
            ctx.fillStyle = 'rgba(251, 191, 36, 0.75)';
            ctx.beginPath();
            ctx.arc(popaX, popaY - 2, 1.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Península de Bocagrande / Castillogrande (lado derecho)
            for (var i = 0; i < bocagrandeTowers.length; i++) {
                var t = bocagrandeTowers[i];
                var tx = t.rx * width + px * 10;
                var tw = t.w * (width < 640 ? 0.72 : 1);
                var th = t.h * (width < 640 ? 0.65 : 1);

                // Cuerpo del edificio
                var bGrad = ctx.createLinearGradient(tx, hy - th, tx, hy);
                bGrad.addColorStop(0, '#0c233d');
                bGrad.addColorStop(1, '#061526');
                ctx.fillStyle = bGrad;
                ctx.fillRect(tx - tw / 2, hy - th, tw, th + 2);

                if (t.tier) {
                    ctx.fillRect(tx - tw * 0.3, hy - th - 9, tw * 0.6, 9);
                }

                // Ventanas cálidas residenciales
                for (var row = 0; row < t.windows; row++) {
                    var wy = hy - th + 8 + row * 7;
                    if (wy > hy - 6) break;
                    for (var col = -1; col <= 1; col++) {
                        var seed = Math.sin(i * 17.3 + row * 5.7 + col * 11.1);
                        if (seed > -0.1) {
                            ctx.fillStyle = seed > 0.55
                                ? 'rgba(253, 224, 130, 0.42)'
                                : 'rgba(125, 211, 252, 0.25)';
                            ctx.fillRect(tx + col * (tw * 0.24) - 1.5, wy, 2.8, 3.2);
                        }
                    }
                }

                // Baliza aérea suave en torres altas
                if (t.beacon) {
                    var blink = 0.35 + 0.65 * Math.max(0, Math.sin(elapsed * 2.1 + i));
                    ctx.fillStyle = 'rgba(248, 113, 113, ' + blink.toFixed(2) + ')';
                    ctx.beginPath();
                    ctx.arc(tx, hy - th - (t.tier ? 12 : 3), 1.6, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        // ===================== BAHÍA DE CARTAGENA Y REFLEJOS =====================
        function drawBay(m, px, py) {
            var topY = m.horizonY + py * 6;
            var botY = m.bayBottomY + py * 10;
            var bayH = botY - topY;

            var waterGrad = ctx.createLinearGradient(0, topY, 0, botY);
            if (mode === 'login') {
                waterGrad.addColorStop(0, '#071d35');
                waterGrad.addColorStop(0.5, '#092844');
                waterGrad.addColorStop(1, '#06192c');
            } else {
                waterGrad.addColorStop(0, mixHorizonWater(registerProgress));
                waterGrad.addColorStop(0.55, '#0b324e');
                waterGrad.addColorStop(1, '#072034');
            }

            ctx.fillStyle = waterGrad;
            ctx.fillRect(0, topY, width, bayH + 4);

            // Columna de reflejo solar/lunar sobre el agua
            var reflectX = mode === 'login' ? width * 0.84 + px * 5 : width * 0.28 + px * 6;
            for (var r = 0; r < 18; r++) {
                var rt = r / 18;
                var ry = topY + 6 + rt * (bayH - 12);
                var rw = (16 + rt * 44) * (0.7 + 0.3 * Math.sin(elapsed * 1.8 + r));
                var rx = reflectX + Math.sin(elapsed * 1.4 + r * 0.7) * (6 + rt * 10);
                var rAlpha = (1 - rt * 0.65) * (mode === 'login' ? 0.14 : 0.18 + registerProgress * 0.12);

                ctx.fillStyle = mode === 'login'
                    ? 'rgba(254, 240, 180, ' + rAlpha.toFixed(3) + ')'
                    : 'rgba(253, 186, 116, ' + rAlpha.toFixed(3) + ')';
                ctx.fillRect(rx - rw / 2, ry, rw, 2);
            }

            // Reflejos de las torres de Bocagrande en la bahía
            for (var b = 0; b < bocagrandeTowers.length; b++) {
                var tw = bocagrandeTowers[b];
                if (b % 2 !== 0) continue;
                var bx = tw.rx * width + px * 10;
                for (var s = 0; s < 5; s++) {
                    var sy = topY + 8 + s * (bayH * 0.14);
                    var sw = 8 + Math.sin(elapsed * 2 + s + b) * 4;
                    ctx.fillStyle = 'rgba(251, 191, 36, ' + (0.11 - s * 0.018).toFixed(3) + ')';
                    ctx.fillRect(bx - sw / 2, sy, sw, 1.8);
                }
            }

            // Velero tranquilo cruzando la Bahía de Cartagena
            sailboat.x += sailboat.speed * 0.016;
            if (sailboat.x > 0.96) sailboat.x = 0.42;
            var sx = sailboat.x * width + px * 9;
            var sy = topY + bayH * 0.44 + Math.sin(elapsed * 1.5) * 1.2;

            ctx.save();
            ctx.fillStyle = '#0f2d47';
            ctx.beginPath();
            ctx.moveTo(sx - 12, sy);
            ctx.lineTo(sx + 13, sy);
            ctx.lineTo(sx + 8, sy + 5);
            ctx.lineTo(sx - 8, sy + 5);
            ctx.closePath();
            ctx.fill();

            // Vela
            ctx.fillStyle = 'rgba(226, 238, 248, 0.42)';
            ctx.beginPath();
            ctx.moveTo(sx - 1, sy - 1);
            ctx.lineTo(sx - 1, sy - 20);
            ctx.lineTo(sx + 9, sy - 2);
            ctx.closePath();
            ctx.fill();

            // Luz de mástil
            ctx.fillStyle = 'rgba(253, 224, 130, 0.85)';
            ctx.beginPath();
            ctx.arc(sx - 1, sy - 21, 1.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        function mixHorizonWater(p) {
            return p > 0.45 ? '#10445e' : '#08253e';
        }

        // ===================== RUTA ILUMINADA DE CARTAGENA (ESPECIAL REGISTRO) =====================
        function drawCartagenaRouteArcs(m, px, py) {
            if (mode !== 'register') return;

            var yBase = m.bayBottomY - 12 + py * 10;
            var stops = [
                { x: width * 0.10 + px * 11, y: yBase - 4, label: 'Murallas', step: 1 },
                { x: width * 0.22 + px * 11, y: yBase - 20, label: 'Centro', step: 2 },
                { x: width * 0.78 + px * 11, y: yBase - 20, label: 'Manga', step: 3 },
                { x: width * 0.90 + px * 11, y: yBase - 6, label: 'Bocagrande', step: 4 }
            ];

            ctx.save();
            // Arco curvo conectando la bahía
            for (var i = 0; i < stops.length - 1; i++) {
                var a = stops[i];
                var b = stops[i + 1];
                var lit = registerStage >= b.step;
                var midX = (a.x + b.x) / 2;
                var midY = Math.min(a.y, b.y) - 26;

                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.quadraticCurveTo(midX, midY, b.x, b.y);
                ctx.strokeStyle = lit
                    ? 'rgba(45, 212, 191, 0.55)'
                    : 'rgba(148, 163, 184, 0.16)';
                ctx.lineWidth = lit ? 2.2 : 1.3;
                ctx.setLineDash(lit ? [] : [5, 6]);
                ctx.stroke();
            }
            ctx.setLineDash([]);

            // Paraderos de la ruta sobre el mapa de la bahía
            for (var s = 0; s < stops.length; s++) {
                var st = stops[s];
                var active = registerStage >= st.step;
                if (active) {
                    var halo = ctx.createRadialGradient(st.x, st.y, 1, st.x, st.y, 18);
                    halo.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
                    halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
                    ctx.fillStyle = halo;
                    ctx.beginPath();
                    ctx.arc(st.x, st.y, 18, 0, Math.PI * 2);
                    ctx.fill();
                }

                ctx.fillStyle = active ? '#fbbf24' : 'rgba(148, 163, 184, 0.35)';
                ctx.beginPath();
                ctx.arc(st.x, st.y, active ? 4.2 : 2.8, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }

        // ===================== TORRE DEL RELOJ, MURALLAS Y FAROLES =====================
        function drawMurallasAndTorre(m, px, py) {
            var wallBaseY = m.bayBottomY + 12 + py * 12;
            var tx = m.torreX + px * 12;
            var scale = width < 640 ? 0.72 : 1;

            ctx.save();

            // Muralla colonial izquierda hasta el Torreón
            var wallTop = wallBaseY - 24 * scale;
            var wallEnd = Math.min(width * 0.42, tx + 185 * scale);
            var wallGrad = ctx.createLinearGradient(0, wallTop, 0, wallBaseY);
            wallGrad.addColorStop(0, '#2a2422');
            wallGrad.addColorStop(1, '#141821');
            ctx.fillStyle = wallGrad;
            ctx.fillRect(0, wallTop, wallEnd, 24 * scale + 6);

            // Almenas coloniales
            for (var mx = 10; mx < wallEnd - 14; mx += 22 * scale) {
                ctx.fillRect(mx, wallTop - 6 * scale, 12 * scale, 6 * scale);
            }

            // Faroles coloniales cálidos sobre la muralla
            var lanternPositions = [tx - 78 * scale, tx + 68 * scale, tx + 135 * scale];
            for (var l = 0; l < lanternPositions.length; l++) {
                var lx = lanternPositions[l];
                if (lx < 16 || lx > wallEnd - 8) continue;
                var ly = wallTop - 14 * scale;

                ctx.strokeStyle = '#334155';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(lx, wallTop);
                ctx.lineTo(lx, ly);
                ctx.stroke();

                var lanternGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 26 * scale);
                lanternGlow.addColorStop(0, 'rgba(253, 224, 130, 0.85)');
                lanternGlow.addColorStop(0.35, 'rgba(251, 146, 60, 0.25)');
                lanternGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
                ctx.fillStyle = lanternGlow;
                ctx.beginPath();
                ctx.arc(lx, ly, 26 * scale, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#fef3c7';
                ctx.beginPath();
                ctx.arc(lx, ly, 2.2 * scale, 0, Math.PI * 2);
                ctx.fill();
            }

            // -------- LA TORRE DEL RELOJ (PUERTA DEL RELOJ) --------
            var baseW = 74 * scale;
            var baseH = 38 * scale;
            var baseY = wallBaseY - baseH + 4;

            // Cuerpo principal ocre colonial iluminado cálidamente
            var torreGrad = ctx.createLinearGradient(tx - baseW / 2, baseY - 60 * scale, tx + baseW / 2, wallBaseY);
            torreGrad.addColorStop(0, '#785a38');
            torreGrad.addColorStop(0.55, '#4c3b2c');
            torreGrad.addColorStop(1, '#262122');
            ctx.fillStyle = torreGrad;
            ctx.fillRect(tx - baseW / 2, baseY, baseW, baseH);

            // Tres arcos coloniales iluminados en la base
            for (var a = -1; a <= 1; a++) {
                var archX = tx + a * 22 * scale;
                var archW = 13 * scale;
                var archH = 21 * scale;
                var archGlow = ctx.createRadialGradient(archX, wallBaseY - 4, 1, archX, wallBaseY - 6, 16 * scale);
                archGlow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
                archGlow.addColorStop(1, 'rgba(251, 146, 60, 0.08)');
                ctx.fillStyle = archGlow;

                ctx.beginPath();
                ctx.moveTo(archX - archW / 2, wallBaseY + 2);
                ctx.lineTo(archX - archW / 2, wallBaseY - archH * 0.55);
                ctx.arc(archX, wallBaseY - archH * 0.55, archW / 2, Math.PI, 0, false);
                ctx.lineTo(archX + archW / 2, wallBaseY + 2);
                ctx.closePath();
                ctx.fill();
            }

            // Segundo cuerpo (Torre del Reloj)
            var midW = 34 * scale;
            var midH = 36 * scale;
            var midY = baseY - midH;
            ctx.fillStyle = '#5e4732';
            ctx.fillRect(tx - midW / 2, midY, midW, midH);

            // Cornisas arquitectónicas
            ctx.fillStyle = '#8b6c46';
            ctx.fillRect(tx - baseW / 2 - 2, baseY - 3 * scale, baseW + 4, 4 * scale);
            ctx.fillRect(tx - midW / 2 - 3, midY - 2 * scale, midW + 6, 4 * scale);

            // Aguja / Chapitel piramidal clásico
            var spireH = 26 * scale;
            ctx.fillStyle = '#362a26';
            ctx.beginPath();
            ctx.moveTo(tx - midW * 0.42, midY);
            ctx.lineTo(tx, midY - spireH);
            ctx.lineTo(tx + midW * 0.42, midY);
            ctx.closePath();
            ctx.fill();

            // Luz cálida en la punta de la aguja
            ctx.fillStyle = 'rgba(253, 224, 130, 0.8)';
            ctx.beginPath();
            ctx.arc(tx, midY - spireH, 1.8 * scale, 0, Math.PI * 2);
            ctx.fill();

            // Reloj iluminado con HORA REAL ACTUAL
            var clockY = midY + midH * 0.44;
            var clockR = 8.2 * scale;
            var clockAura = ctx.createRadialGradient(tx, clockY, 1, tx, clockY, clockR * 2.5);
            clockAura.addColorStop(0, 'rgba(254, 243, 199, 0.5)');
            clockAura.addColorStop(1, 'rgba(251, 191, 36, 0)');
            ctx.fillStyle = clockAura;
            ctx.beginPath();
            ctx.arc(tx, clockY, clockR * 2.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#fef3c7';
            ctx.beginPath();
            ctx.arc(tx, clockY, clockR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#3b2d22';
            ctx.lineWidth = 1.4 * scale;
            ctx.stroke();

            var now = new Date();
            var mins = now.getMinutes();
            var hrs = (now.getHours() % 12) + mins / 60;
            var minAng = (mins / 60) * Math.PI * 2 - Math.PI / 2;
            var hrAng = (hrs / 12) * Math.PI * 2 - Math.PI / 2;

            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 1.4 * scale;
            ctx.beginPath();
            ctx.moveTo(tx, clockY);
            ctx.lineTo(tx + Math.cos(hrAng) * clockR * 0.55, clockY + Math.sin(hrAng) * clockR * 0.55);
            ctx.moveTo(tx, clockY);
            ctx.lineTo(tx + Math.cos(minAng) * clockR * 0.78, clockY + Math.sin(minAng) * clockR * 0.78);
            ctx.stroke();

            ctx.restore();
        }

        // ===================== PALMERAS CARIBEÑAS EN LA BRISA =====================
        function drawPalms(m, px, py) {
            var baseY = m.boulevardY - 12 + py * 14;

            for (var i = 0; i < palms.length; i++) {
                var p = palms[i];
                var x = p.rx * width + px * 15;
                var h = p.h * (width < 640 ? 0.7 : 1);
                var sway = Math.sin(elapsed * 1.05 + p.phase) * 5.5;
                var topX = x + p.lean + sway;
                var topY = baseY - h;

                // Tronco curvado orgánico
                ctx.save();
                ctx.strokeStyle = '#132433';
                ctx.lineWidth = width < 640 ? 3.5 : 4.8;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(x, baseY);
                ctx.quadraticCurveTo(x + p.lean * 0.25, baseY - h * 0.55, topX, topY);
                ctx.stroke();

                // Frondas de palmera
                for (var f = 0; f < p.fronds; f++) {
                    var angle = (f / p.fronds) * Math.PI * 2 + Math.sin(elapsed * 1.1 + p.phase + f) * 0.06;
                    var len = (24 + (f % 2) * 8) * (width < 640 ? 0.72 : 1);
                    var endX = topX + Math.cos(angle) * len;
                    var endY = topY + Math.sin(angle) * (len * 0.65) + 8;
                    var ctrlX = topX + Math.cos(angle) * (len * 0.55);
                    var ctrlY = topY + Math.sin(angle) * (len * 0.35) - 6;

                    ctx.strokeStyle = f % 2 === 0 ? '#0d3138' : '#123e44';
                    ctx.lineWidth = 2.4;
                    ctx.beginPath();
                    ctx.moveTo(topX, topY);
                    ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
                    ctx.stroke();
                }
                ctx.restore();
            }
        }

        // ===================== PARADERO BUSTRAKER EN LA AVENIDA =====================
        function drawParadero(m, px, py) {
            var x = m.paraderoX + px * 16;
            var groundY = m.boulevardY + 8 + py * 16;
            var s = width < 640 ? 0.78 : 1;

            var isFocusedUser = activeInputFocus === 'username';
            var heroBus = boulevardBuses[0];
            var busNear = heroBus && Math.abs(heroBus.x * width - x) < 120;
            var beaconStrength = isFocusedUser || busNear ? 1.0 : 0.6;

            ctx.save();
            // Luz cálida debajo del techo del paradero
            var shelterLight = ctx.createRadialGradient(x, groundY - 22 * s, 2, x, groundY - 6 * s, 46 * s);
            shelterLight.addColorStop(0, 'rgba(45, 212, 191, ' + (0.22 * beaconStrength).toFixed(2) + ')');
            shelterLight.addColorStop(0.6, 'rgba(251, 191, 36, ' + (0.10 * beaconStrength).toFixed(2) + ')');
            shelterLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = shelterLight;
            ctx.beginPath();
            ctx.arc(x, groundY - 12 * s, 46 * s, 0, Math.PI * 2);
            ctx.fill();

            // Estructura del paradero
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 2.4 * s;
            ctx.beginPath();
            ctx.moveTo(x - 16 * s, groundY);
            ctx.lineTo(x - 16 * s, groundY - 32 * s);
            ctx.moveTo(x + 14 * s, groundY);
            ctx.lineTo(x + 14 * s, groundY - 32 * s);
            ctx.stroke();

            // Techo curvo
            ctx.fillStyle = '#1e293b';
            roundedRectPath(x - 24 * s, groundY - 36 * s, 46 * s, 6 * s, 3);
            ctx.fill();

            // Banca
            ctx.fillStyle = '#334155';
            ctx.fillRect(x - 12 * s, groundY - 10 * s, 22 * s, 3 * s);

            // Tótem luminoso de parada
            var totemX = x + 28 * s;
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(totemX - 2, groundY - 38 * s, 4, 38 * s);

            var pulse = 0.7 + 0.3 * Math.sin(elapsed * 3.2);
            ctx.fillStyle = mode === 'login' ? '#2dd4bf' : '#fbbf24';
            ctx.shadowColor = mode === 'login' ? '#2dd4bf' : '#fbbf24';
            ctx.shadowBlur = 12 * pulse * beaconStrength;
            roundedRectPath(totemX - 6 * s, groundY - 46 * s, 12 * s, 12 * s, 4);
            ctx.fill();
            ctx.shadowBlur = 0;

            ctx.restore();
        }

        // ===================== BULEVAR COSTERO Y PASEO PEATONAL =====================
        function drawCoastalRoad(m, py) {
            var yTop = m.boulevardY - 12 + py * 15;
            var yBot = m.boulevardY + 34 + py * 17;

            ctx.fillStyle = '#10283a';
            ctx.fillRect(0, yTop - 10, width, 12);
            ctx.fillStyle = 'rgba(120, 199, 237, 0.16)';
            ctx.fillRect(0, yTop - 10, width, 1.5);

            var roadGrad = ctx.createLinearGradient(0, yTop, 0, yBot);
            roadGrad.addColorStop(0, '#0a1624');
            roadGrad.addColorStop(0.5, '#0c1c2e');
            roadGrad.addColorStop(1, '#07111e');
            ctx.fillStyle = roadGrad;
            ctx.fillRect(0, yTop, width, yBot - yTop);

            ctx.fillStyle = 'rgba(148, 193, 221, 0.12)';
            ctx.fillRect(0, yTop + 2, width, 1);
            ctx.fillRect(0, yBot - 2, width, 1);

            var midRoadY = (yTop + yBot) * 0.5;
            ctx.save();
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([18, 22]);
            ctx.lineDashOffset = -((elapsed * 10) % 40);
            ctx.beginPath();
            ctx.moveTo(0, midRoadY);
            ctx.lineTo(width, midRoadY);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            // Paseo peatonal con juntas alineadas al bulevar; no es una segunda calzada.
            var lowerGrad = ctx.createLinearGradient(0, yBot, 0, height);
            lowerGrad.addColorStop(0, '#091827');
            lowerGrad.addColorStop(1, '#050d17');
            ctx.fillStyle = lowerGrad;
            ctx.fillRect(0, yBot, width, height - yBot);

            ctx.save();
            ctx.strokeStyle = 'rgba(120, 199, 237, 0.075)';
            ctx.lineWidth = 1;
            for (var row = 1; row <= 4; row++) {
                var tileY = yBot + (height - yBot) * row / 5;
                ctx.beginPath();
                ctx.moveTo(0, tileY);
                ctx.lineTo(width, tileY);
                ctx.stroke();

                var nextY = yBot + (height - yBot) * (row + 1) / 5;
                var offset = row % 2 ? 0 : 72;
                for (var column = -1; column < Math.ceil(width / 144); column++) {
                    var tileX = column * 144 + offset;
                    ctx.beginPath();
                    ctx.moveTo(tileX, tileY);
                    ctx.lineTo(tileX, nextY);
                    ctx.stroke();
                }
            }
            ctx.restore();
        }

        // ===================== DIBUJO DETALLADO DE BUSETA CARTAGENERA =====================
        function drawBuseta(bus, m, px, py) {
            var x = bus.x * width + px * 17;
            var y = m.boulevardY + bus.laneOffset + py * 16;
            var s = bus.scale;
            var w = 104 * s;
            var h = 40 * s;
            var bounce = bus.speed > 0.002 ? Math.sin(elapsed * 12 + bus.laneOffset) * 0.85 * s : 0;

            ctx.save();
            ctx.translate(x, y + bounce);
            if (bus.dir < 0) {
                ctx.scale(-1, 1);
            }

            // 1. Sombra y reflejo cálido bajo el chasis
            var shadowGrad = ctx.createRadialGradient(0, 2 * s, 4, 0, 2 * s, w * 0.6);
            shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
            shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = shadowGrad;
            ctx.beginPath();
            ctx.ellipse(0, 2 * s, w * 0.54, 6 * s, 0, 0, Math.PI * 2);
            ctx.fill();

            // 2. Haz volumétrico de faros delanteros proyectado al asfalto
            var beamLen = (isHoveringSubmit && bus.isHero ? 165 : 118) * s;
            var beamGrad = ctx.createLinearGradient(w * 0.45, -10 * s, w * 0.45 + beamLen, 8 * s);
            beamGrad.addColorStop(0, 'rgba(254, 243, 199, 0.36)');
            beamGrad.addColorStop(0.55, 'rgba(254, 243, 199, 0.10)');
            beamGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
            ctx.fillStyle = beamGrad;
            ctx.beginPath();
            ctx.moveTo(w * 0.46, -12 * s);
            ctx.lineTo(w * 0.46 + beamLen, -22 * s);
            ctx.lineTo(w * 0.46 + beamLen, 10 * s);
            ctx.lineTo(w * 0.46, -4 * s);
            ctx.closePath();
            ctx.fill();

            // 3. Carrocería clásica aerodinámica de buseta cartagenera
            var bodyLeft = -w * 0.5;
            var bodyTop = -h;
            ctx.beginPath();
            ctx.moveTo(bodyLeft + 6 * s, 0);
            ctx.lineTo(bodyLeft, -4 * s);
            ctx.lineTo(bodyLeft, bodyTop + 9 * s);
            ctx.quadraticCurveTo(bodyLeft, bodyTop, bodyLeft + 10 * s, bodyTop);
            ctx.lineTo(w * 0.31, bodyTop);
            // Frente inclinado clásico de buseta
            ctx.quadraticCurveTo(w * 0.44, bodyTop + 1 * s, w * 0.48, bodyTop + 17 * s);
            ctx.quadraticCurveTo(w * 0.51, -8 * s, w * 0.47, -2 * s);
            ctx.lineTo(w * 0.43, 0);
            ctx.closePath();

            ctx.fillStyle = bus.livery.body;
            ctx.fill();

            // Unidad de aire / ventilación en el techo
            ctx.fillStyle = '#cbd5e1';
            roundedRectPath(-w * 0.16, bodyTop - 4.2 * s, w * 0.34, 4.5 * s, 2.5 * s);
            ctx.fill();

            // Franjas de ruta (clip dentro de la carrocería)
            ctx.save();
            ctx.clip();

            // Techo blanco crema
            ctx.fillStyle = bus.livery.roof;
            ctx.fillRect(bodyLeft, bodyTop, w, 12 * s);

            // Franja principal inferior
            ctx.fillStyle = bus.livery.stripe1;
            ctx.fillRect(bodyLeft, -16 * s, w + 4, 10 * s);

            // Filete dorado/coral característico
            ctx.fillStyle = bus.livery.stripe2;
            ctx.fillRect(bodyLeft, -18.5 * s, w + 4, 3 * s);

            // Faldón inferior oscuro
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(bodyLeft, -6 * s, w + 4, 6.5 * s);

            ctx.restore();

            // 4. Ventanas iluminadas cálidas de pasajeros
            var winY = bodyTop + 8.5 * s;
            var winH = 12.5 * s;
            for (var wi = 0; wi < 4; wi++) {
                var wx = bodyLeft + (7 + wi * 17.5) * s;
                var ww = 14.5 * s;
                var winGrad = ctx.createLinearGradient(wx, winY, wx, winY + winH);
                winGrad.addColorStop(0, '#1e3a5f');
                winGrad.addColorStop(0.35, '#fef3c7');
                winGrad.addColorStop(1, '#fbbf24');
                ctx.fillStyle = winGrad;
                roundedRectPath(wx, winY, ww, winH, 2.2 * s);
                ctx.fill();

                // Reflejo sutil en cristal
                ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
                ctx.fillRect(wx + 2 * s, winY + 1.5 * s, 3 * s, winH - 3 * s);
            }

            // Puerta de abordaje delantera (con luz de bienvenida si está parada)
            var doorX = w * 0.22;
            var doorW = 11.5 * s;
            var doorH = 26 * s;
            ctx.fillStyle = bus.doorGlow > 0.1
                ? 'rgba(110, 231, 183, ' + (0.4 + bus.doorGlow * 0.45).toFixed(2) + ')'
                : '#0f2942';
            roundedRectPath(doorX, -doorH - 2 * s, doorW, doorH, 2 * s);
            ctx.fill();

            if (bus.doorGlow > 0.1) {
                var doorAura = ctx.createRadialGradient(doorX + doorW / 2, -2 * s, 2, doorX + doorW / 2, 2 * s, 26 * s);
                doorAura.addColorStop(0, 'rgba(45, 212, 191, ' + (0.45 * bus.doorGlow).toFixed(2) + ')');
                doorAura.addColorStop(1, 'rgba(45, 212, 191, 0)');
                ctx.fillStyle = doorAura;
                ctx.beginPath();
                ctx.arc(doorX + doorW / 2, 0, 26 * s, 0, Math.PI * 2);
                ctx.fill();
            }

            // Parabrisas panorámico
            ctx.beginPath();
            ctx.moveTo(w * 0.35, winY - 1 * s);
            ctx.lineTo(w * 0.43, winY + 1 * s);
            ctx.lineTo(w * 0.47, winY + winH + 1 * s);
            ctx.lineTo(w * 0.35, winY + winH + 1 * s);
            ctx.closePath();
            ctx.fillStyle = '#0f2d4a';
            ctx.fill();

            // Letrero LED de ruta de Cartagena en el frente
            var ledX = w * 0.335;
            var ledY = bodyTop + 3.5 * s;
            ctx.fillStyle = '#091524';
            roundedRectPath(ledX, ledY, 13 * s, 5.2 * s, 1.5 * s);
            ctx.fill();
            ctx.fillStyle = bus.livery.accent;
            ctx.fillRect(ledX + 1.5 * s, ledY + 1.8 * s, 10 * s, 1.8 * s);

            // Faro delantero & Luz trasera de freno
            ctx.fillStyle = '#fffbeb';
            ctx.shadowColor = '#fde68a';
            ctx.shadowBlur = 10 * s;
            ctx.beginPath();
            ctx.arc(w * 0.475, -8.5 * s, 2.8 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;

            var isBraking = bus.state === 'braking' || bus.state === 'boarded' || bus.speed < 0.01;
            ctx.fillStyle = isBraking ? '#ff4d4f' : '#ef4444';
            ctx.shadowColor = '#ef4444';
            ctx.shadowBlur = (isBraking ? 12 : 6) * s;
            roundedRectPath(bodyLeft - 0.5 * s, -12 * s, 3 * s, 5.5 * s, 1 * s);
            ctx.fill();
            ctx.shadowBlur = 0;

            // 5. Llantas con rines giratorios
            drawWheel(-w * 0.28, 0, 7.2 * s, bus.wheelAngle);
            drawWheel(w * 0.29, 0, 7.2 * s, bus.wheelAngle);

            ctx.restore();
        }

        function drawWheel(wx, wy, r, angle) {
            ctx.save();
            ctx.translate(wx, wy);

            // Arco guardafango
            ctx.fillStyle = '#09121e';
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.24, Math.PI, 0);
            ctx.fill();

            // Neumático
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();

            // Rin metálico
            ctx.fillStyle = '#cbd5e1';
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
            ctx.fill();

            // Radios giratorios
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = Math.max(1, r * 0.14);
            for (var sp = 0; sp < 4; sp++) {
                var a = angle + (sp * Math.PI) / 2;
                ctx.beginPath();
                ctx.moveTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45);
                ctx.lineTo(-Math.cos(a) * r * 0.45, -Math.sin(a) * r * 0.45);
                ctx.stroke();
            }

            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }

        // ===================== MOTAS DE BRISA COSTERA =====================
        function drawMotes() {
            for (var i = 0; i < motes.length; i++) {
                var m = motes[i];
                var a = 0.18 + 0.25 * Math.sin(elapsed * 2 + m.phase);
                ctx.fillStyle = m.gold
                    ? 'rgba(253, 224, 130, ' + a.toFixed(2) + ')'
                    : 'rgba(94, 234, 212, ' + a.toFixed(2) + ')';
                ctx.beginPath();
                ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // ===================== ACTUALIZACIÓN DE FÍSICA Y CONTEXTO =====================
        function update(dt) {
            elapsed += dt;

            // Suavizado de puntero para paralaje
            mouse.x += (mouse.tx - mouse.x) * 0.06;
            mouse.y += (mouse.ty - mouse.y) * 0.06;

            // Suavizado de progreso en Registro
            registerProgress += (targetRegisterProgress - registerProgress) * 0.05;

            var m = getLayoutMetrics();
            var stopNormX = m.paraderoX / Math.max(width, 1);

            for (var i = 0; i < boulevardBuses.length; i++) {
                var bus = boulevardBuses[i];

                if (mode === 'login' && bus.isHero) {
                    if (isSubmitting || isHoveringSubmit) {
                        bus.state = 'departing';
                        bus.speed = lerp(bus.speed, bus.baseSpeed * 1.9, 0.08);
                        bus.doorGlow = lerp(bus.doorGlow, 0, 0.18);
                    } else if (bus.state === 'cruising') {
                        bus.speed = lerp(bus.speed, bus.baseSpeed, 0.05);
                        bus.doorGlow = lerp(bus.doorGlow, 0, 0.12);
                        // Si se acerca al Paradero Centro, frena suavemente
                        if (bus.x > stopNormX - 0.10 && bus.x < stopNormX - 0.01) {
                            bus.state = 'braking';
                        }
                    } else if (bus.state === 'braking') {
                        bus.speed = lerp(bus.speed, 0.002, 0.08);
                        bus.doorGlow = lerp(bus.doorGlow, 0.55, 0.08);
                        if (bus.x >= stopNormX - 0.008 || bus.speed < 0.005) {
                            bus.state = 'boarded';
                            bus.speed = 0;
                            bus.dwellTimer = 0;
                        }
                    } else if (bus.state === 'boarded') {
                        bus.speed = 0;
                        bus.doorGlow = lerp(bus.doorGlow, 1.0, 0.1);
                        bus.dwellTimer += dt;
                        // Si el usuario está escribiendo su clave o usuario, la buseta espera un poco más en el paradero
                        var maxDwell = isTyping ? 8.5 : 4.2;
                        if (bus.dwellTimer > maxDwell) {
                            bus.state = 'departing';
                        }
                    } else if (bus.state === 'departing') {
                        bus.doorGlow = lerp(bus.doorGlow, 0, 0.16);
                        bus.speed = lerp(bus.speed, bus.baseSpeed * 1.15, 0.045);
                        if (bus.x > stopNormX + 0.18) {
                            bus.state = 'cruising';
                        }
                    }
                } else if (mode === 'register' && bus.isHero) {
                    // En Registro: paradas visibles a ambos lados de la tarjeta, y al completar las 4 etapas inicia recorrido continuo
                    if (isSubmitting) {
                        bus.speed = lerp(bus.speed, bus.baseSpeed * 1.9, 0.08);
                        bus.doorGlow = lerp(bus.doorGlow, 0, 0.15);
                    } else if (registerStage >= 4) {
                        bus.speed = lerp(bus.speed, bus.baseSpeed * (isHoveringSubmit ? 1.5 : 1.0), 0.05);
                        bus.doorGlow = lerp(bus.doorGlow, 0.3, 0.08);
                    } else {
                        var stageTargets = [0.10, 0.22, 0.78, 0.88];
                        var targetX = stageTargets[clamp(registerStage, 0, 3)];
                        var diff = targetX - bus.x;
                        if (Math.abs(diff) > 0.004) {
                            bus.speed = clamp(diff * 1.35, -0.02, 0.18);
                            bus.doorGlow = lerp(bus.doorGlow, 0.15, 0.1);
                        } else {
                            bus.speed = lerp(bus.speed, 0, 0.16);
                            bus.doorGlow = lerp(bus.doorGlow, 0.75, 0.08);
                        }
                    }
                } else {
                    bus.speed = bus.baseSpeed * (isHoveringSubmit ? 1.35 : 1.0);
                }

                bus.x += bus.dir * bus.speed * dt;
                bus.wheelAngle += bus.speed * dt * 160;

                if (bus.dir > 0 && bus.x > 1.15 && !(mode === 'register' && bus.isHero && registerStage < 4 && !isSubmitting)) {
                    bus.x = -0.15;
                    bus.state = 'cruising';
                } else if (bus.dir < 0 && bus.x < -0.15) {
                    bus.x = 1.15;
                }
            }

            // Actualizar motas costeras
            for (var k = 0; k < motes.length; k++) {
                var mt = motes[k];
                mt.x += mt.vx * dt;
                mt.y += mt.vy * dt;
                if (mt.x > width + 10) mt.x = -10;
                if (mt.y < -10) {
                    mt.y = height + 10;
                    mt.x = Math.random() * width;
                }
            }

            updateRoutePillText();
        }

        function updateRoutePillText() {
            if (mode !== 'login') return;
            var pill = document.getElementById('authRouteContext');
            if (!pill) return;
            var textEl = pill.querySelector('.auth-route-pill__text');
            if (!textEl) return;

            var nextText = 'Conexión segura · Acceso personal';
            var boarding = false;

            if (isSubmitting) {
                nextText = 'Validando tus credenciales...';
                boarding = true;
            } else if (isHoveringSubmit) {
                nextText = 'Listo para iniciar sesión';
            } else if (activeInputFocus === 'password') {
                nextText = 'Tu contraseña viaja protegida';
            } else if (activeInputFocus === 'username') {
                nextText = 'Ingresa tus datos de acceso';
            }

            if (textEl.textContent !== nextText) {
                textEl.textContent = nextText;
            }
            pill.classList.toggle('is-boarding', boarding);
        }

        // ===================== SEGUIMIENTO DE ETAPAS EN REGISTRO =====================
        function evaluateRegisterProgress() {
            if (mode !== 'register') return;

            var nombres = document.getElementById('nombres');
            var apellidos = document.getElementById('apellidos');
            var username = document.getElementById('username');
            var email = document.getElementById('email');
            var password = document.getElementById('password');
            var passwordConfirm = document.getElementById('passwordConfirm');
            var terminos = document.getElementById('terminos');
            var mayorEdad = document.getElementById('mayorEdad');

            var step1 = Boolean(
                nombres && nombres.value.trim().length >= 2 &&
                apellidos && apellidos.value.trim().length >= 2
            );
            var step2 = Boolean(
                username && username.value.trim().length >= 4 && username.checkValidity() &&
                email && email.value.trim().length > 0 && email.checkValidity()
            );
            var step3 = Boolean(
                password && password.value.length >= 12 &&
                passwordConfirm && passwordConfirm.value === password.value
            );
            var step4 = Boolean(
                terminos && terminos.checked &&
                mayorEdad && mayorEdad.checked
            );

            var completedSteps = [step1, step2, step3, step4];
            var completed = completedSteps.filter(Boolean).length;
            var sequentialCompleted = 0;
            while (sequentialCompleted < completedSteps.length && completedSteps[sequentialCompleted]) {
                sequentialCompleted++;
            }

            registerStage = sequentialCompleted;
            targetRegisterProgress = completed / 4;

            var track = document.getElementById('registerJourneyTrack');
            var fill = document.getElementById('registerJourneyFill');
            var busBadge = document.getElementById('registerJourneyBus');

            if (track) {
                track.setAttribute('data-stage', String(sequentialCompleted));
                track.setAttribute('aria-valuenow', String(sequentialCompleted));
                var progressText = sequentialCompleted + ' de 4 etapas completadas en orden';
                if (completed > sequentialCompleted) {
                    progressText += '; ' + completed + ' etapa' + (completed === 1 ? '' : 's') + ' completada' +
                        (completed === 1 ? '' : 's') + ' en total';
                }
                track.setAttribute('aria-valuetext', progressText);
                var pct = sequentialCompleted * 25;
                if (fill) fill.style.width = pct + '%';
                if (busBadge) busBadge.style.left = pct + '%';

                var stops = track.querySelectorAll('.auth-journey-stop');
                stops.forEach(function (el, idx) {
                    var stepNum = idx + 1;
                    var isDone = completedSteps[idx];
                    el.classList.toggle('is-done', isDone);
                    el.classList.toggle('is-active', !isDone && stepNum === sequentialCompleted + 1);
                });
            }

            var journeyMap = document.getElementById('registerJourneyMap');
            if (journeyMap) {
                var journeyStops = journeyMap.querySelectorAll('.register-map__stop');
                var activeStep = sequentialCompleted < completedSteps.length ? sequentialCompleted + 1 : 0;
                journeyMap.setAttribute('data-stage', String(sequentialCompleted));
                journeyStops.forEach(function (el) {
                    var stepNum = Number(el.getAttribute('data-step'));
                    el.classList.toggle('is-done', completedSteps[stepNum - 1]);
                    el.classList.toggle('is-active', !completedSteps[stepNum - 1] && stepNum === activeStep);
                });

                var sceneBus = document.getElementById('registerSceneBus');
                if (sceneBus) {
                    var positions = [
                        [25, 250],
                        [132, 208],
                        [245, 165],
                        [358, 111],
                        [486, 48]
                    ];
                    var position = positions[sequentialCompleted];
                    sceneBus.setAttribute('transform', 'translate(' + position[0] + ' ' + position[1] + ')');
                }
            }

            var pill = document.getElementById('authRouteContext');
            if (pill) {
                var textEl = pill.querySelector('.auth-route-pill__text');
                var messages = [
                    'Nuevo recorrido · Completa tus datos para iniciar',
                    'Paradero Murallas activo · Configura tu usuario',
                    'Paradero Centro activo · Protege tu contraseña',
                    'Paradero Manga activo · Confirma las condiciones',
                    'Ruta completa · Tu buseta está lista para salir'
                ];
                if (textEl) textEl.textContent = messages[sequentialCompleted] || messages[0];
                pill.classList.toggle('is-boarding', sequentialCompleted === 4);
            }
        }

        // ===================== RENDER COMPLETO DE LA ESCENA =====================
        function draw() {
            ctx.clearRect(0, 0, width, height);

            var m = getLayoutMetrics();
            var px = mouse.x;
            var py = mouse.y;

            drawSky(m, px, py);
            drawCartagenaHorizon(m, px, py);
            drawBay(m, px, py);
            drawCartagenaRouteArcs(m, px, py);
            drawMurallasAndTorre(m, px, py);
            drawCoastalRoad(m, py);
            drawPalms(m, px, py);
            drawParadero(m, px, py);

            // Dibujar busetas ordenadas de atrás hacia adelante por carril
            for (var i = 0; i < drawOrderBuses.length; i++) {
                drawBuseta(drawOrderBuses[i], m, px, py);
            }

            drawMotes();

            // Viñeta atmosférica sutil en los bordes para enfocar la tarjeta sin oscurecer el paisaje
            var vignette = ctx.createRadialGradient(
                width * 0.5, height * 0.5, Math.min(width, height) * 0.36,
                width * 0.5, height * 0.5, Math.max(width, height) * 0.85
            );
            vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
            vignette.addColorStop(1, 'rgba(3, 10, 20, 0.42)');
            ctx.fillStyle = vignette;
            ctx.fillRect(0, 0, width, height);
        }

        function loop(now) {
            var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
            lastTime = now;
            update(dt);
            draw();
            if (!prefersReducedMotion) {
                animId = requestAnimationFrame(loop);
            }
        }

        // ===================== ENLACES DE INTERACCIÓN CON EL FORMULARIO =====================
        function initInteractions() {
            var card = document.querySelector('.card_animate-slideUp');
            var form = document.getElementById('loginForm') || document.getElementById('registroForm');
            var inputs = document.querySelectorAll('.form-control, .form-check-input');
            var submitButtons = document.querySelectorAll('button[type="submit"]');

            inputs.forEach(function (el) {
                el.addEventListener('focus', function () {
                    isTyping = true;
                    activeInputFocus = el.id || '';
                    if (card) {
                        card.style.transform = 'perspective(1400px) rotateX(0deg) rotateY(0deg)';
                    }
                });
                el.addEventListener('blur', function () {
                    isTyping = false;
                    if (activeInputFocus === el.id) activeInputFocus = '';
                });
                el.addEventListener('input', evaluateRegisterProgress);
                el.addEventListener('change', evaluateRegisterProgress);
            });

            submitButtons.forEach(function (btn) {
                btn.addEventListener('mouseenter', function () {
                    isHoveringSubmit = true;
                });
                btn.addEventListener('mouseleave', function () {
                    isHoveringSubmit = false;
                });
            });

            if (form) {
                form.addEventListener('submit', function () {
                    isSubmitting = true;
                });
            }

            window.addEventListener('mousemove', function (e) {
                mouse.tx = (e.clientX / Math.max(width, 1) - 0.5) * 2;
                mouse.ty = (e.clientY / Math.max(height, 1) - 0.5) * 2;

                if (card && window.innerWidth >= 1024) {
                    var rect = card.getBoundingClientRect();
                    var sx = clamp(((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100, 0, 100);
                    var sy = clamp(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100, 0, 100);
                    card.style.setProperty('--spotlight-x', sx.toFixed(1) + '%');
                    card.style.setProperty('--spotlight-y', sy.toFixed(1) + '%');

                    if (!isTyping) {
                        var rx = clamp(-mouse.ty * 2.1, -2.5, 2.5);
                        var ry = clamp(mouse.tx * 2.1, -2.5, 2.5);
                        card.style.transform = 'perspective(1400px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
                    }
                }
            });

            window.addEventListener('mouseleave', function () {
                mouse.tx = 0;
                mouse.ty = 0;
                if (card) {
                    card.style.transform = 'perspective(1400px) rotateX(0deg) rotateY(0deg)';
                }
            });

            evaluateRegisterProgress();
        }

        window.addEventListener('resize', resize);

        document.addEventListener('visibilitychange', function () {
            if (document.hidden) {
                if (animId) cancelAnimationFrame(animId);
                animId = null;
                if (routeSvg && typeof routeSvg.pauseAnimations === 'function') {
                    routeSvg.pauseAnimations();
                }
            } else if (!prefersReducedMotion && !animId) {
                lastTime = performance.now();
                animId = requestAnimationFrame(loop);
                if (routeSvg && typeof routeSvg.unpauseAnimations === 'function') {
                    routeSvg.unpauseAnimations();
                }
            }
        });

        resize();
        initInteractions();
        if (!prefersReducedMotion && loginRouteMotion && typeof loginRouteMotion.beginElement === 'function') {
            loginRouteMotion.beginElement();
        } else if (loginRouteBus) {
            loginRouteBus.setAttribute('transform', 'translate(24 205)');
        }
        if (prefersReducedMotion) {
            update(0.016);
            draw();
        } else {
            lastTime = performance.now();
            animId = requestAnimationFrame(loop);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCartagenaTransitScene);
    } else {
        initCartagenaTransitScene();
    }
})(window);
