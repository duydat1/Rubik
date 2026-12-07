(() => {
    "use strict";

    /* =====================================================================
         1. CONSTANTS & 2x2x2 GRID CONFIGURATION
         ===================================================================== */
    const N = window.CUBE_N || 2;
    const OFFSET = (N - 1) / 2; // Grid indices 0..N-1 map to world (idx - OFFSET) * STEP
    const CUBIE_SIZE = 0.96;
    const STEP = 1.0;

    // Standard Rubik Colors: +X(Red), -X(Orange), +Y(White), -Y(Yellow), +Z(Green), -Z(Blue)
    const FACE_COLORS = [
        "#ef4444", // 0: +X Right  (Red)
        "#f97316", // 1: -X Left   (Orange)
        "#f8fafc", // 2: +Y Up     (White)
        "#facc15", // 3: -Y Down   (Yellow)
        "#22c55e", // 4: +Z Front  (Green)
        "#3b82f6", // 5: -Z Back   (Blue)
    ];

    const AXIS_LABELS = {
        x: "Trục X (Trái → Phải)",
        y: "Trục Y (Dưới → Trên)",
        z: "Trục Z (Sau → Trước)",
    };

    // Speed settings (ms per 90° turn)
    const SPEED_MS = { 1: 380, 2: 220, 3: 115, 4: 55 };
    const SPEED_NAMES = {
        1: "Chậm",
        2: "Vừa",
        3: "Nhanh",
        4: "Siêu tốc",
    };

    const SESSION_KEY = `rubik${N}x${N}_session_v1`;
    const RECORDS_KEY = `rubik${N}x${N}_records_v1`;

    /* =====================================================================
         2. AUDIO ENGINE (WEB AUDIO API)
         ===================================================================== */
    const AudioFX = (() => {
        let ctx = null;
        let enabled = true;

        function ensureCtx() {
            if (!ctx) {
                const AudioCtx =
                    window.AudioContext || window.webkitAudioContext;
                if (AudioCtx) ctx = new AudioCtx();
            }
            if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
        }

        function playTurn() {
            if (!enabled) return;
            try {
                ensureCtx();
                if (!ctx) return;
                const now = ctx.currentTime;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "triangle";
                osc.frequency.setValueAtTime(290, now);
                osc.frequency.exponentialRampToValueAtTime(105, now + 0.048);
                gain.gain.setValueAtTime(0.11, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.055);
            } catch (e) {}
        }

        function playVictory() {
            if (!enabled) return;
            try {
                ensureCtx();
                if (!ctx) return;
                const notes = [523.25, 659.25, 783.99, 1046.5];
                notes.forEach((freq, i) => {
                    const now = ctx.currentTime + i * 0.1;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = "sine";
                    osc.frequency.setValueAtTime(freq, now);
                    gain.gain.setValueAtTime(0.001, now);
                    gain.gain.linearRampToValueAtTime(0.15, now + 0.02);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now);
                    osc.stop(now + 0.38);
                });
            } catch (e) {}
        }

        return {
            playTurn,
            playVictory,
            toggle() {
                enabled = !enabled;
                return enabled;
            },
        };
    })();

    /* =====================================================================
         3. ALGEBRAIC MOVE HISTORY REDUCTION (FOR UNDO, GUIDE & AUTO SOLVE)
         ===================================================================== */
    // A move is { axis: 'x'|'y'|'z', layer: 0..N-1, dir: 1|-1 }
    // Parallel layers on the same axis commute! Group consecutive same-axis moves,
    // sum turns per layer mod 4, and repeat until stable.
    function simplifyHistory(history) {
        let list = history.map((m) => ({
            axis: m.axis,
            layer: m.layer,
            dir: m.dir,
        }));
        let changed = true;

        while (changed) {
            changed = false;
            const next = [];
            let i = 0;

            while (i < list.length) {
                const axis = list[i].axis;
                let j = i;
                const layerSums = new Map();

                while (j < list.length && list[j].axis === axis) {
                    const l = list[j].layer;
                    layerSums.set(l, (layerSums.get(l) || 0) + list[j].dir);
                    j++;
                }

                const blockLen = j - i;
                const reducedBlock = [];
                const sortedLayers = Array.from(layerSums.keys()).sort(
                    (a, b) => a - b,
                );

                for (const l of sortedLayers) {
                    let rem = ((layerSums.get(l) % 4) + 4) % 4;
                    if (rem === 1) {
                        reducedBlock.push({
                            axis,
                            layer: l,
                            dir: 1,
                        });
                    } else if (rem === 2) {
                        reducedBlock.push({
                            axis,
                            layer: l,
                            dir: 1,
                        });
                        reducedBlock.push({
                            axis,
                            layer: l,
                            dir: 1,
                        });
                    } else if (rem === 3) {
                        reducedBlock.push({
                            axis,
                            layer: l,
                            dir: -1,
                        });
                    }
                }

                if (reducedBlock.length !== blockLen) {
                    changed = true;
                }
                for (const m of reducedBlock) next.push(m);
                i = j;
            }
            list = next;
        }
        return list;
    }

    function getSolutionFromHistory(history) {
        const simplified = simplifyHistory(history);
        const sol = [];
        for (let i = simplified.length - 1; i >= 0; i--) {
            const m = simplified[i];
            sol.push({ axis: m.axis, layer: m.layer, dir: -m.dir });
        }
        return sol;
    }

    /* =====================================================================
         4. THREE.JS 3D ENGINE (8 SHELL CUBIES + QUATERNION TRACKBALL)
         ===================================================================== */
    const container = document.getElementById("canvas-container");
    let scene, camera, renderer, cubeRoot, pivotGroup;
    let cubies = [];
    let layerHighlightGroup = null;

    // Quaternion Virtual Trackball Camera State (Free 360° without Gimbal Lock)
    const CAM_SCALE = N / 9;
    const DEFAULT_CAM_POS = new THREE.Vector3(
        12.8 * CAM_SCALE,
        10.2 * CAM_SCALE,
        13.8 * CAM_SCALE,
    );
    const DEFAULT_CAM_UP = new THREE.Vector3(0, 1, 0);
    let camVelX = 0;
    let camVelY = 0;
    const CAM_MIN_DIST = Math.max(2.6, 11.5 * CAM_SCALE);
    const CAM_MAX_DIST = Math.max(9.0, 34.0 * CAM_SCALE);

    // Animation Queue & State
    let animQueue = [];
    let currentAnim = null;
    let currentSpeedLevel = 2;
    let isScrambling = false;
    let isAutoSolving = false;

    // Focus (Zoom-to-Cube-Only) State
    let isFocusMode = false;

    // Create crisp speedcube sticker texture via Canvas
    function createStickerTexture(hexColor) {
        const size = 128;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");

        // Black plastic border
        ctx.fillStyle = "#090d16";
        ctx.fillRect(0, 0, size, size);

        // Rounded colored sticker
        const pad = 10;
        const r = 18;
        const w = size - pad * 2;
        const h = size - pad * 2;

        ctx.beginPath();
        ctx.moveTo(pad + r, pad);
        ctx.lineTo(pad + w - r, pad);
        ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
        ctx.lineTo(pad + w, pad + h - r);
        ctx.quadraticCurveTo(pad + w, pad + h, pad + w - r, pad + h);
        ctx.lineTo(pad + r, pad + h);
        ctx.quadraticCurveTo(pad, pad + h, pad, pad + h - r);
        ctx.lineTo(pad, pad + r);
        ctx.quadraticCurveTo(pad, pad, pad + r, pad);
        ctx.closePath();

        ctx.fillStyle = hexColor;
        ctx.fill();

        // Subtle glossy inner highlight
        const grad = ctx.createLinearGradient(pad, pad, pad + w, pad + h);
        grad.addColorStop(0, "rgba(255,255,255,0.22)");
        grad.addColorStop(0.5, "rgba(255,255,255,0)");
        grad.addColorStop(1, "rgba(0,0,0,0.12)");
        ctx.fillStyle = grad;
        ctx.fill();

        const tex = new THREE.CanvasTexture(canvas);
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = 4;
        return tex;
    }

    // Snap Quaternion strictly to the nearest 90° orthogonal rotation matrix (zero drift!)
    function snapQuaternionOrthogonal(q) {
        const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
        const e = m.elements;
        for (let col = 0; col < 3; col++) {
            const i0 = col * 4;
            const a0 = Math.abs(e[i0]);
            const a1 = Math.abs(e[i0 + 1]);
            const a2 = Math.abs(e[i0 + 2]);
            if (a0 >= a1 && a0 >= a2) {
                e[i0] = Math.sign(e[i0]) || 1;
                e[i0 + 1] = 0;
                e[i0 + 2] = 0;
            } else if (a1 >= a0 && a1 >= a2) {
                e[i0] = 0;
                e[i0 + 1] = Math.sign(e[i0 + 1]) || 1;
                e[i0 + 2] = 0;
            } else {
                e[i0] = 0;
                e[i0 + 1] = 0;
                e[i0 + 2] = Math.sign(e[i0 + 2]) || 1;
            }
        }
        q.setFromRotationMatrix(m);
    }

    // Apply exact 360° Free Trackball rotation around camera's local Up and local Right
    function rotateCameraTrackball(dx, dy) {
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
        const pos = camera.position;
        const up = camera.up.clone().normalize();
        const forward = pos.clone().negate().normalize();
        const right = new THREE.Vector3().crossVectors(forward, up).normalize();

        const qYaw = new THREE.Quaternion().setFromAxisAngle(up, -dx);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(right, -dy);
        const qCombined = new THREE.Quaternion().multiplyQuaternions(
            qYaw,
            qPitch,
        );

        pos.applyQuaternion(qCombined);
        camera.up.applyQuaternion(qCombined).normalize();
        camera.lookAt(0, 0, 0);
    }

    function zoomCameraByFactor(factor) {
        const dist = camera.position.length();
        const nextDist = Math.max(
            CAM_MIN_DIST,
            Math.min(CAM_MAX_DIST, dist * factor),
        );
        camera.position.setLength(nextDist);
        camera.lookAt(0, 0, 0);
    }

    function resetCameraView() {
        camera.position.copy(DEFAULT_CAM_POS);
        camera.up.copy(DEFAULT_CAM_UP);
        camera.lookAt(0, 0, 0);
        camVelX = 0;
        camVelY = 0;
    }

    let sharedGeometry = null;
    let sharedStickerMats = null;
    let sharedInnerMat = null;

    function buildCube() {
        for (const c of cubies) {
            if (c.parent) c.parent.remove(c);
        }
        cubies = [];
        pivotGroup.rotation.set(0, 0, 0);
        pivotGroup.position.set(0, 0, 0);

        if (!sharedGeometry) {
            sharedGeometry = new THREE.BoxGeometry(
                CUBIE_SIZE,
                CUBIE_SIZE,
                CUBIE_SIZE,
            );
            sharedInnerMat = new THREE.MeshStandardMaterial({
                color: 0x0b0f19,
                roughness: 0.45,
                metalness: 0.1,
            });
            sharedStickerMats = FACE_COLORS.map(
                (hex) =>
                    new THREE.MeshStandardMaterial({
                        map: createStickerTexture(hex),
                        roughness: 0.24,
                        metalness: 0.05,
                    }),
            );
        }

        // Only create outer shell cubies: gx/gy/gz on boundary (0 or N-1)
        for (let gx = 0; gx < N; gx++) {
            for (let gy = 0; gy < N; gy++) {
                for (let gz = 0; gz < N; gz++) {
                    if (
                        gx !== 0 &&
                        gx !== N - 1 &&
                        gy !== 0 &&
                        gy !== N - 1 &&
                        gz !== 0 &&
                        gz !== N - 1
                    ) {
                        continue; // Skip hidden core cubies
                    }

                    // BoxGeometry material order: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
                    const initColors = [
                        gx === N - 1 ? 0 : -1,
                        gx === 0 ? 1 : -1,
                        gy === N - 1 ? 2 : -1,
                        gy === 0 ? 3 : -1,
                        gz === N - 1 ? 4 : -1,
                        gz === 0 ? 5 : -1,
                    ];
                    const mats = initColors.map((ci) =>
                        ci >= 0 ? sharedStickerMats[ci] : sharedInnerMat,
                    );

                    const mesh = new THREE.Mesh(sharedGeometry, mats);
                    mesh.position.set(
                        (gx - OFFSET) * STEP,
                        (gy - OFFSET) * STEP,
                        (gz - OFFSET) * STEP,
                    );
                    mesh.frustumCulled = false;
                    mesh.userData = {
                        grid: { x: gx, y: gy, z: gz },
                        initColors,
                    };

                    cubeRoot.add(mesh);
                    cubies.push(mesh);
                }
            }
        }
    }

    // Highlight ring/box for hovered layer or guided step
    function buildLayerHighlight() {
        layerHighlightGroup = new THREE.Group();
        layerHighlightGroup.frustumCulled = false;
        layerHighlightGroup.visible = false;

        const span = N * STEP + 0.14;
        const thick = STEP + 0.06;
        const geo = new THREE.BoxGeometry(span, thick, span);
        const fillMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
        });
        const fillMesh = new THREE.Mesh(geo, fillMat);
        fillMesh.frustumCulled = false;
        fillMesh.raycast = () => {}; // Never block mouse raycasting

        const edgeGeo = new THREE.EdgesGeometry(geo);
        const edgeMat = new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.92,
        });
        const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
        edgeLines.frustumCulled = false;
        edgeLines.raycast = () => {};

        layerHighlightGroup.add(fillMesh);
        layerHighlightGroup.add(edgeLines);
        cubeRoot.add(layerHighlightGroup);
    }

    function showLayerHighlight(axis, layer, colorHex = 0x38bdf8) {
        if (!layerHighlightGroup) return;
        layerHighlightGroup.visible = true;
        layerHighlightGroup.position.set(0, 0, 0);
        layerHighlightGroup.rotation.set(0, 0, 0);

        const worldCoord = (layer - OFFSET) * STEP;
        if (axis === "x") {
            layerHighlightGroup.rotation.z = Math.PI / 2;
            layerHighlightGroup.position.x = worldCoord;
        } else if (axis === "y") {
            layerHighlightGroup.position.y = worldCoord;
        } else {
            layerHighlightGroup.rotation.x = Math.PI / 2;
            layerHighlightGroup.position.z = worldCoord;
        }

        layerHighlightGroup.children[0].material.color.setHex(colorHex);
        layerHighlightGroup.children[1].material.color.setHex(colorHex);
    }

    function hideLayerHighlight() {
        if (layerHighlightGroup) layerHighlightGroup.visible = false;
    }

    function initThree() {
        scene = new THREE.Scene();
        const w = container.clientWidth || 600;
        const h = container.clientHeight || 480;

        camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 150);
        resetCameraView();

        renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        renderer.outputEncoding = THREE.sRGBEncoding;
        container.innerHTML = "";
        container.appendChild(renderer.domElement);

        // Balanced 3-point lighting
        scene.add(new THREE.AmbientLight(0xffffff, 0.78));
        const dir1 = new THREE.DirectionalLight(0xffffff, 0.6);
        dir1.position.set(16, 22, 18);
        scene.add(dir1);
        const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.32);
        dir2.position.set(-16, -14, -15);
        scene.add(dir2);

        cubeRoot = new THREE.Group();
        cubeRoot.frustumCulled = false;
        scene.add(cubeRoot);

        pivotGroup = new THREE.Group();
        pivotGroup.frustumCulled = false;
        cubeRoot.add(pivotGroup);

        buildCube();
        buildLayerHighlight();
        setupPointerInteraction();

        window.addEventListener("resize", handleResize);
        if (window.ResizeObserver) {
            new ResizeObserver(() => handleResize()).observe(container);
        }
    }

    function handleResize() {
        if (!renderer || !camera) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w === 0 || h === 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
    }

    /* =====================================================================
         5. SOLVED CHECKER FOR 2x2x2 (ORIENTATION-INDEPENDENT)
         ===================================================================== */
    function getCubieColorAtWorldDir(cubie, worldDirVec) {
        const localDir = worldDirVec
            .clone()
            .applyQuaternion(cubie.quaternion.clone().invert());
        const ax = Math.abs(localDir.x),
            ay = Math.abs(localDir.y),
            az = Math.abs(localDir.z);
        let idx = 0;
        if (ax >= ay && ax >= az) idx = localDir.x > 0 ? 0 : 1;
        else if (ay >= ax && ay >= az) idx = localDir.y > 0 ? 2 : 3;
        else idx = localDir.z > 0 ? 4 : 5;
        return cubie.userData.initColors[idx];
    }

    function isCubeSolved() {
        const faces = [
            {
                axis: "x",
                val: N - 1,
                vec: new THREE.Vector3(1, 0, 0),
            },
            { axis: "x", val: 0, vec: new THREE.Vector3(-1, 0, 0) },
            {
                axis: "y",
                val: N - 1,
                vec: new THREE.Vector3(0, 1, 0),
            },
            { axis: "y", val: 0, vec: new THREE.Vector3(0, -1, 0) },
            {
                axis: "z",
                val: N - 1,
                vec: new THREE.Vector3(0, 0, 1),
            },
            { axis: "z", val: 0, vec: new THREE.Vector3(0, 0, -1) },
        ];
        for (const f of faces) {
            let expected = -1;
            for (let i = 0; i < cubies.length; i++) {
                const c = cubies[i];
                if (c.userData.grid[f.axis] === f.val) {
                    const col = getCubieColorAtWorldDir(c, f.vec);
                    if (expected === -1) expected = col;
                    else if (col !== expected) return false;
                }
            }
        }
        return true;
    }

    /* =====================================================================
         6. POINTER INTERACTION (FREE 360° TRACKBALL + DIRECT LAYER DRAG)
         ===================================================================== */
    function setupPointerInteraction() {
        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();
        const dom = renderer.domElement;

        let mode = null; // 'trackball' | 'sticker'
        let startX = 0,
            startY = 0;
        let lastX = 0,
            lastY = 0;
        let hitInfo = null;
        let moveTriggered = false;

        function getNDC(clientX, clientY) {
            const rect = dom.getBoundingClientRect();
            return {
                x: ((clientX - rect.left) / rect.width) * 2 - 1,
                y: -((clientY - rect.top) / rect.height) * 2 + 1,
            };
        }

        function onDown(clientX, clientY, button) {
            startX = lastX = clientX;
            startY = lastY = clientY;
            moveTriggered = false;
            camVelX = 0;
            camVelY = 0;

            if (button !== 0 || isScrambling || isAutoSolving || isPaused) {
                mode = "trackball";
                return;
            }

            const ndc = getNDC(clientX, clientY);
            pointer.set(ndc.x, ndc.y);
            raycaster.setFromCamera(pointer, camera);

            const hits = raycaster.intersectObjects(cubies, false);
            if (hits.length > 0 && !currentAnim) {
                const hit = hits[0];
                const normalMatrix = new THREE.Matrix3().getNormalMatrix(
                    hit.object.matrixWorld,
                );
                const worldNormal = hit.face.normal
                    .clone()
                    .applyMatrix3(normalMatrix)
                    .normalize();

                // Snap normal to cardinal axis
                const ax = Math.abs(worldNormal.x),
                    ay = Math.abs(worldNormal.y),
                    az = Math.abs(worldNormal.z);
                if (ax >= ay && ax >= az)
                    worldNormal.set(Math.sign(worldNormal.x), 0, 0);
                else if (ay >= ax && ay >= az)
                    worldNormal.set(0, Math.sign(worldNormal.y), 0);
                else worldNormal.set(0, 0, Math.sign(worldNormal.z));

                hitInfo = {
                    cubie: hit.object,
                    point: hit.point.clone(),
                    normal: worldNormal,
                };
                mode = "sticker";
            } else {
                mode = "trackball";
            }
        }

        function onMove(clientX, clientY) {
            if (!mode) return;
            const dx = clientX - lastX;
            const dy = clientY - lastY;
            lastX = clientX;
            lastY = clientY;

            if (mode === "trackball") {
                const sens = 0.0068;
                camVelX = dx * sens;
                camVelY = dy * sens;
                rotateCameraTrackball(camVelX, camVelY);
                return;
            }

            if (mode === "sticker" && !moveTriggered && hitInfo) {
                const totalDx = clientX - startX;
                const totalDy = clientY - startY;
                if (Math.hypot(totalDx, totalDy) < 16) return;

                moveTriggered = true;
                triggerDragMove(hitInfo, totalDx, totalDy);
                mode = null;
                hitInfo = null;
            }
        }

        function onUp() {
            mode = null;
            hitInfo = null;
        }

        function triggerDragMove(info, dragX, dragY) {
            const Nvec = info.normal;
            const candidates = [];
            if (Math.abs(Nvec.x) < 0.5)
                candidates.push(new THREE.Vector3(1, 0, 0));
            if (Math.abs(Nvec.y) < 0.5)
                candidates.push(new THREE.Vector3(0, 1, 0));
            if (Math.abs(Nvec.z) < 0.5)
                candidates.push(new THREE.Vector3(0, 0, 1));

            const rect = dom.getBoundingClientRect();
            function projectToScreen(v3) {
                const p = v3.clone().project(camera);
                return {
                    x: (p.x * 0.5 + 0.5) * rect.width,
                    y: (-p.y * 0.5 + 0.5) * rect.height,
                };
            }

            const p0 = projectToScreen(info.point);
            const dragLen = Math.hypot(dragX, dragY);
            const uDragX = dragX / dragLen;
            const uDragY = dragY / dragLen;

            let bestT = null;
            let bestDot = 0;

            for (const tAxis of candidates) {
                const p1 = projectToScreen(info.point.clone().add(tAxis));
                const sx = p1.x - p0.x;
                const sy = p1.y - p0.y;
                const slen = Math.hypot(sx, sy);
                if (slen < 1e-4) continue;
                const dot = (sx / slen) * uDragX + (sy / slen) * uDragY;
                if (Math.abs(dot) > Math.abs(bestDot)) {
                    bestDot = dot;
                    bestT = tAxis.clone().multiplyScalar(Math.sign(dot));
                }
            }

            if (!bestT) return;

            // Right-hand rule: rotation axis A = N x T
            const rotAxisVec = new THREE.Vector3().crossVectors(Nvec, bestT);
            let axisName = "x";
            let dirSign = 1;
            if (Math.abs(rotAxisVec.x) > 0.5) {
                axisName = "x";
                dirSign = Math.sign(rotAxisVec.x);
            } else if (Math.abs(rotAxisVec.y) > 0.5) {
                axisName = "y";
                dirSign = Math.sign(rotAxisVec.y);
            } else {
                axisName = "z";
                dirSign = Math.sign(rotAxisVec.z);
            }

            const layerVal = info.cubie.userData.grid[axisName];
            enqueuePlayerMove({
                axis: axisName,
                layer: layerVal,
                dir: dirSign,
            });
        }

        dom.addEventListener("mousedown", (e) => {
            e.preventDefault();
            onDown(e.clientX, e.clientY, e.button);
        });
        window.addEventListener("mousemove", (e) =>
            onMove(e.clientX, e.clientY),
        );
        window.addEventListener("mouseup", onUp);
        dom.addEventListener("contextmenu", (e) => e.preventDefault());

        dom.addEventListener(
            "wheel",
            (e) => {
                e.preventDefault();
                zoomCameraByFactor(1 + e.deltaY * 0.001);
            },
            { passive: false },
        );

        // Touch support (1 finger drag/orbit, 2 finger pinch zoom)
        let pinchStartDist = 0;
        let pinchStartCamDist = 0;

        dom.addEventListener(
            "touchstart",
            (e) => {
                if (e.touches.length === 1) {
                    e.preventDefault();
                    onDown(e.touches[0].clientX, e.touches[0].clientY, 0);
                } else if (e.touches.length === 2) {
                    e.preventDefault();
                    mode = null;
                    pinchStartDist = Math.hypot(
                        e.touches[0].clientX - e.touches[1].clientX,
                        e.touches[0].clientY - e.touches[1].clientY,
                    );
                    pinchStartCamDist = camera.position.length();
                }
            },
            { passive: false },
        );

        dom.addEventListener(
            "touchmove",
            (e) => {
                if (e.touches.length === 1) {
                    e.preventDefault();
                    onMove(e.touches[0].clientX, e.touches[0].clientY);
                } else if (e.touches.length === 2 && pinchStartDist > 0) {
                    e.preventDefault();
                    const curDist = Math.hypot(
                        e.touches[0].clientX - e.touches[1].clientX,
                        e.touches[0].clientY - e.touches[1].clientY,
                    );
                    const scale = pinchStartDist / Math.max(curDist, 10);
                    const nextDist = Math.max(
                        CAM_MIN_DIST,
                        Math.min(CAM_MAX_DIST, pinchStartCamDist * scale),
                    );
                    camera.position.setLength(nextDist);
                    camera.lookAt(0, 0, 0);
                }
            },
            { passive: false },
        );

        dom.addEventListener("touchend", onUp);
    }

    /* =====================================================================
         7. SMOOTH LAYER ROTATION ANIMATION ENGINE (ZERO MISSING CUBIES)
         ===================================================================== */
    function startNextAnimation() {
        if (currentAnim || animQueue.length === 0 || isPaused) return;
        const job = animQueue.shift();
        const { axis, layer, dir } = job.move;

        pivotGroup.rotation.set(0, 0, 0);
        pivotGroup.position.set(0, 0, 0);
        pivotGroup.updateMatrixWorld(true);

        const affected = [];
        for (let i = 0; i < cubies.length; i++) {
            const c = cubies[i];
            if (Math.round(c.userData.grid[axis]) === layer) {
                pivotGroup.attach(c);
                affected.push(c);
            }
        }

        AudioFX.playTurn();

        currentAnim = {
            job,
            axis,
            layer,
            dir,
            affected,
            totalAngle: dir * (Math.PI / 2),
            duration: job.duration || SPEED_MS[currentSpeedLevel],
            elapsed: 0,
        };
    }

    function finishCurrentAnimation() {
        const anim = currentAnim;
        currentAnim = null;

        pivotGroup.rotation[anim.axis] = anim.totalAngle;
        pivotGroup.updateMatrixWorld(true);

        for (let i = 0; i < anim.affected.length; i++) {
            const c = anim.affected[i];
            cubeRoot.attach(c);

            // Snap exact integer grid indices (0..N-1) & exact centered position
            const gx = Math.round(c.position.x / STEP + OFFSET);
            const gy = Math.round(c.position.y / STEP + OFFSET);
            const gz = Math.round(c.position.z / STEP + OFFSET);
            c.userData.grid.x = gx;
            c.userData.grid.y = gy;
            c.userData.grid.z = gz;
            c.position.set(
                (gx - OFFSET) * STEP,
                (gy - OFFSET) * STEP,
                (gz - OFFSET) * STEP,
            );

            // Snap orthogonal 90° quaternion
            snapQuaternionOrthogonal(c.quaternion);
        }

        pivotGroup.rotation.set(0, 0, 0);
        pivotGroup.updateMatrixWorld(true);

        if (anim.job.onComplete) {
            anim.job.onComplete(anim.job.move);
        }
    }

    /* =====================================================================
         8. GAME STATE, TIMER, PERSISTENCE (LOCALSTORAGE), GUIDE & RECORDS
         ===================================================================== */
    let moveHistory = [];
    let playerMoves = 0;
    let aiMoves = 0;
    let justSolved = false;

    function resetRoundStats() {
        justSolved = false;
        playerMoves = 0;
        aiMoves = 0;
        timerElapsedMs = 0;
        gameMode = "player";
        updateCountersUI();
        updateModeUI();
    }
    let gameMode = "player"; // 'player' | 'assisted' | 'ai'
    let isScrambled = false;
    let isPaused = false;
    let timerRunning = false;
    let timerStartMs = 0;
    let timerElapsedMs = 0;
    let scrambleCount =
        Number(document.querySelector(".scramble-cnt-btn")?.dataset.count) ||
        12;

    // Control panel selection
    let selectedAxis = "y";
    let selectedLayer = N - 1; // 0..N-1 (display 1..N)

    // Guide state
    let guideActive = false;

    // DOM Elements
    const elTimer = document.getElementById("timer-display");
    const elFocusTimer = document.getElementById("focus-timer-text");
    const elFocusMoves = document.getElementById("focus-moves-text");
    const elPlayerMoves = document.getElementById("player-moves-display");
    const elAiMoves = document.getElementById("ai-moves-display");
    const elStatusBadge = document.getElementById("status-badge");
    const elModeBadge = document.getElementById("mode-badge");
    const elSaveIndicator = document.getElementById("save-indicator");
    const elPauseOverlay = document.getElementById("pause-overlay");
    const elBtnPauseTimer = document.getElementById("btn-pause-timer");
    const elBtnFocusPause = document.getElementById("btn-focus-pause");
    const elRestoredBanner = document.getElementById("restored-banner");
    const elGuidePanel = document.getElementById("guide-panel");
    const elGuideCount = document.getElementById("guide-count");
    const elGuideDesc = document.getElementById("guide-current-desc");
    const elGuideDetail = document.getElementById("guide-current-detail");

    function formatTime(ms) {
        const totalCs = Math.floor(ms / 10);
        const cs = totalCs % 100;
        const totalSec = Math.floor(totalCs / 100);
        const sec = totalSec % 60;
        const min = Math.floor(totalSec / 60);
        return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
    }

    function showToast(msg) {
        const toast = document.getElementById("toast");
        toast.textContent = msg;
        toast.classList.remove("opacity-0", "translate-y-3");
        toast.classList.add("opacity-100", "translate-y-0");
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => {
            toast.classList.add("opacity-0", "translate-y-3");
            toast.classList.remove("opacity-100", "translate-y-0");
        }, 2500);
    }

    function updateCountersUI() {
        const tStr = formatTime(timerElapsedMs);
        elPlayerMoves.textContent = String(playerMoves);
        elAiMoves.textContent = String(aiMoves);
        elTimer.textContent = tStr;
        elFocusTimer.textContent = tStr;
        elFocusMoves.textContent = String(playerMoves + aiMoves);
    }

    function updateModeUI() {
        const map = {
            player: {
                text: "Mode: Tự giải",
                cls: "bg-amber-500/25 text-amber-300 border-amber-400/60 shadow-sm shadow-amber-500/20",
            },
            assisted: {
                text: "Mode: Có gợi ý",
                cls: "bg-emerald-500/25 text-emerald-300 border-emerald-400/60 shadow-sm shadow-emerald-500/20",
            },
            ai: {
                text: "Mode: AI giải",
                cls: "bg-violet-500/25 text-violet-300 border-violet-400/60 shadow-sm shadow-violet-500/20",
            },
        };
        const cfg = map[gameMode];
        elModeBadge.textContent = cfg.text;
        elModeBadge.className = `px-3 py-1 rounded-full text-xs font-semibold border backdrop-blur-md ${cfg.cls}`;
    }

    function updateStatusUI(state) {
        const styles = {
            solved: [
                "Đã hoàn thành",
                "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
            ],
            scrambling: [
                "Đang xáo trộn...",
                "bg-amber-500/20 text-amber-300 border-amber-500/30",
            ],
            solving: [
                "Đang giải",
                "bg-sky-500/20 text-sky-300 border-sky-500/30",
            ],
            paused: [
                "Đã tạm dừng",
                "bg-rose-500/20 text-rose-300 border-rose-500/35",
            ],
            ready: [
                "Sẵn sàng giải",
                "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
            ],
        };
        const [text, cls] = styles[state] || styles.ready;
        elStatusBadge.textContent = text;
        elStatusBadge.className = `px-3 py-1 rounded-full text-xs font-semibold border backdrop-blur-md ${cls}`;
    }

    function updatePauseButtonUI() {
        if (isPaused) {
            elBtnPauseTimer.innerHTML =
                "<span>▶</span> <span>Tiếp tục giải</span>";
            elBtnPauseTimer.className =
                "btn-game w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20";
            elBtnFocusPause.textContent = "▶";
            elPauseOverlay.classList.remove("hidden");
            updateStatusUI("paused");
        } else {
            elBtnPauseTimer.innerHTML =
                "<span>⏸️</span> <span>Tạm dừng & Lưu tiến độ</span>";
            elBtnPauseTimer.className =
                "btn-game w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-white font-bold text-sm flex items-center justify-center gap-2";
            elBtnFocusPause.textContent = "⏸️";
            elPauseOverlay.classList.add("hidden");
            if (isScrambling) updateStatusUI("scrambling");
            else if (timerRunning) updateStatusUI("solving");
            else if (isCubeSolved()) updateStatusUI("solved");
            else updateStatusUI("ready");
        }
    }

    // ---- FOCUS / ZOOM-ONLY-CUBE MODE ----
    function setFocusMode(enabled) {
        isFocusMode = Boolean(enabled);
        document.body.classList.toggle("cube-focus-mode", isFocusMode);

        const btnToggle = document.getElementById("btn-toggle-focus");
        const icon = document.getElementById("focus-btn-icon");

        if (isFocusMode) {
            icon.textContent = "✕";
            btnToggle.className =
                "btn-game w-8 h-8 rounded-xl bg-rose-500/30 hover:bg-rose-500/45 border border-rose-400/60 text-rose-100 font-bold text-xs backdrop-blur-md flex items-center justify-center shadow-lg";
        } else {
            icon.textContent = "⛶";
            btnToggle.className =
                "btn-game w-8 h-8 rounded-xl bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/50 text-sky-100 font-bold text-xs backdrop-blur-md flex items-center justify-center shadow-lg";
        }

        requestAnimationFrame(() => {
            handleResize();
            setTimeout(handleResize, 120);
        });
    }

    function toggleFocusMode() {
        setFocusMode(!isFocusMode);
    }

    // ---- LOCALSTORAGE PERSISTENCE FOR IN-PROGRESS SESSION ----
    function saveSession() {
        if (isScrambling) return;
        if (
            justSolved ||
            isCubeSolved() ||
            (!isScrambled &&
                playerMoves === 0 &&
                aiMoves === 0 &&
                moveHistory.length === 0)
        ) {
            localStorage.removeItem(SESSION_KEY);
            return;
        }
        try {
            const currentElapsed = timerRunning
                ? performance.now() - timerStartMs
                : timerElapsedMs;
            const cubieData = cubies.map((c) => [
                c.userData.grid.x,
                c.userData.grid.y,
                c.userData.grid.z,
                Number(c.quaternion.x.toFixed(4)),
                Number(c.quaternion.y.toFixed(4)),
                Number(c.quaternion.z.toFixed(4)),
                Number(c.quaternion.w.toFixed(4)),
            ]);

            const payload = {
                v: 2,
                n: N,
                cubies: cubieData,
                moveHistory: simplifyHistory(moveHistory),
                elapsedMs: currentElapsed,
                playerMoves,
                aiMoves,
                gameMode,
                isScrambled,
                cameraPos: camera.position.toArray(),
                cameraUp: camera.up.toArray(),
            };
            localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
            elSaveIndicator.classList.remove("hidden");
            clearTimeout(saveSession._t);
            saveSession._t = setTimeout(
                () => elSaveIndicator.classList.add("hidden"),
                1800,
            );
        } catch (e) {}
    }

    function clearSession() {
        try {
            localStorage.removeItem(SESSION_KEY);
        } catch (e) {}
    }

    function restoreSessionIfExists() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (
                !data ||
                !Array.isArray(data.cubies) ||
                data.cubies.length !== cubies.length
            ) {
                return false;
            }

            // Backward compatibility with legacy v1 9x9x9 saves that used -4..+4 coordinates
            const legacyOffset =
                data.v === 1 &&
                N % 2 === 1 &&
                data.cubies.some((d) => d[0] < 0 || d[1] < 0 || d[2] < 0)
                    ? OFFSET
                    : 0;

            for (let i = 0; i < cubies.length; i++) {
                const c = cubies[i];
                const d = data.cubies[i];
                const gx = Math.round(d[0] + legacyOffset);
                const gy = Math.round(d[1] + legacyOffset);
                const gz = Math.round(d[2] + legacyOffset);
                c.userData.grid.x = gx;
                c.userData.grid.y = gy;
                c.userData.grid.z = gz;
                c.position.set(
                    (gx - OFFSET) * STEP,
                    (gy - OFFSET) * STEP,
                    (gz - OFFSET) * STEP,
                );
                c.quaternion.set(d[3], d[4], d[5], d[6]);
                snapQuaternionOrthogonal(c.quaternion);
            }

            if (isCubeSolved()) {
                clearSession();
                buildCube();
                return false;
            }

            moveHistory = Array.isArray(data.moveHistory)
                ? data.moveHistory.map((m) => ({
                      axis: m.axis,
                      layer: Math.round(m.layer + legacyOffset),
                      dir: m.dir,
                  }))
                : [];
            timerElapsedMs = Number(data.elapsedMs) || 0;
            playerMoves = Number(data.playerMoves) || 0;
            aiMoves = Number(data.aiMoves) || 0;
            gameMode = data.gameMode || "player";
            isScrambled = Boolean(data.isScrambled);

            if (Array.isArray(data.cameraPos) && Array.isArray(data.cameraUp)) {
                camera.position.fromArray(data.cameraPos);
                camera.up.fromArray(data.cameraUp).normalize();
                camera.lookAt(0, 0, 0);
            }

            // Restore in PAUSED state so timer doesn't tick before user is ready
            timerRunning = false;
            isPaused = true;
            updateCountersUI();
            updateModeUI();
            updatePauseButtonUI();
            elRestoredBanner.classList.remove("hidden");
            return true;
        } catch (e) {
            return false;
        }
    }

    function pauseGame() {
        if (isScrambling) return;
        if (justSolved || isCubeSolved()) {
            showToast("Hãy xáo trộn hoặc xoay khối Rubik trước khi tạm dừng!");
            return;
        }
        if (timerRunning) {
            timerElapsedMs = performance.now() - timerStartMs;
            timerRunning = false;
        }
        isPaused = true;
        saveSession();
        updatePauseButtonUI();
    }

    function resumeGame() {
        if (!isPaused) return;
        isPaused = false;
        elRestoredBanner.classList.add("hidden");
        if (
            !justSolved &&
            !isCubeSolved() &&
            (isScrambled || playerMoves > 0 || aiMoves > 0)
        ) {
            timerStartMs = performance.now() - timerElapsedMs;
            timerRunning = true;
        }
        updatePauseButtonUI();
    }

    function startTimerIfNeeded() {
        if (!timerRunning && !isPaused) {
            timerRunning = true;
            timerStartMs = performance.now() - timerElapsedMs;
            updateStatusUI("solving");
        }
    }

    // ---- RECORDS ----
    function loadRecords() {
        try {
            const raw = localStorage.getItem(RECORDS_KEY);
            if (raw) return JSON.parse(raw);
        } catch (e) {}
        return {
            playerBestTime: null,
            playerBestMoves: null,
            aiBestTime: null,
            aiBestMoves: null,
            history: [],
        };
    }

    function saveRecords(rec) {
        try {
            localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
        } catch (e) {}
    }

    function renderRecordsUI() {
        const rec = loadRecords();
        document.getElementById("rec-player-time").textContent =
            rec.playerBestTime != null
                ? formatTime(rec.playerBestTime)
                : "--:--.--";
        document.getElementById("rec-player-moves").textContent =
            rec.playerBestMoves != null ? `${rec.playerBestMoves} bước` : "--";
        document.getElementById("rec-ai-time").textContent =
            rec.aiBestTime != null ? formatTime(rec.aiBestTime) : "--:--.--";
        document.getElementById("rec-ai-moves").textContent =
            rec.aiBestMoves != null ? `${rec.aiBestMoves} bước` : "--";

        const tbody = document.getElementById("history-tbody");
        if (!rec.history || rec.history.length === 0) {
            tbody.innerHTML =
                '<tr><td colspan="4" class="py-6 text-center text-slate-500">Chưa có lượt giải nào được ghi nhận.</td></tr>';
            return;
        }
        tbody.innerHTML = rec.history
            .slice(0, 20)
            .map((item) => {
                const modeLabel =
                    item.mode === "ai"
                        ? '<span class="text-sky-400 font-semibold">🤖 AI</span>'
                        : item.mode === "assisted"
                          ? '<span class="text-emerald-400 font-semibold">💡 Gợi ý</span>'
                          : '<span class="text-amber-300 font-semibold">👤 Tự giải</span>';
                return `
            <tr class="hover:bg-slate-800/40">
              <td class="py-2 px-2.5">${modeLabel}</td>
              <td class="py-2 px-2 font-mono-num text-white">${formatTime(item.timeMs)}</td>
              <td class="py-2 px-2 font-mono-num text-right">${item.moves}</td>
              <td class="py-2 px-2.5 text-right text-slate-400">${item.date}</td>
            </tr>
          `;
            })
            .join("");
    }

    function handleSolved() {
        if (timerRunning) {
            timerElapsedMs = performance.now() - timerStartMs;
            timerRunning = false;
        }
        isAutoSolving = false;
        isScrambled = false;
        isPaused = false;
        moveHistory = [];
        clearSession();
        closeGuide();
        updateCountersUI();
        updatePauseButtonUI();
        updateStatusUI("solved");

        const totalMoves = playerMoves + aiMoves;
        if (totalMoves === 0) return;

        const rec = loadRecords();
        let isNewRecord = false;
        if (gameMode === "player") {
            if (
                rec.playerBestTime === null ||
                timerElapsedMs < rec.playerBestTime
            ) {
                rec.playerBestTime = timerElapsedMs;
                isNewRecord = true;
            }
            if (
                rec.playerBestMoves === null ||
                totalMoves < rec.playerBestMoves
            ) {
                rec.playerBestMoves = totalMoves;
                isNewRecord = true;
            }
        } else if (gameMode === "ai") {
            if (rec.aiBestTime === null || timerElapsedMs < rec.aiBestTime) {
                rec.aiBestTime = timerElapsedMs;
                isNewRecord = true;
            }
            if (rec.aiBestMoves === null || totalMoves < rec.aiBestMoves) {
                rec.aiBestMoves = totalMoves;
                isNewRecord = true;
            }
        }

        const now = new Date();
        const dateStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} ${now.getDate()}/${now.getMonth() + 1}`;
        rec.history.unshift({
            mode: gameMode,
            timeMs: timerElapsedMs,
            moves: totalMoves,
            date: dateStr,
        });
        if (rec.history.length > 30) rec.history.length = 30;
        saveRecords(rec);
        renderRecordsUI();

        AudioFX.playVictory();
        launchConfetti();
        document.getElementById("victory-time").textContent =
            formatTime(timerElapsedMs);
        document.getElementById("victory-moves").textContent =
            String(totalMoves);
        document.getElementById("victory-mode").textContent =
            gameMode === "ai"
                ? "AI giải"
                : gameMode === "assisted"
                  ? "Có gợi ý"
                  : "Tự giải";
        const badge = document.getElementById("victory-record-badge");
        if (isNewRecord) badge.classList.remove("hidden");
        else badge.classList.add("hidden");

        const modal = document.getElementById("victory-modal");
        modal.classList.remove("hidden");
        modal.classList.add("flex");
        justSolved = true; // Chỉ đánh dấu đã xong, chưa xóa thông số cũ
    }

    /* =====================================================================
         9. GAME ACTIONS: PLAYER MOVE, UNDO, SCRAMBLE, AUTO SOLVE, GUIDE, RESET
         ===================================================================== */
    function enqueuePlayerMove(move) {
        if (isScrambling || isAutoSolving || isPaused) return;
        if (animQueue.length > 4) return;
        if (justSolved) {
            resetRoundStats();
        }
        if (
            !isScrambled &&
            playerMoves === 0 &&
            aiMoves === 0 &&
            isCubeSolved()
        ) {
            timerElapsedMs = 0;
            gameMode = "player";
            updateModeUI();
            isScrambled = true;
        }
        startTimerIfNeeded();

        animQueue.push({
            move,
            onComplete: (m) => {
                moveHistory.push(m);
                moveHistory = simplifyHistory(moveHistory);
                playerMoves++;
                updateCountersUI();
                saveSession();

                if (isCubeSolved()) {
                    handleSolved();
                    return;
                }
                if (guideActive) renderGuideUI();
            },
        });
    }

    function doUndo() {
        if (
            isScrambling ||
            isAutoSolving ||
            isPaused ||
            currentAnim ||
            animQueue.length > 0
        )
            return;
        if (moveHistory.length === 0) {
            showToast("Không có bước nào để hoàn tác.");
            return;
        }
        const last = moveHistory[moveHistory.length - 1];
        const inv = {
            axis: last.axis,
            layer: last.layer,
            dir: -last.dir,
        };
        enqueuePlayerMove(inv);
    }

    function doScramble() {
        if (isScrambling || isAutoSolving) return;
        if (justSolved) resetRoundStats();
        if (isPaused) resumeGame();
        closeGuide();
        animQueue = [];
        isScrambling = true;
        isScrambled = false;
        timerRunning = false;
        timerElapsedMs = 0;
        playerMoves = 0;
        aiMoves = 0;
        gameMode = "player";
        updateCountersUI();
        updateModeUI();
        updateStatusUI("scrambling");

        const axes = ["x", "y", "z"];
        const seq = [];
        let lastAxis = "";
        let lastLayer = -1;

        for (let i = 0; i < scrambleCount; i++) {
            let axis, layer, dir;
            do {
                axis = axes[Math.floor(Math.random() * 3)];
                layer = Math.floor(Math.random() * N); // 0..N-1
            } while (
                (N === 2 && axis === lastAxis) ||
                (axis === lastAxis && layer === lastLayer)
            );
            lastAxis = axis;
            lastLayer = layer;
            dir = Math.random() < 0.5 ? 1 : -1;
            seq.push({ axis, layer, dir });
        }

        const scrambleStepDur = Math.min(SPEED_MS[currentSpeedLevel], 75);
        seq.forEach((m, idx) => {
            animQueue.push({
                move: m,
                duration: scrambleStepDur,
                onComplete: (doneM) => {
                    moveHistory.push(doneM);
                    if (idx === seq.length - 1) {
                        moveHistory = simplifyHistory(moveHistory);
                        isScrambling = false;
                        isScrambled = true;
                        timerElapsedMs = 0;
                        playerMoves = 0;
                        aiMoves = 0;
                        updateCountersUI();
                        updateStatusUI("ready");
                        saveSession();
                        showToast(
                            `Đã xáo trộn ${scrambleCount} bước! Bắt đầu giải nào.`,
                        );
                    }
                },
            });
        });
    }

    function doAutoSolve() {
        if (isScrambling || isAutoSolving) return;
        if (isPaused) resumeGame();
        if (isCubeSolved()) {
            showToast(`Khối Rubik ${N}×${N}×${N} đã hoàn thành sẵn!`);
            return;
        }

        const solution = getSolutionFromHistory(moveHistory);
        if (solution.length === 0) {
            showToast("Không tìm thấy bước giải cần thiết.");
            return;
        }

        closeGuide();
        isAutoSolving = true;
        gameMode = "ai";
        updateModeUI();
        startTimerIfNeeded();

        showToast(`AI đang tự giải trong ${solution.length} bước...`);

        solution.forEach((m, idx) => {
            animQueue.push({
                move: m,
                onComplete: (doneM) => {
                    moveHistory.push(doneM);
                    moveHistory = simplifyHistory(moveHistory);
                    aiMoves++;
                    updateCountersUI();
                    saveSession();

                    if (idx === solution.length - 1 || isCubeSolved()) {
                        animQueue = [];
                        handleSolved();
                    }
                },
            });
        });
    }

    function openGuide() {
        if (isScrambling || isAutoSolving || isPaused) return;
        if (isCubeSolved()) {
            showToast("Khối Rubik đã hoàn thành, không cần hướng dẫn!");
            return;
        }
        guideActive = true;
        if (gameMode === "player") {
            gameMode = "assisted";
            updateModeUI();
        }
        elGuidePanel.classList.remove("hidden");
        renderGuideUI();
    }

    function closeGuide() {
        guideActive = false;
        elGuidePanel.classList.add("hidden");
        hideLayerHighlight();
    }

    function renderGuideUI() {
        if (!guideActive) return;
        const sol = getSolutionFromHistory(moveHistory);
        if (sol.length === 0) {
            closeGuide();
            return;
        }
        const next = sol[0];
        const layerNum = next.layer + 1; // 1..N
        const dirText =
            next.dir > 0 ? "Ngược chiều (+90°)" : "Thuận chiều (-90°)";

        elGuideCount.textContent = `Còn ${sol.length} bước`;
        elGuideDesc.textContent = `${AXIS_LABELS[next.axis]} • Lớp số ${layerNum}`;
        elGuideDetail.textContent = `Chiều xoay: ${dirText}`;

        showLayerHighlight(next.axis, next.layer, 0x10b981);
    }

    function executeOneGuideStep() {
        if (!guideActive || isPaused || currentAnim || animQueue.length > 0)
            return;
        const sol = getSolutionFromHistory(moveHistory);
        if (sol.length === 0) {
            closeGuide();
            return;
        }
        const next = sol[0];
        startTimerIfNeeded();
        if (gameMode === "player") {
            gameMode = "assisted";
            updateModeUI();
        }
        animQueue.push({
            move: next,
            onComplete: (doneM) => {
                moveHistory.push(doneM);
                moveHistory = simplifyHistory(moveHistory);
                aiMoves++;
                updateCountersUI();
                saveSession();
                if (isCubeSolved()) {
                    handleSolved();
                    return;
                }
                renderGuideUI();
            },
        });
    }

    function resetAll() {
        animQueue = [];
        currentAnim = null;
        isScrambling = false;
        isAutoSolving = false;
        isPaused = false;
        isScrambled = false;
        timerRunning = false;
        justSolved = false;
        timerElapsedMs = 0;
        playerMoves = 0;
        aiMoves = 0;
        moveHistory = [];
        gameMode = "player";

        clearSession();
        closeGuide();
        elRestoredBanner.classList.add("hidden");
        buildCube();
        updateCountersUI();
        updateModeUI();
        updatePauseButtonUI();
        updateStatusUI("solved");
        showToast(
            `Đã đặt lại khối Rubik ${N}×${N}×${N} về trạng thái ban đầu.`,
        );
    }

    /* =====================================================================
         10. CONFETTI EFFECT
         ===================================================================== */
    const confettiCanvas = document.getElementById("confetti-canvas");
    const confettiCtx = confettiCanvas.getContext("2d");
    let confettiParticles = [];

    function launchConfetti() {
        confettiCanvas.width = window.innerWidth;
        confettiCanvas.height = window.innerHeight;
        confettiParticles = [];
        for (let i = 0; i < 110; i++) {
            confettiParticles.push({
                x: window.innerWidth * 0.5 + (Math.random() - 0.5) * 200,
                y: window.innerHeight * 0.45,
                vx: (Math.random() - 0.5) * 15,
                vy: -Math.random() * 14 - 4,
                size: Math.random() * 7 + 4,
                color: FACE_COLORS[
                    Math.floor(Math.random() * FACE_COLORS.length)
                ],
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 0.25,
                life: 1,
            });
        }
    }

    function updateConfetti() {
        if (confettiParticles.length === 0) return;
        confettiCtx.clearRect(
            0,
            0,
            confettiCanvas.width,
            confettiCanvas.height,
        );
        for (let i = confettiParticles.length - 1; i >= 0; i--) {
            const p = confettiParticles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.35;
            p.rot += p.vrot;
            p.life -= 0.011;
            if (p.life <= 0) {
                confettiParticles.splice(i, 1);
                continue;
            }
            confettiCtx.save();
            confettiCtx.globalAlpha = p.life;
            confettiCtx.translate(p.x, p.y);
            confettiCtx.rotate(p.rot);
            confettiCtx.fillStyle = p.color;
            confettiCtx.fillRect(
                -p.size / 2,
                -p.size / 2,
                p.size,
                p.size * 0.6,
            );
            confettiCtx.restore();
        }
    }

    /* =====================================================================
         11. UI BINDINGS & MAIN LOOP
         ===================================================================== */
    function initUI() {
        // Axis selector buttons
        document.querySelectorAll(".axis-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                selectedAxis = btn.dataset.axis;
                document
                    .querySelectorAll(".axis-btn")
                    .forEach((b) => b.classList.remove("axis-btn-active"));
                btn.classList.add("axis-btn-active");
            });
        });

        // N Layer buttons (1..N -> 0..N-1) with live 3D hover highlight
        const layerWrap = document.getElementById("layer-buttons");
        for (let i = 1; i <= N; i++) {
            const layerVal = i - 1;
            const btn = document.createElement("button");
            btn.className = `layer-btn btn-game font-mono-num py-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-xs font-bold text-slate-200 ${layerVal === selectedLayer ? "layer-btn-active" : ""}`;
            btn.textContent = String(i);
            btn.addEventListener("click", () => {
                selectedLayer = layerVal;
                document
                    .querySelectorAll(".layer-btn")
                    .forEach((b) => b.classList.remove("layer-btn-active"));
                btn.classList.add("layer-btn-active");
            });
            btn.addEventListener("mouseenter", () => {
                if (!guideActive)
                    showLayerHighlight(selectedAxis, layerVal, 0x38bdf8);
            });
            btn.addEventListener("mouseleave", () => {
                if (!guideActive) hideLayerHighlight();
            });
            layerWrap.appendChild(btn);
        }

        // Rotate CW / CCW for selected axis & layer
        document.getElementById("btn-rot-cw").addEventListener("click", () => {
            enqueuePlayerMove({
                axis: selectedAxis,
                layer: selectedLayer,
                dir: -1,
            });
        });
        document.getElementById("btn-rot-ccw").addEventListener("click", () => {
            enqueuePlayerMove({
                axis: selectedAxis,
                layer: selectedLayer,
                dir: 1,
            });
        });
        document.getElementById("btn-undo").addEventListener("click", doUndo);

        // Focus & Zoom controls
        document
            .getElementById("btn-header-focus")
            .addEventListener("click", toggleFocusMode);
        document
            .getElementById("btn-toggle-focus")
            .addEventListener("click", toggleFocusMode);
        document
            .getElementById("btn-zoom-in")
            .addEventListener("click", () => zoomCameraByFactor(0.86));
        document
            .getElementById("btn-zoom-out")
            .addEventListener("click", () => zoomCameraByFactor(1.16));
        document
            .getElementById("btn-focus-undo")
            .addEventListener("click", doUndo);
        document
            .getElementById("btn-focus-cam-reset")
            .addEventListener("click", resetCameraView);
        elBtnFocusPause.addEventListener("click", () => {
            if (isPaused) resumeGame();
            else pauseGame();
        });

        // Keyboard shortcuts: F to toggle focus mode, Escape to exit focus mode
        window.addEventListener("keydown", (e) => {
            if (
                e.target &&
                (e.target.tagName === "INPUT" ||
                    e.target.tagName === "TEXTAREA")
            )
                return;
            if (e.key === "Escape" && isFocusMode) {
                setFocusMode(false);
            } else if (
                (e.key === "f" || e.key === "F") &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey
            ) {
                toggleFocusMode();
            }
        });

        // Scramble count buttons
        document.querySelectorAll(".scramble-cnt-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                scrambleCount = Number(btn.dataset.count);
                document.querySelectorAll(".scramble-cnt-btn").forEach((b) => {
                    b.className =
                        "scramble-cnt-btn px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700";
                });
                btn.className =
                    "scramble-cnt-btn px-2 py-0.5 rounded-md bg-sky-500 text-slate-950 font-bold";
            });
        });

        // Primary Action Buttons
        document
            .getElementById("btn-scramble")
            .addEventListener("click", doScramble);
        document
            .getElementById("btn-autosolve")
            .addEventListener("click", doAutoSolve);
        document
            .getElementById("btn-guide")
            .addEventListener("click", openGuide);
        document
            .getElementById("btn-reset")
            .addEventListener("click", resetAll);
        document
            .getElementById("btn-guide-step")
            .addEventListener("click", executeOneGuideStep);
        document
            .getElementById("btn-guide-close")
            .addEventListener("click", closeGuide);

        // Pause / Resume buttons
        elBtnPauseTimer.addEventListener("click", () => {
            if (isPaused) resumeGame();
            else pauseGame();
        });
        document
            .getElementById("btn-overlay-resume")
            .addEventListener("click", resumeGame);
        document
            .getElementById("btn-banner-resume")
            .addEventListener("click", resumeGame);

        // Speed slider
        const speedSlider = document.getElementById("speed-slider");
        const speedLabel = document.getElementById("speed-label");
        speedSlider.addEventListener("input", () => {
            currentSpeedLevel = Number(speedSlider.value);
            speedLabel.textContent = SPEED_NAMES[currentSpeedLevel];
        });

        // Sound & Reset Camera
        document.getElementById("btn-sound").addEventListener("click", () => {
            const on = AudioFX.toggle();
            document.getElementById("sound-icon").textContent = on
                ? "🔊"
                : "🔇";
            document.getElementById("sound-label").textContent = on
                ? "Âm thanh"
                : "Đã tắt";
        });
        document
            .getElementById("btn-reset-camera")
            .addEventListener("click", resetCameraView);

        // Inline confirm for clearing records
        const clearWrap = document.getElementById("clear-records-wrap");
        function bindClearBtn() {
            clearWrap.innerHTML =
                '<button id="btn-clear-records" class="text-xs text-slate-400 hover:text-rose-400 transition-colors">Xóa kỷ lục</button>';
            document
                .getElementById("btn-clear-records")
                .addEventListener("click", () => {
                    clearWrap.innerHTML = `
              <div class="flex items-center gap-1.5 text-xs">
                <span class="text-slate-400">Chắc chắn?</span>
                <button id="btn-clear-yes" class="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 font-semibold">Xóa</button>
                <button id="btn-clear-no" class="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700">Hủy</button>
              </div>
            `;
                    document
                        .getElementById("btn-clear-yes")
                        .addEventListener("click", () => {
                            localStorage.removeItem(RECORDS_KEY);
                            renderRecordsUI();
                            bindClearBtn();
                            showToast("Đã xóa toàn bộ kỷ lục.");
                        });
                    document
                        .getElementById("btn-clear-no")
                        .addEventListener("click", bindClearBtn);
                });
        }
        bindClearBtn();

        // Modals
        const victoryModal = document.getElementById("victory-modal");
        document
            .getElementById("btn-victory-close")
            .addEventListener("click", () => {
                victoryModal.classList.add("hidden");
                victoryModal.classList.remove("flex");
            });
        document
            .getElementById("btn-victory-scramble")
            .addEventListener("click", () => {
                victoryModal.classList.add("hidden");
                victoryModal.classList.remove("flex");
                doScramble();
            });

        const manualModal = document.getElementById("manual-modal");
        document
            .getElementById("btn-manual-modal")
            .addEventListener("click", () => {
                manualModal.classList.remove("hidden");
                manualModal.classList.add("flex");
            });
        document
            .getElementById("btn-manual-close")
            .addEventListener("click", () => {
                manualModal.classList.add("hidden");
                manualModal.classList.remove("flex");
            });
        manualModal.addEventListener("click", (e) => {
            if (e.target === manualModal) {
                manualModal.classList.add("hidden");
                manualModal.classList.remove("flex");
            }
        });

        // Auto-save on page hide / close
        window.addEventListener("beforeunload", saveSession);
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden") saveSession();
        });

        renderRecordsUI();
    }

    let lastFrameTime = performance.now();
    function animate(now) {
        requestAnimationFrame(animate);
        const dt = Math.min(now - lastFrameTime, 50);
        lastFrameTime = now;

        // Smooth Trackball inertia (damping)
        if (Math.abs(camVelX) > 1e-4 || Math.abs(camVelY) > 1e-4) {
            camVelX *= 0.88;
            camVelY *= 0.88;
            rotateCameraTrackball(camVelX, camVelY);
        }

        // Update Timer
        if (timerRunning && !isPaused) {
            timerElapsedMs = now - timerStartMs;
            const tStr = formatTime(timerElapsedMs);
            elTimer.textContent = tStr;
            elFocusTimer.textContent = tStr;
        }

        // Update Layer Rotation Animation
        if (!currentAnim) {
            startNextAnimation();
        }
        if (currentAnim && !isPaused) {
            currentAnim.elapsed += dt;
            const t = Math.min(currentAnim.elapsed / currentAnim.duration, 1);
            const eased = 1 - Math.pow(1 - t, 3);
            pivotGroup.rotation[currentAnim.axis] =
                currentAnim.totalAngle * eased;
            if (t >= 1) {
                finishCurrentAnimation();
            }
        }

        updateConfetti();
        renderer.render(scene, camera);
    }

    window.onload = function () {
        initThree();
        initUI();
        restoreSessionIfExists();
        lastFrameTime = performance.now();
        requestAnimationFrame(animate);
    };
})();
