(() => {
    "use strict";

    const CFG = PUZZLE_CONFIG;
    const SESSION_KEY = `rubik_${CFG.id}_session_v1`;
    const RECORDS_KEY = `rubik_${CFG.id}_records_v1`;
    const TURN_ANGLE = (Math.PI * 2) / CFG.turnOrder;
    const SPEED_MS = { 1: 380, 2: 220, 3: 115, 4: 55 };
    const SPEED_NAMES = {
        1: "Chậm",
        2: "Vừa",
        3: "Nhanh",
        4: "Siêu tốc",
    };

    // Apply UI titles & metadata
    document.getElementById("header-icon").innerHTML = CFG.iconSvg;
    document.getElementById("header-title").innerHTML =
        `${CFG.name} <span class="text-sky-400">3D</span>`;
    document.getElementById("header-subtitle").textContent = CFG.subtitle;
    document.getElementById("records-title").innerHTML =
        `<span>🏆</span> Kỷ lục ${CFG.name} & Lịch sử`;
    document.getElementById("victory-title").textContent =
        `Hoàn thành ${CFG.name}!`;
    document.getElementById("victory-subtitle").textContent =
        CFG.victorySubtitle;
    document.getElementById("manual-title").innerHTML =
        `<span>📖</span> Hướng dẫn chơi ${CFG.name} 3D`;
    document.getElementById("manual-desc").textContent = CFG.manualDesc;

    /* =====================================================================
                   1. AUDIO ENGINE (WEB AUDIO API)
                   ===================================================================== */
    const AudioFX = (() => {
        let ctx = null;
        let enabled = true;
        function ensureCtx() {
            if (!ctx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (AC) ctx = new AC();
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
                osc.type = CFG.magneticSound ? "sine" : "triangle";
                osc.frequency.setValueAtTime(
                    CFG.magneticSound ? 520 : 290,
                    now,
                );
                osc.frequency.exponentialRampToValueAtTime(
                    CFG.magneticSound ? 180 : 105,
                    now + 0.045,
                );
                gain.gain.setValueAtTime(0.11, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.055);
                if (CFG.magneticSound) {
                    const osc2 = ctx.createOscillator();
                    const g2 = ctx.createGain();
                    osc2.type = "triangle";
                    osc2.frequency.setValueAtTime(980, now + 0.03);
                    osc2.frequency.exponentialRampToValueAtTime(
                        360,
                        now + 0.06,
                    );
                    g2.gain.setValueAtTime(0.06, now + 0.03);
                    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
                    osc2.connect(g2);
                    g2.connect(ctx.destination);
                    osc2.start(now + 0.03);
                    osc2.stop(now + 0.07);
                }
            } catch (e) {}
        }
        function playVictory() {
            if (!enabled) return;
            try {
                ensureCtx();
                if (!ctx) return;
                [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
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
                   2. EXACT 3D CONVEX POLYHEDRON HALF-SPACE SLICER
                   ===================================================================== */
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

    function polyArea(pts) {
        if (pts.length < 3) return 0;
        let a = 0;
        const e1 = new THREE.Vector3(),
            e2 = new THREE.Vector3(),
            cr = new THREE.Vector3();
        for (let i = 1; i < pts.length - 1; i++) {
            e1.subVectors(pts[i], pts[0]);
            e2.subVectors(pts[i + 1], pts[0]);
            cr.crossVectors(e1, e2);
            a += 0.5 * cr.length();
        }
        return a;
    }

    function clipPoly(pts, n, d, keepPos) {
        const eps = 1e-5;
        if (!pts.length) return { out: [], inters: [] };
        const out = [];
        const inters = [];
        const m = pts.length;
        for (let i = 0; i < m; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % m];
            let da = a.dot(n) - d;
            let db = b.dot(n) - d;
            if (!keepPos) {
                da = -da;
                db = -db;
            }
            if (da >= -eps) out.push(a.clone());
            if ((da > eps && db < -eps) || (da < -eps && db > eps)) {
                const t = da / (da - db);
                const p = a.clone().lerp(b, t);
                out.push(p);
                inters.push(p.clone());
            } else if (Math.abs(da) <= eps) {
                inters.push(a.clone());
            }
        }
        const clean = [];
        for (const p of out) {
            if (!clean.length || p.distanceTo(clean[clean.length - 1]) > 1e-3) {
                clean.push(p);
            }
        }
        if (
            clean.length > 1 &&
            clean[0].distanceTo(clean[clean.length - 1]) < 1e-3
        ) {
            clean.pop();
        }
        return { out: clean.length >= 3 ? clean : [], inters };
    }

    function makeCap(pts, n) {
        const uniq = [];
        for (const p of pts) {
            if (uniq.every((q) => p.distanceTo(q) > 1e-3)) uniq.push(p);
        }
        if (uniq.length < 3) return [];
        const c = V3(0, 0, 0);
        uniq.forEach((p) => c.add(p));
        c.divideScalar(uniq.length);
        const ref = Math.abs(n.x) < 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
        const u = new THREE.Vector3().crossVectors(n, ref).normalize();
        const v = new THREE.Vector3().crossVectors(n, u).normalize();
        uniq.sort((a, b) => {
            const da = a.clone().sub(c);
            const db = b.clone().sub(c);
            return (
                Math.atan2(da.dot(v), da.dot(u)) -
                Math.atan2(db.dot(v), db.dot(u))
            );
        });
        return polyArea(uniq) > 1e-4 ? uniq : [];
    }

    function sliceSolid(faces, n, d) {
        const posF = [],
            negF = [],
            pc = [],
            nc = [];
        for (const f of faces) {
            const pRes = clipPoly(f.pts, n, d, true);
            const nRes = clipPoly(f.pts, n, d, false);
            if (pRes.out.length >= 3 && polyArea(pRes.out) > 1e-4) {
                posF.push({
                    pts: pRes.out,
                    normal: f.normal.clone(),
                    faceId: f.faceId,
                });
            }
            if (nRes.out.length >= 3 && polyArea(nRes.out) > 1e-4) {
                negF.push({
                    pts: nRes.out,
                    normal: f.normal.clone(),
                    faceId: f.faceId,
                });
            }
            pc.push(...pRes.inters);
            nc.push(...nRes.inters);
        }
        const out = [];
        if (posF.length) {
            const cap = makeCap(pc, n.clone().negate());
            if (cap.length >= 3)
                posF.push({
                    pts: cap,
                    normal: n.clone().negate(),
                    faceId: -1,
                });
            if (posF.length >= 4) out.push(posF);
        }
        if (negF.length) {
            const cap = makeCap(nc, n.clone());
            if (cap.length >= 3)
                negF.push({
                    pts: cap,
                    normal: n.clone(),
                    faceId: -1,
                });
            if (negF.length >= 4) out.push(negF);
        }
        return out;
    }

    function buildPolyhedron(planes) {
        const r = 5.0;
        let faces = [
            {
                normal: V3(1, 0, 0),
                faceId: -1,
                pts: [V3(r, -r, -r), V3(r, r, -r), V3(r, r, r), V3(r, -r, r)],
            },
            {
                normal: V3(-1, 0, 0),
                faceId: -1,
                pts: [
                    V3(-r, -r, r),
                    V3(-r, r, r),
                    V3(-r, r, -r),
                    V3(-r, -r, -r),
                ],
            },
            {
                normal: V3(0, 1, 0),
                faceId: -1,
                pts: [V3(-r, r, -r), V3(-r, r, r), V3(r, r, r), V3(r, r, -r)],
            },
            {
                normal: V3(0, -1, 0),
                faceId: -1,
                pts: [
                    V3(-r, -r, r),
                    V3(-r, -r, -r),
                    V3(r, -r, -r),
                    V3(r, -r, r),
                ],
            },
            {
                normal: V3(0, 0, 1),
                faceId: -1,
                pts: [V3(-r, -r, r), V3(r, -r, r), V3(r, r, r), V3(-r, r, r)],
            },
            {
                normal: V3(0, 0, -1),
                faceId: -1,
                pts: [
                    V3(r, -r, -r),
                    V3(-r, -r, -r),
                    V3(-r, r, -r),
                    V3(r, r, -r),
                ],
            },
        ];
        planes.forEach((pl, fid) => {
            const nf = [],
                cp = [];
            for (const f of faces) {
                const res = clipPoly(f.pts, pl.n, pl.d, false);
                if (res.out.length >= 3 && polyArea(res.out) > 1e-4) {
                    nf.push({
                        pts: res.out,
                        normal: f.normal.clone(),
                        faceId: f.faceId,
                    });
                }
                cp.push(...res.inters);
            }
            const cap = makeCap(cp, pl.n);
            if (cap.length >= 3)
                nf.push({
                    pts: cap,
                    normal: pl.n.clone(),
                    faceId: fid,
                });
            faces = nf;
        });
        return faces;
    }

    /* =====================================================================
                   3. BUILD PUZZLE GEOMETRY DEFINITION FROM CONFIG
                   ===================================================================== */
    function buildPuzzleDefinition() {
        const deg = (a) => (a * Math.PI) / 180;
        let outerPlanes = [];
        let cuts = [];
        let axes = [];
        let layers = [];
        let rootRotEuler = new THREE.Euler(0, 0, 0);

        if (CFG.solidType === "tetrahedron") {
            const V = [
                V3(0, 1, 0),
                V3(0, -1 / 3, (2 * Math.SQRT2) / 3),
                V3(-Math.sqrt(6) / 3, -1 / 3, -Math.SQRT2 / 3),
                V3(Math.sqrt(6) / 3, -1 / 3, -Math.SQRT2 / 3),
            ];
            const R = 1.65;
            outerPlanes = V.map((v) => ({
                n: v.clone().negate(),
                d: R / 3,
            }));
            const M = CFG.orderN;
            const H = (4 * R) / 3;
            const depths = [];
            for (let j = 1; j < M; j++) {
                const d = -R / 3 + (j * H) / M;
                depths.push(d);
                V.forEach((v) => cuts.push({ n: v.clone(), d }));
            }
            const labels = [
                "Đỉnh Trên (U)",
                "Đỉnh Trước (F)",
                "Đỉnh Trái (L)",
                "Đỉnh Phải (R)",
            ];
            axes = V.map((v, i) => ({
                name: `V${i + 1}`,
                label: labels[i],
                vec: v.clone(),
            }));
            if (M === 3) {
                layers = [
                    {
                        label: "1. Đỉnh",
                        minDot: depths[1],
                        maxDot: 99,
                    },
                    {
                        label: "2. 2 Tầng trên",
                        minDot: depths[0],
                        maxDot: 99,
                    },
                    {
                        label: "3. Lát giữa",
                        minDot: depths[0],
                        maxDot: depths[1],
                    },
                ];
            } else {
                layers = [
                    {
                        label: "1. Đỉnh",
                        minDot: depths[2],
                        maxDot: 99,
                    },
                    {
                        label: "2. 2 Tầng",
                        minDot: depths[1],
                        maxDot: 99,
                    },
                    {
                        label: "3. 3 Tầng",
                        minDot: depths[0],
                        maxDot: 99,
                    },
                    {
                        label: "4. Lát 2 riêng",
                        minDot: depths[1],
                        maxDot: depths[2],
                    },
                ];
            }
        } else if (CFG.solidType === "dodecahedron") {
            const cosA = 1 / Math.sqrt(5);
            const sinA = 2 / Math.sqrt(5);
            const R = 1.38;
            const N = [V3(0, 1, 0)];
            for (let k = 0; k < 5; k++) {
                const th = (2 * Math.PI * k) / 5;
                N.push(V3(sinA * Math.cos(th), cosA, sinA * Math.sin(th)));
            }
            for (let k = 0; k < 5; k++) {
                const th = (2 * Math.PI * k) / 5 + Math.PI / 5;
                N.push(V3(sinA * Math.cos(th), -cosA, sinA * Math.sin(th)));
            }
            N.push(V3(0, -1, 0));
            outerPlanes = N.map((n) => ({ n: n.clone(), d: R }));
            const faceNames = [
                "M1 (Trên)",
                "M2",
                "M3",
                "M4",
                "M5",
                "M6",
                "M7",
                "M8",
                "M9",
                "M10",
                "M11",
                "M12 (Đáy)",
            ];
            axes = N.map((n, i) => ({
                name: `M${i + 1}`,
                label: faceNames[i],
                vec: n.clone(),
                swatch: CFG.colors[i],
            }));
            const cutDepths = CFG.dodecCutDepths.map((d) => d * R);
            cutDepths.forEach((d) =>
                N.forEach((n) => cuts.push({ n: n.clone(), d })),
            );
            if (cutDepths.length === 1) {
                layers = [
                    {
                        label: "Mặt ngoài",
                        minDot: cutDepths[0],
                        maxDot: 99,
                    },
                ];
            } else {
                layers = [
                    {
                        label: "1. Tầng ngoài",
                        minDot: cutDepths[1],
                        maxDot: 99,
                    },
                    {
                        label: "2. Tầng rộng (2 lớp)",
                        minDot: cutDepths[0],
                        maxDot: 99,
                    },
                ];
            }
        } else if (CFG.solidType === "skewb") {
            const R = 1.15;
            const base = [
                V3(1, 0, 0),
                V3(-1, 0, 0),
                V3(0, 1, 0),
                V3(0, -1, 0),
                V3(0, 0, 1),
                V3(0, 0, -1),
            ];
            outerPlanes = base.map((n) => ({ n, d: R }));
            const S = [
                V3(1, 1, 1),
                V3(1, -1, -1),
                V3(-1, 1, -1),
                V3(-1, -1, 1),
            ].map((v) => v.normalize());
            S.forEach((n) => cuts.push({ n: n.clone(), d: 0 }));
            const sLabels = [
                "Góc Phải-Trên-Trước",
                "Góc Phải-Dưới-Sau",
                "Góc Trái-Trên-Sau",
                "Góc Trái-Dưới-Trước",
            ];
            axes = S.map((v, i) => ({
                name: `G${i + 1}`,
                label: sLabels[i],
                vec: v.clone(),
            }));
            layers = [
                {
                    label: "Nửa góc dương (+)",
                    minDot: 0,
                    maxDot: 99,
                },
                {
                    label: "Nửa góc đối (−)",
                    minDot: -99,
                    maxDot: 0,
                },
            ];
        } else if (CFG.solidType === "cuboid_mod") {
            const R = 1.2;
            const base = [
                V3(1, 0, 0),
                V3(-1, 0, 0),
                V3(0, 1, 0),
                V3(0, -1, 0),
                V3(0, 0, 1),
                V3(0, 0, -1),
            ];
            const rot = new THREE.Euler(
                deg(CFG.outerEuler[0]),
                deg(CFG.outerEuler[1]),
                deg(CFG.outerEuler[2]),
                "XYZ",
            );
            const qOuter = new THREE.Quaternion().setFromEuler(rot);
            const shift = V3(
                CFG.outerShift[0],
                CFG.outerShift[1],
                CFG.outerShift[2],
            ).multiplyScalar(R);
            outerPlanes = base.map((n) => {
                const rn = n.clone().applyQuaternion(qOuter).normalize();
                return { n: rn, d: R + shift.dot(rn) };
            });
            const c = CFG.coreHalf * R;
            const xyz = [V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)];
            xyz.forEach((ax) => {
                cuts.push({ n: ax.clone(), d: -c });
                cuts.push({ n: ax.clone(), d: c });
            });
            axes = [
                {
                    name: "X",
                    label: "Trục X (Trái → Phải)",
                    vec: V3(1, 0, 0),
                },
                {
                    name: "Y",
                    label: "Trục Y (Dưới → Trên)",
                    vec: V3(0, 1, 0),
                },
                {
                    name: "Z",
                    label: "Trục Z (Sau → Trước)",
                    vec: V3(0, 0, 1),
                },
            ];
            layers = [
                { label: "Lớp 1", minDot: -99, maxDot: -c },
                { label: "Lớp 2 (Giữa)", minDot: -c, maxDot: c },
                { label: "Lớp 3", minDot: c, maxDot: 99 },
            ];
            if (CFG.counterRotateRoot) {
                rootRotEuler.setFromQuaternion(qOuter.clone().invert());
            }
        }

        const solid = buildPolyhedron(outerPlanes);
        let pieces = [solid];
        for (const cut of cuts) {
            const next = [];
            for (const p of pieces) next.push(...sliceSolid(p, cut.n, cut.d));
            pieces = next;
        }
        const outerPieces = pieces.filter((p) => p.some((f) => f.faceId >= 0));
        return {
            outerPlanes,
            outerPieces,
            axes,
            layers,
            rootRotEuler,
        };
    }

    const PUZZLE = buildPuzzleDefinition();

    /* =====================================================================
                   4. ALGEBRAIC MOVE HISTORY REDUCTION (ANY ORDER K = 3, 4, 5)
                   ===================================================================== */
    function simplifyHistory(history) {
        const K = CFG.turnOrder;
        let list = history.map((m) => ({
            axisIdx: m.axisIdx,
            layerIdx: m.layerIdx,
            dir: m.dir,
        }));
        let changed = true;
        while (changed) {
            changed = false;
            const next = [];
            let i = 0;
            while (i < list.length) {
                const ax = list[i].axisIdx;
                let j = i;
                const sums = new Map();
                while (j < list.length && list[j].axisIdx === ax) {
                    const l = list[j].layerIdx;
                    sums.set(l, (sums.get(l) || 0) + list[j].dir);
                    j++;
                }
                const blockLen = j - i;
                const reduced = [];
                Array.from(sums.keys())
                    .sort((a, b) => a - b)
                    .forEach((l) => {
                        let rem = ((sums.get(l) % K) + K) % K;
                        if (rem === 0) return;
                        if (rem <= K / 2) {
                            for (let r = 0; r < rem; r++)
                                reduced.push({
                                    axisIdx: ax,
                                    layerIdx: l,
                                    dir: 1,
                                });
                        } else {
                            for (let r = 0; r < K - rem; r++)
                                reduced.push({
                                    axisIdx: ax,
                                    layerIdx: l,
                                    dir: -1,
                                });
                        }
                    });
                if (reduced.length !== blockLen) changed = true;
                reduced.forEach((m) => next.push(m));
                i = j;
            }
            list = next;
        }
        return list;
    }

    function getSolutionFromHistory(history) {
        const s = simplifyHistory(history);
        const sol = [];
        for (let i = s.length - 1; i >= 0; i--) {
            sol.push({
                axisIdx: s[i].axisIdx,
                layerIdx: s[i].layerIdx,
                dir: -s[i].dir,
            });
        }
        return sol;
    }

    /* =====================================================================
                   5. THREE.JS 3D RENDERER & PIECE MESH BUILDER
                   ===================================================================== */
    const container = document.getElementById("canvas-container");
    let scene, camera, renderer, puzzleRoot, pivotGroup;
    let pieceMeshes = [];
    const DEFAULT_CAM_POS = V3(
        CFG.camDist * 0.62,
        CFG.camDist * 0.5,
        CFG.camDist * 0.68,
    );
    const DEFAULT_CAM_UP = V3(0, 1, 0);
    const CAM_MIN_DIST = CFG.camDist * 0.45;
    const CAM_MAX_DIST = CFG.camDist * 2.1;
    let camVelX = 0,
        camVelY = 0;

    let animQueue = [];
    let currentAnim = null;
    let currentSpeedLevel = 2;
    let isScrambling = false;
    let isAutoSolving = false;
    let isFocusMode = false;

    function pushOrientedTri(arr, a, b, c, expectedNormal) {
        const e1 = b.clone().sub(a);
        const e2 = c.clone().sub(a);
        const cr = e1.cross(e2);
        if (cr.dot(expectedNormal) >= 0) {
            arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        } else {
            arr.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        }
    }

    function buildPieceMeshes() {
        pieceMeshes.forEach((m) => {
            if (m.parent) m.parent.remove(m);
        });
        pieceMeshes = [];
        pivotGroup.rotation.set(0, 0, 0);
        pivotGroup.quaternion.identity();

        const bodyMat = new THREE.MeshStandardMaterial({
            color: CFG.bodyColor,
            roughness: 0.44,
            metalness: 0.12,
        });
        const stickerMats = CFG.colors.map(
            (c) =>
                new THREE.MeshStandardMaterial({
                    color: c,
                    roughness: CFG.roughness,
                    metalness: CFG.metalness,
                    emissive: CFG.emissiveTint || "#000000",
                    emissiveIntensity: CFG.emissiveIntensity || 0,
                }),
        );
        const edgeMat = CFG.showEdges
            ? new THREE.LineBasicMaterial({
                  color: 0x0f172a,
                  transparent: true,
                  opacity: 0.55,
              })
            : null;

        PUZZLE.outerPieces.forEach((faces, pIdx) => {
            const allPts = [];
            faces.forEach((f) => f.pts.forEach((pt) => allPts.push(pt)));
            const centroid = V3(0, 0, 0);
            allPts.forEach((pt) => centroid.add(pt));
            centroid.divideScalar(allPts.length);

            const group = new THREE.Group();
            group.position.copy(centroid);
            group.frustumCulled = false;

            const bodyPos = [];
            const stickersByColor = new Map();
            const initStickers = [];

            faces.forEach((f) => {
                const localPts = f.pts.map((pt) =>
                    pt.clone().sub(centroid).multiplyScalar(CFG.pieceGap),
                );
                for (let i = 1; i < localPts.length - 1; i++) {
                    pushOrientedTri(
                        bodyPos,
                        localPts[0],
                        localPts[i],
                        localPts[i + 1],
                        f.normal,
                    );
                }
                if (f.faceId >= 0) {
                    const colorIdx =
                        CFG.solveMode === "shape"
                            ? 0
                            : f.faceId % CFG.colors.length;
                    initStickers.push({
                        normal: f.normal.clone(),
                        colorIdx,
                    });
                    const fc = V3(0, 0, 0);
                    localPts.forEach((pt) => fc.add(pt));
                    fc.divideScalar(localPts.length);
                    const insetPts = localPts.map((pt) =>
                        fc
                            .clone()
                            .lerp(pt, CFG.stickerInset)
                            .addScaledVector(f.normal, 0.007),
                    );
                    if (!stickersByColor.has(colorIdx))
                        stickersByColor.set(colorIdx, []);
                    const arr = stickersByColor.get(colorIdx);
                    for (let i = 1; i < insetPts.length - 1; i++) {
                        pushOrientedTri(
                            arr,
                            insetPts[0],
                            insetPts[i],
                            insetPts[i + 1],
                            f.normal,
                        );
                    }
                }
            });

            const bGeo = new THREE.BufferGeometry();
            bGeo.setAttribute(
                "position",
                new THREE.Float32BufferAttribute(bodyPos, 3),
            );
            bGeo.computeVertexNormals();
            const bMesh = new THREE.Mesh(bGeo, bodyMat);
            bMesh.userData.pieceRoot = group;
            group.add(bMesh);

            if (edgeMat) {
                const edges = new THREE.LineSegments(
                    new THREE.EdgesGeometry(bGeo, 25),
                    edgeMat,
                );
                edges.raycast = () => {};
                group.add(edges);
            }

            const hlMesh = new THREE.Mesh(
                bGeo,
                new THREE.MeshBasicMaterial({
                    color: 0x38bdf8,
                    wireframe: true,
                    transparent: true,
                    opacity: 0.65,
                }),
            );
            hlMesh.scale.setScalar(1.035);
            hlMesh.visible = false;
            hlMesh.raycast = () => {};
            group.add(hlMesh);

            stickersByColor.forEach((posArr, colorIdx) => {
                const sGeo = new THREE.BufferGeometry();
                sGeo.setAttribute(
                    "position",
                    new THREE.Float32BufferAttribute(posArr, 3),
                );
                sGeo.computeVertexNormals();
                const sMesh = new THREE.Mesh(sGeo, stickerMats[colorIdx]);
                sMesh.userData.pieceRoot = group;
                group.add(sMesh);
            });

            group.userData = {
                idx: pIdx,
                homePos: centroid.clone(),
                initStickers,
                hlMesh,
            };
            puzzleRoot.add(group);
            pieceMeshes.push(group);
        });
    }

    function getPiecesInSlice(axisIdx, layerIdx) {
        const ax = PUZZLE.axes[axisIdx].vec;
        const lay = PUZZLE.layers[layerIdx];
        return pieceMeshes.filter((p) => {
            const d = p.position.dot(ax);
            return d >= lay.minDot && d <= lay.maxDot;
        });
    }

    function showSliceHighlight(axisIdx, layerIdx, colorHex = 0x38bdf8) {
        hideSliceHighlight();
        getPiecesInSlice(axisIdx, layerIdx).forEach((p) => {
            p.userData.hlMesh.material.color.setHex(colorHex);
            p.userData.hlMesh.visible = true;
        });
    }

    function hideSliceHighlight() {
        pieceMeshes.forEach((p) => {
            p.userData.hlMesh.visible = false;
        });
    }

    function rotateCameraTrackball(dx, dy) {
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
        const pos = camera.position;
        const up = camera.up.clone().normalize();
        const forward = pos.clone().negate().normalize();
        const right = new THREE.Vector3().crossVectors(forward, up).normalize();
        const qYaw = new THREE.Quaternion().setFromAxisAngle(up, -dx);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(right, -dy);
        const qComb = new THREE.Quaternion().multiplyQuaternions(qYaw, qPitch);
        pos.applyQuaternion(qComb);
        camera.up.applyQuaternion(qComb).normalize();
        camera.lookAt(0, 0, 0);
    }

    function zoomCameraByFactor(factor) {
        const nextDist = Math.max(
            CAM_MIN_DIST,
            Math.min(CAM_MAX_DIST, camera.position.length() * factor),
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

        // Balanced 4-point studio lighting (ideal for both matte & metallic puzzles)
        scene.add(new THREE.AmbientLight(0xffffff, 0.72));
        const d1 = new THREE.DirectionalLight(0xffffff, 0.85);
        d1.position.set(12, 18, 14);
        scene.add(d1);
        const d2 = new THREE.DirectionalLight(0x93c5fd, 0.5);
        d2.position.set(-14, -10, -12);
        scene.add(d2);
        const d3 = new THREE.DirectionalLight(0xfef08a, 0.35);
        d3.position.set(-10, 12, 10);
        scene.add(d3);
        const d4 = new THREE.DirectionalLight(0xe0f2fe, 0.35);
        d4.position.set(8, -14, -8);
        scene.add(d4);

        puzzleRoot = new THREE.Group();
        puzzleRoot.rotation.copy(PUZZLE.rootRotEuler);
        puzzleRoot.frustumCulled = false;
        scene.add(puzzleRoot);

        pivotGroup = new THREE.Group();
        pivotGroup.frustumCulled = false;
        puzzleRoot.add(pivotGroup);

        buildPieceMeshes();
        setupPointerInteraction();

        window.addEventListener("resize", handleResize);
        if (window.ResizeObserver)
            new ResizeObserver(handleResize).observe(container);
    }

    function handleResize() {
        if (!renderer || !camera) return;
        const w = container.clientWidth,
            h = container.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
    }

    /* =====================================================================
                   6. SOLVED CHECKER (COLOR-BASED & SHAPE-BASED, ORIENTATION-FREE)
                   ===================================================================== */
    function isPuzzleSolved() {
        if (CFG.solveMode === "shape" || CFG.solveMode === "shape_colors") {
            const q0 = pieceMeshes[0].quaternion;
            for (let i = 1; i < pieceMeshes.length; i++) {
                if (Math.abs(pieceMeshes[i].quaternion.dot(q0)) < 0.995)
                    return false;
                const expected = pieceMeshes[i].userData.homePos
                    .clone()
                    .applyQuaternion(q0);
                if (pieceMeshes[i].position.distanceTo(expected) > 0.08)
                    return false;
            }
            if (CFG.solveMode === "shape") return true;
        }
        for (const pl of PUZZLE.outerPlanes) {
            let expectedColor = -1;
            for (const p of pieceMeshes) {
                for (const st of p.userData.initStickers) {
                    const wn = st.normal.clone().applyQuaternion(p.quaternion);
                    if (wn.dot(pl.n) > 0.94) {
                        if (expectedColor === -1) expectedColor = st.colorIdx;
                        else if (st.colorIdx !== expectedColor) return false;
                    }
                }
            }
        }
        return true;
    }

    /* =====================================================================
                   7. UNIVERSAL POINTER DRAG INTERACTION
                   ===================================================================== */
    function setupPointerInteraction() {
        const raycaster = new THREE.Raycaster();
        const pointer = new THREE.Vector2();
        const dom = renderer.domElement;
        let mode = null,
            startX = 0,
            startY = 0,
            lastX = 0,
            lastY = 0;
        let hitInfo = null,
            moveTriggered = false;

        function getNDC(cx, cy) {
            const rect = dom.getBoundingClientRect();
            return {
                x: ((cx - rect.left) / rect.width) * 2 - 1,
                y: -((cy - rect.top) / rect.height) * 2 + 1,
            };
        }

        function onDown(cx, cy, btn) {
            startX = lastX = cx;
            startY = lastY = cy;
            moveTriggered = false;
            camVelX = 0;
            camVelY = 0;
            if (btn !== 0 || isScrambling || isAutoSolving || isPaused) {
                mode = "trackball";
                return;
            }
            const ndc = getNDC(cx, cy);
            pointer.set(ndc.x, ndc.y);
            raycaster.setFromCamera(pointer, camera);
            const hits = raycaster.intersectObjects(pieceMeshes, true);
            if (hits.length > 0 && !currentAnim) {
                const h = hits[0];
                const piece = h.object.userData.pieceRoot;
                if (piece) {
                    const localPt = puzzleRoot.worldToLocal(h.point.clone());
                    hitInfo = {
                        piece,
                        worldPt: h.point.clone(),
                        localPt,
                    };
                    mode = "sticker";
                    return;
                }
            }
            mode = "trackball";
        }

        function onMove(cx, cy) {
            if (!mode) return;
            const dx = cx - lastX,
                dy = cy - lastY;
            lastX = cx;
            lastY = cy;
            if (mode === "trackball") {
                const sens = 0.0068;
                camVelX = dx * sens;
                camVelY = dy * sens;
                rotateCameraTrackball(camVelX, camVelY);
                return;
            }
            if (mode === "sticker" && !moveTriggered && hitInfo) {
                const tdx = cx - startX,
                    tdy = cy - startY;
                if (Math.hypot(tdx, tdy) < 15) return;
                moveTriggered = true;
                triggerUniversalDrag(hitInfo, tdx, tdy);
                mode = null;
                hitInfo = null;
            }
        }

        function onUp() {
            mode = null;
            hitInfo = null;
        }

        function triggerUniversalDrag(info, dragX, dragY) {
            const rect = dom.getBoundingClientRect();
            const proj = (v) => {
                const p = v.clone().project(camera);
                return {
                    x: (p.x * 0.5 + 0.5) * rect.width,
                    y: (-p.y * 0.5 + 0.5) * rect.height,
                };
            };
            const p0 = proj(info.worldPt);
            const len = Math.hypot(dragX, dragY);
            const ux = dragX / len,
                uy = dragY / len;

            let bestMove = null;
            let bestScore = 0.25;

            PUZZLE.axes.forEach((axObj, axisIdx) => {
                const d = info.piece.position.dot(axObj.vec);
                let matchedLayer = -1;
                for (let li = 0; li < PUZZLE.layers.length; li++) {
                    const L = PUZZLE.layers[li];
                    if (d >= L.minDot && d <= L.maxDot) {
                        matchedLayer = li;
                        break;
                    }
                }
                if (matchedLayer === -1) return;

                const tangentLocal = new THREE.Vector3().crossVectors(
                    axObj.vec,
                    info.localPt,
                );
                if (tangentLocal.length() < 0.06) return;
                tangentLocal.normalize();
                const p1World = puzzleRoot.localToWorld(
                    info.localPt.clone().addScaledVector(tangentLocal, 0.25),
                );
                const p1 = proj(p1World);
                const sx = p1.x - p0.x,
                    sy = p1.y - p0.y;
                const slen = Math.hypot(sx, sy);
                if (slen < 1e-3) return;
                const dot = (sx / slen) * ux + (sy / slen) * uy;
                if (Math.abs(dot) > bestScore) {
                    bestScore = Math.abs(dot);
                    bestMove = {
                        axisIdx,
                        layerIdx: matchedLayer,
                        dir: dot > 0 ? 1 : -1,
                    };
                }
            });

            if (bestMove) enqueuePlayerMove(bestMove);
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

        let pinchStart = 0,
            pinchCam = 0;
        dom.addEventListener(
            "touchstart",
            (e) => {
                if (e.touches.length === 1) {
                    e.preventDefault();
                    onDown(e.touches[0].clientX, e.touches[0].clientY, 0);
                } else if (e.touches.length === 2) {
                    e.preventDefault();
                    mode = null;
                    pinchStart = Math.hypot(
                        e.touches[0].clientX - e.touches[1].clientX,
                        e.touches[0].clientY - e.touches[1].clientY,
                    );
                    pinchCam = camera.position.length();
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
                } else if (e.touches.length === 2 && pinchStart > 0) {
                    e.preventDefault();
                    const cur = Math.hypot(
                        e.touches[0].clientX - e.touches[1].clientX,
                        e.touches[0].clientY - e.touches[1].clientY,
                    );
                    const next = Math.max(
                        CAM_MIN_DIST,
                        Math.min(
                            CAM_MAX_DIST,
                            pinchCam * (pinchStart / Math.max(cur, 10)),
                        ),
                    );
                    camera.position.setLength(next);
                    camera.lookAt(0, 0, 0);
                }
            },
            { passive: false },
        );
        dom.addEventListener("touchend", onUp);
    }

    /* =====================================================================
                   8. SMOOTH ARBITRARY-AXIS ANIMATION ENGINE
                   ===================================================================== */
    function startNextAnimation() {
        if (currentAnim || animQueue.length === 0 || isPaused) return;
        const job = animQueue.shift();
        const { axisIdx, layerIdx, dir } = job.move;
        const axVec = PUZZLE.axes[axisIdx].vec.clone();
        const affected = getPiecesInSlice(axisIdx, layerIdx);

        pivotGroup.quaternion.identity();
        pivotGroup.position.set(0, 0, 0);
        pivotGroup.updateMatrixWorld(true);
        affected.forEach((p) => pivotGroup.attach(p));

        AudioFX.playTurn();
        currentAnim = {
            job,
            axVec,
            affected,
            totalAngle: dir * TURN_ANGLE,
            duration: job.duration || SPEED_MS[currentSpeedLevel],
            elapsed: 0,
        };
    }

    function finishCurrentAnimation() {
        const anim = currentAnim;
        currentAnim = null;
        pivotGroup.quaternion.setFromAxisAngle(anim.axVec, anim.totalAngle);
        pivotGroup.updateMatrixWorld(true);
        anim.affected.forEach((p) => {
            puzzleRoot.attach(p);
            p.quaternion.normalize();
        });
        pivotGroup.quaternion.identity();
        pivotGroup.updateMatrixWorld(true);
        if (anim.job.onComplete) anim.job.onComplete(anim.job.move);
    }

    /* =====================================================================
                   9. GAME STATE, TIMER, PERSISTENCE, GUIDE, RECORDS & CONFETTI
                   ===================================================================== */
    let moveHistory = [],
        playerMoves = 0,
        aiMoves = 0,
        justSolved = false;
    let gameMode = "player",
        isScrambled = false,
        isPaused = false;
    let timerRunning = false,
        timerStartMs = 0,
        timerElapsedMs = 0;
    let scrambleCount = CFG.scrambleOptions[0];
    let selectedAxis = 0,
        selectedLayer = 0,
        guideActive = false;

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
        const cs = Math.floor(ms / 10) % 100;
        const sec = Math.floor(ms / 1000) % 60;
        const min = Math.floor(ms / 60000);
        return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
    }

    function showToast(msg) {
        const t = document.getElementById("toast");
        t.textContent = msg;
        t.classList.remove("opacity-0", "translate-y-3");
        t.classList.add("opacity-100", "translate-y-0");
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => {
            t.classList.add("opacity-0", "translate-y-3");
            t.classList.remove("opacity-100", "translate-y-0");
        }, 2500);
    }

    function updateCountersUI() {
        const s = formatTime(timerElapsedMs);
        elPlayerMoves.textContent = String(playerMoves);
        elAiMoves.textContent = String(aiMoves);
        elTimer.textContent = s;
        elFocusTimer.textContent = s;
        elFocusMoves.textContent = String(playerMoves + aiMoves);
    }

    function updateModeUI() {
        const map = {
            player: [
                "Mode: Tự giải",
                "bg-amber-500/25 text-amber-300 border-amber-400/60 shadow-sm shadow-amber-500/20",
            ],
            assisted: [
                "Mode: Có gợi ý",
                "bg-emerald-500/25 text-emerald-300 border-emerald-400/60 shadow-sm shadow-emerald-500/20",
            ],
            ai: [
                "Mode: AI tự giải",
                "bg-violet-500/25 text-violet-300 border-violet-400/60 shadow-sm shadow-violet-500/20",
            ],
        };
        const [text, cls] = map[gameMode];
        elModeBadge.textContent = text;
        elModeBadge.className = `px-3 py-1 rounded-full text-xs font-semibold border backdrop-blur-md ${cls}`;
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
            else if (isPuzzleSolved()) updateStatusUI("solved");
            else updateStatusUI("ready");
        }
    }

    function setFocusMode(enabled) {
        isFocusMode = Boolean(enabled);
        document.body.classList.toggle("cube-focus-mode", isFocusMode);
        const btnToggle = document.getElementById("btn-toggle-focus");
        document.getElementById("focus-btn-icon").textContent = isFocusMode
            ? "✕"
            : "⛶";
        btnToggle.className = isFocusMode
            ? "btn-game w-8 h-8 rounded-xl bg-rose-500/30 hover:bg-rose-500/45 border border-rose-400/60 text-rose-100 font-bold text-xs backdrop-blur-md flex items-center justify-center shadow-lg"
            : "btn-game w-8 h-8 rounded-xl bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/50 text-sky-100 font-bold text-xs backdrop-blur-md flex items-center justify-center shadow-lg";
        requestAnimationFrame(() => {
            handleResize();
            setTimeout(handleResize, 120);
        });
    }

    function saveSession() {
        if (isScrambling) return;
        if (
            justSolved ||
            isPuzzleSolved() ||
            (!isScrambled && playerMoves === 0 && aiMoves === 0)
        ) {
            localStorage.removeItem(SESSION_KEY);
            return;
        }
        try {
            const elapsed = timerRunning
                ? performance.now() - timerStartMs
                : timerElapsedMs;
            const payload = {
                pieces: pieceMeshes.map((p) => [
                    +p.position.x.toFixed(5),
                    +p.position.y.toFixed(5),
                    +p.position.z.toFixed(5),
                    +p.quaternion.x.toFixed(5),
                    +p.quaternion.y.toFixed(5),
                    +p.quaternion.z.toFixed(5),
                    +p.quaternion.w.toFixed(5),
                ]),
                moveHistory: simplifyHistory(moveHistory),
                elapsedMs: elapsed,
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

    function restoreSessionIfExists() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (
                !data ||
                !Array.isArray(data.pieces) ||
                data.pieces.length !== pieceMeshes.length
            )
                return false;
            data.pieces.forEach((d, i) => {
                pieceMeshes[i].position.set(d[0], d[1], d[2]);
                pieceMeshes[i].quaternion
                    .set(d[3], d[4], d[5], d[6])
                    .normalize();
            });
            if (isPuzzleSolved()) {
                localStorage.removeItem(SESSION_KEY);
                buildPieceMeshes();
                return false;
            }
            moveHistory = data.moveHistory || [];
            timerElapsedMs = Number(data.elapsedMs) || 0;
            playerMoves = Number(data.playerMoves) || 0;
            aiMoves = Number(data.aiMoves) || 0;
            gameMode = data.gameMode || "player";
            isScrambled = Boolean(data.isScrambled);
            if (data.cameraPos && data.cameraUp) {
                camera.position.fromArray(data.cameraPos);
                camera.up.fromArray(data.cameraUp).normalize();
                camera.lookAt(0, 0, 0);
            }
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
        if (justSolved || isPuzzleSolved()) {
            showToast("Hãy xáo trộn hoặc xoay trước khi tạm dừng!");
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
            !isPuzzleSolved() &&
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

    function loadRecords() {
        try {
            const r = localStorage.getItem(RECORDS_KEY);
            if (r) return JSON.parse(r);
        } catch (e) {}
        return {
            playerBestTime: null,
            playerBestMoves: null,
            aiBestTime: null,
            aiBestMoves: null,
            history: [],
        };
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
        if (!rec.history.length) {
            tbody.innerHTML =
                '<tr><td colspan="4" class="py-6 text-center text-slate-500">Chưa có lượt giải nào được ghi nhận.</td></tr>';
            return;
        }
        tbody.innerHTML = rec.history
            .slice(0, 20)
            .map((it) => {
                const ml =
                    it.mode === "ai"
                        ? '<span class="text-sky-400 font-semibold">🤖 AI</span>'
                        : it.mode === "assisted"
                          ? '<span class="text-emerald-400 font-semibold">💡 Gợi ý</span>'
                          : '<span class="text-amber-300 font-semibold">👤 Tự giải</span>';
                return `<tr class="hover:bg-slate-800/40"><td class="py-2 px-2.5">${ml}</td><td class="py-2 px-2 font-mono-num text-white">${formatTime(it.timeMs)}</td><td class="py-2 px-2 font-mono-num text-right">${it.moves}</td><td class="py-2 px-2.5 text-right text-slate-400">${it.date}</td></tr>`;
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
        localStorage.removeItem(SESSION_KEY);
        closeGuide();
        updateCountersUI();
        updatePauseButtonUI();
        updateStatusUI("solved");
        const totalMoves = playerMoves + aiMoves;
        if (!totalMoves) return;

        const rec = loadRecords();
        let isNew = false;
        if (gameMode === "player") {
            if (
                rec.playerBestTime === null ||
                timerElapsedMs < rec.playerBestTime
            ) {
                rec.playerBestTime = timerElapsedMs;
                isNew = true;
            }
            if (
                rec.playerBestMoves === null ||
                totalMoves < rec.playerBestMoves
            ) {
                rec.playerBestMoves = totalMoves;
                isNew = true;
            }
        } else if (gameMode === "ai") {
            if (rec.aiBestTime === null || timerElapsedMs < rec.aiBestTime) {
                rec.aiBestTime = timerElapsedMs;
                isNew = true;
            }
            if (rec.aiBestMoves === null || totalMoves < rec.aiBestMoves) {
                rec.aiBestMoves = totalMoves;
                isNew = true;
            }
        }
        const now = new Date();
        rec.history.unshift({
            mode: gameMode,
            timeMs: timerElapsedMs,
            moves: totalMoves,
            date: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} ${now.getDate()}/${now.getMonth() + 1}`,
        });
        if (rec.history.length > 30) rec.history.length = 30;
        localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
        renderRecordsUI();

        AudioFX.playVictory();
        launchConfetti();
        document.getElementById("victory-time").textContent =
            formatTime(timerElapsedMs);
        document.getElementById("victory-moves").textContent =
            String(totalMoves);
        document.getElementById("victory-mode").textContent =
            gameMode === "ai"
                ? "AI tự giải"
                : gameMode === "assisted"
                  ? "Có gợi ý"
                  : "Tự giải";
        document
            .getElementById("victory-record-badge")
            .classList.toggle("hidden", !isNew);
        const modal = document.getElementById("victory-modal");
        modal.classList.remove("hidden");
        modal.classList.add("flex");
        justSolved = true;
    }

    function resetRoundStats() {
        justSolved = false;
        playerMoves = 0;
        aiMoves = 0;
        timerElapsedMs = 0;
        gameMode = "player";
        updateCountersUI();
        updateModeUI();
    }

    function enqueuePlayerMove(move) {
        if (isScrambling || isAutoSolving || isPaused || animQueue.length > 4)
            return;
        if (justSolved) resetRoundStats();
        if (
            !isScrambled &&
            playerMoves === 0 &&
            aiMoves === 0 &&
            isPuzzleSolved()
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
                if (isPuzzleSolved()) {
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
        if (!moveHistory.length) {
            showToast("Không có bước nào để hoàn tác.");
            return;
        }
        const last = moveHistory[moveHistory.length - 1];
        enqueuePlayerMove({
            axisIdx: last.axisIdx,
            layerIdx: last.layerIdx,
            dir: -last.dir,
        });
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

        const seq = [];
        let lastAx = -1,
            lastLay = -1;
        for (let i = 0; i < scrambleCount; i++) {
            let axisIdx, layerIdx;
            do {
                axisIdx = Math.floor(Math.random() * PUZZLE.axes.length);
                layerIdx = Math.floor(Math.random() * PUZZLE.layers.length);
            } while (axisIdx === lastAx && layerIdx === lastLay);
            lastAx = axisIdx;
            lastLay = layerIdx;
            seq.push({
                axisIdx,
                layerIdx,
                dir: Math.random() < 0.5 ? 1 : -1,
            });
        }
        const dur = Math.min(SPEED_MS[currentSpeedLevel], 75);
        seq.forEach((m, idx) => {
            animQueue.push({
                move: m,
                duration: dur,
                onComplete: (done) => {
                    moveHistory.push(done);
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
        if (isPuzzleSolved()) {
            showToast("Khối Rubik đã hoàn thành sẵn!");
            return;
        }
        const sol = getSolutionFromHistory(moveHistory);
        if (!sol.length) {
            showToast("Không tìm thấy bước giải.");
            return;
        }
        closeGuide();
        isAutoSolving = true;
        gameMode = "ai";
        updateModeUI();
        startTimerIfNeeded();
        showToast(`AI đang tự giải trong ${sol.length} bước...`);
        sol.forEach((m, idx) => {
            animQueue.push({
                move: m,
                onComplete: (done) => {
                    moveHistory.push(done);
                    moveHistory = simplifyHistory(moveHistory);
                    aiMoves++;
                    updateCountersUI();
                    saveSession();
                    if (idx === sol.length - 1 || isPuzzleSolved()) {
                        animQueue = [];
                        handleSolved();
                    }
                },
            });
        });
    }

    function openGuide() {
        if (isScrambling || isAutoSolving || isPaused) return;
        if (isPuzzleSolved()) {
            showToast("Khối Rubik đã hoàn thành!");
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
        hideSliceHighlight();
    }

    function renderGuideUI() {
        if (!guideActive) return;
        const sol = getSolutionFromHistory(moveHistory);
        if (!sol.length) {
            closeGuide();
            return;
        }
        const next = sol[0];
        const degStep = Math.round(360 / CFG.turnOrder);
        elGuideCount.textContent = `Còn ${sol.length} bước`;
        elGuideDesc.textContent = `${PUZZLE.axes[next.axisIdx].label} • ${PUZZLE.layers[next.layerIdx].label}`;
        elGuideDetail.textContent = `Chiều xoay: ${next.dir > 0 ? `Ngược chiều (+${degStep}°)` : `Thuận chiều (-${degStep}°)`}`;
        showSliceHighlight(next.axisIdx, next.layerIdx, 0x10b981);
    }

    function executeOneGuideStep() {
        if (!guideActive || isPaused || currentAnim || animQueue.length > 0)
            return;
        const sol = getSolutionFromHistory(moveHistory);
        if (!sol.length) {
            closeGuide();
            return;
        }
        startTimerIfNeeded();
        animQueue.push({
            move: sol[0],
            onComplete: (done) => {
                moveHistory.push(done);
                moveHistory = simplifyHistory(moveHistory);
                aiMoves++;
                updateCountersUI();
                saveSession();
                if (isPuzzleSolved()) {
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
        localStorage.removeItem(SESSION_KEY);
        closeGuide();
        elRestoredBanner.classList.add("hidden");
        buildPieceMeshes();
        updateCountersUI();
        updateModeUI();
        updatePauseButtonUI();
        updateStatusUI("solved");
        showToast(`Đã đặt lại ${CFG.name} về trạng thái ban đầu.`);
    }

    // Confetti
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
                color: CFG.colors[
                    Math.floor(Math.random() * CFG.colors.length)
                ],
                rot: Math.random() * Math.PI * 2,
                vrot: (Math.random() - 0.5) * 0.25,
                life: 1,
            });
        }
    }
    function updateConfetti() {
        if (!confettiParticles.length) return;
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
                   10. UI BINDINGS & MAIN LOOP
                   ===================================================================== */
    function initUI() {
        const axWrap = document.getElementById("axis-buttons");
        PUZZLE.axes.forEach((ax, idx) => {
            const btn = document.createElement("button");
            btn.className = `axis-btn btn-game px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-xs font-bold text-slate-200 flex items-center gap-1.5 ${idx === 0 ? "axis-btn-active" : ""}`;
            const dot = ax.swatch
                ? `<span class="w-2.5 h-2.5 rounded-full border border-white/40 inline-block" style="background:${ax.swatch}"></span>`
                : "";
            btn.innerHTML = `${dot}<span>${ax.label}</span>`;
            btn.addEventListener("click", () => {
                selectedAxis = idx;
                axWrap
                    .querySelectorAll(".axis-btn")
                    .forEach((b) => b.classList.remove("axis-btn-active"));
                btn.classList.add("axis-btn-active");
            });
            btn.addEventListener("mouseenter", () => {
                if (!guideActive) showSliceHighlight(idx, selectedLayer);
            });
            btn.addEventListener("mouseleave", () => {
                if (!guideActive) hideSliceHighlight();
            });
            axWrap.appendChild(btn);
        });

        const layWrap = document.getElementById("layer-buttons");
        PUZZLE.layers.forEach((lay, idx) => {
            const btn = document.createElement("button");
            btn.className = `layer-btn btn-game px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800/90 text-xs font-bold text-slate-200 ${idx === 0 ? "layer-btn-active" : ""}`;
            btn.textContent = lay.label;
            btn.addEventListener("click", () => {
                selectedLayer = idx;
                layWrap
                    .querySelectorAll(".layer-btn")
                    .forEach((b) => b.classList.remove("layer-btn-active"));
                btn.classList.add("layer-btn-active");
            });
            btn.addEventListener("mouseenter", () => {
                if (!guideActive) showSliceHighlight(selectedAxis, idx);
            });
            btn.addEventListener("mouseleave", () => {
                if (!guideActive) hideSliceHighlight();
            });
            layWrap.appendChild(btn);
        });

        const scGroup = document.getElementById("scramble-count-group");
        CFG.scrambleOptions.forEach((cnt, i) => {
            const b = document.createElement("button");
            b.className =
                i === 0
                    ? "scramble-cnt-btn px-2 py-0.5 rounded-md bg-sky-500 text-slate-950 font-bold"
                    : "scramble-cnt-btn px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700";
            b.textContent = String(cnt);
            b.addEventListener("click", () => {
                scrambleCount = cnt;
                scGroup.querySelectorAll(".scramble-cnt-btn").forEach((x) => {
                    x.className =
                        "scramble-cnt-btn px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700";
                });
                b.className =
                    "scramble-cnt-btn px-2 py-0.5 rounded-md bg-sky-500 text-slate-950 font-bold";
            });
            scGroup.appendChild(b);
        });

        document.getElementById("btn-rot-cw").addEventListener("click", () =>
            enqueuePlayerMove({
                axisIdx: selectedAxis,
                layerIdx: selectedLayer,
                dir: -1,
            }),
        );
        document.getElementById("btn-rot-ccw").addEventListener("click", () =>
            enqueuePlayerMove({
                axisIdx: selectedAxis,
                layerIdx: selectedLayer,
                dir: 1,
            }),
        );
        document.getElementById("btn-undo").addEventListener("click", doUndo);
        document
            .getElementById("btn-header-focus")
            .addEventListener("click", () => setFocusMode(!isFocusMode));
        document
            .getElementById("btn-toggle-focus")
            .addEventListener("click", () => setFocusMode(!isFocusMode));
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
        elBtnFocusPause.addEventListener("click", () =>
            isPaused ? resumeGame() : pauseGame(),
        );

        window.addEventListener("keydown", (e) => {
            if (
                e.target &&
                (e.target.tagName === "INPUT" ||
                    e.target.tagName === "TEXTAREA")
            )
                return;
            if (e.key === "Escape" && isFocusMode) setFocusMode(false);
            else if (
                (e.key === "f" || e.key === "F") &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey
            )
                setFocusMode(!isFocusMode);
        });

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
        elBtnPauseTimer.addEventListener("click", () =>
            isPaused ? resumeGame() : pauseGame(),
        );
        document
            .getElementById("btn-overlay-resume")
            .addEventListener("click", resumeGame);
        document
            .getElementById("btn-banner-resume")
            .addEventListener("click", resumeGame);

        document
            .getElementById("speed-slider")
            .addEventListener("input", (e) => {
                currentSpeedLevel = Number(e.target.value);
                document.getElementById("speed-label").textContent =
                    SPEED_NAMES[currentSpeedLevel];
            });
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

        const clearWrap = document.getElementById("clear-records-wrap");
        function bindClear() {
            clearWrap.innerHTML =
                '<button id="btn-clear-records" class="text-xs text-slate-400 hover:text-rose-400 transition-colors">Xóa kỷ lục</button>';
            document
                .getElementById("btn-clear-records")
                .addEventListener("click", () => {
                    clearWrap.innerHTML = `<div class="flex items-center gap-1.5 text-xs"><span class="text-slate-400">Chắc chắn?</span><button id="btn-cy" class="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 font-semibold">Xóa</button><button id="btn-cn" class="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">Hủy</button></div>`;
                    document
                        .getElementById("btn-cy")
                        .addEventListener("click", () => {
                            localStorage.removeItem(RECORDS_KEY);
                            renderRecordsUI();
                            bindClear();
                            showToast("Đã xóa toàn bộ kỷ lục.");
                        });
                    document
                        .getElementById("btn-cn")
                        .addEventListener("click", bindClear);
                });
        }
        bindClear();

        const vModal = document.getElementById("victory-modal");
        document
            .getElementById("btn-victory-close")
            .addEventListener("click", () => {
                vModal.classList.add("hidden");
                vModal.classList.remove("flex");
            });
        document
            .getElementById("btn-victory-scramble")
            .addEventListener("click", () => {
                vModal.classList.add("hidden");
                vModal.classList.remove("flex");
                doScramble();
            });
        const mModal = document.getElementById("manual-modal");
        document
            .getElementById("btn-manual-modal")
            .addEventListener("click", () => {
                mModal.classList.remove("hidden");
                mModal.classList.add("flex");
            });
        document
            .getElementById("btn-manual-close")
            .addEventListener("click", () => {
                mModal.classList.add("hidden");
                mModal.classList.remove("flex");
            });
        mModal.addEventListener("click", (e) => {
            if (e.target === mModal) {
                mModal.classList.add("hidden");
                mModal.classList.remove("flex");
            }
        });

        window.addEventListener("beforeunload", saveSession);
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden") saveSession();
        });
        renderRecordsUI();
    }

    let lastFrame = performance.now();
    function animate(now) {
        requestAnimationFrame(animate);
        const dt = Math.min(now - lastFrame, 50);
        lastFrame = now;
        if (Math.abs(camVelX) > 1e-4 || Math.abs(camVelY) > 1e-4) {
            camVelX *= 0.88;
            camVelY *= 0.88;
            rotateCameraTrackball(camVelX, camVelY);
        }
        if (timerRunning && !isPaused) {
            timerElapsedMs = now - timerStartMs;
            const s = formatTime(timerElapsedMs);
            elTimer.textContent = s;
            elFocusTimer.textContent = s;
        }
        if (!currentAnim) startNextAnimation();
        if (currentAnim && !isPaused) {
            currentAnim.elapsed += dt;
            const t = Math.min(currentAnim.elapsed / currentAnim.duration, 1);
            const eased = 1 - Math.pow(1 - t, 3);
            pivotGroup.quaternion.setFromAxisAngle(
                currentAnim.axVec,
                currentAnim.totalAngle * eased,
            );
            if (t >= 1) finishCurrentAnimation();
        }
        updateConfetti();
        renderer.render(scene, camera);
    }

    window.onload = function () {
        initThree();
        initUI();
        restoreSessionIfExists();
        lastFrame = performance.now();
        requestAnimationFrame(animate);
    };
})();
