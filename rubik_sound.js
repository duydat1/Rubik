(() => {
    const initSound = () => {
        // 1. TỰ TÌM VỊ TRÍ HEADER ĐỂ CHÈN NÚT [🎵 Nhạc]
        const refBtn = Array.from(document.querySelectorAll("button")).find(
            (b) =>
                ["Hướng dẫn", "Âm thanh", "Đặt lại góc nhìn"].some((txt) =>
                    b.textContent.includes(txt),
                ),
        );

        const toggleMusicBtn = document.createElement("button");
        toggleMusicBtn.id = "toggle-music-bar";
        toggleMusicBtn.innerHTML = `<span>🎵</span><span class="hidden sm:inline">Nhạc</span>`;
        toggleMusicBtn.title = "Mở trình phát nhạc";

        if (refBtn) {
            toggleMusicBtn.className = refBtn.className;
            toggleMusicBtn.style.cssText = refBtn.style.cssText;
            toggleMusicBtn.style.alignSelf = "stretch";
            refBtn.parentElement.insertBefore(toggleMusicBtn, refBtn);
        } else {
            Object.assign(toggleMusicBtn.style, {
                position: "fixed",
                top: "14px",
                right: "14px",
                zIndex: "9999",
                padding: "8px 12px",
                borderRadius: "10px",
                cursor: "pointer",
            });
            document.body.appendChild(toggleMusicBtn);
        }

        // 2. BƠM CSS CHO THANH NHẠC NỔI
        const style = document.createElement("style");
        style.textContent = `
            #rubik-music-panel {
                position: fixed;
                top: 64px;
                left: 50%;
                transform: translateX(-50%) translateY(-10px);
                z-index: 9999;
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: 6px;
                padding: 8px 12px;
                width: 440px;
                max-width: calc(100vw - 24px);
                box-sizing: border-box;
                border-radius: 14px;
                border: 1px solid rgba(255, 255, 255, 0.2);
                background: rgba(15, 23, 42, 0.92);
                backdrop-filter: blur(12px);
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.2s ease, transform 0.2s ease, width 0.25s ease;
            }
            #rubik-music-panel.open {
                opacity: 1;
                pointer-events: auto;
                transform: translateX(-50%) translateY(0);
            }
            #rubik-music-panel.expanded {
                width: calc(100vw - 24px);
            }
            #rubik-music-panel.expanded #rm-prev,
            #rubik-music-panel.expanded #rm-next,
            #rubik-music-panel.expanded #rm-reset,
            #rubik-music-panel.expanded #rm-loop,
            #rubik-music-panel.expanded #rm-shuffle,
            #rubik-music-panel.expanded .rm-vol-wrap {
                display: none !important;
            }
            /* Thanh trượt nhỏ gọn căn giữa phía trên */
            #rm-seek {
                display: block;
                width: 86%;
                margin: 0 auto 2px;
                height: 4px;
                cursor: pointer;
                appearance: none;
                -webkit-appearance: none;
                border-radius: 999px;
                background: linear-gradient(
                    90deg,
                    #38bdf8 var(--seek-pct, 0%),
                    rgba(148, 163, 184, 0.3) var(--seek-pct, 0%)
                );
                outline: none;
            }
            #rm-seek::-webkit-slider-thumb {
                -webkit-appearance: none;
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #38bdf8;
                cursor: pointer;
                transition: transform 0.15s;
            }
            #rm-seek:hover::-webkit-slider-thumb {
                transform: scale(1.3);
            }
            #rm-seek::-moz-range-thumb {
                width: 7px;
                height: 7px;
                border: none;
                border-radius: 50%;
                background: #38bdf8;
                cursor: pointer;
            }
            .rm-top-row {
                display: flex;
                align-items: center;
                gap: 4px;
                width: 100%;
            }
            .rm-search-wrap {
                position: relative;
                flex: 1;
                min-width: 0;
                display: flex;
                align-items: center;
            }
            #rm-url {
                width: 100%;
                min-width: 0;
                padding: 6px 24px 6px 10px;
                border-radius: 8px;
                border: 1px solid rgba(255, 255, 255, 0.2);
                background: rgba(30, 41, 59, 0.9);
                color: #f8fafc;
                outline: none;
                font-size: 13px;
            }
            #rm-clear {
                position: absolute;
                right: 6px;
                top: 50%;
                transform: translateY(-50%);
                background: transparent;
                border: none;
                color: #94a3b8;
                font-size: 13px;
                font-weight: bold;
                cursor: pointer;
                padding: 2px 4px;
                display: none;
                line-height: 1;
            }
            #rm-clear:hover {
                color: #f8fafc;
                transform: translateY(-50%) scale(1.15);
            }
            #rm-play, #rm-prev, #rm-next, #rm-reset, #rm-loop, #rm-shuffle, #rm-vol-btn {
                background: transparent;
                border: none;
                font-size: 16px;
                cursor: pointer;
                padding: 3px 4px;
                color: #f8fafc;
                transition: transform 0.15s, opacity 0.2s;
                flex-shrink: 0;
            }
            #rm-play:hover, #rm-prev:hover, #rm-next:hover,
            #rm-reset:hover, #rm-loop:hover, #rm-shuffle:hover, #rm-vol-btn:hover {
                transform: scale(1.15);
            }
            .rm-vol-wrap {
                position: relative;
                display: flex;
                align-items: center;
            }
            .rm-vol-popup {
                display: none;
                position: absolute;
                top: calc(100% + 12px);
                right: 0;
                padding: 8px 12px;
                border-radius: 12px;
                border: 1px solid rgba(255, 255, 255, 0.2);
                background: rgba(15, 23, 42, 0.95);
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
                z-index: 20;
            }
            .rm-vol-popup::before {
                content: "";
                position: absolute;
                top: -14px;
                left: 0;
                right: 0;
                height: 14px;
            }
            .rm-vol-wrap:hover .rm-vol-popup,
            .rm-vol-wrap.show .rm-vol-popup {
                display: flex;
            }
            #rm-vol-slider {
                width: 100px;
                cursor: pointer;
                accent-color: #38bdf8;
            }
            .rm-history-dropdown {
                display: grid;
                grid-template-rows: 0fr;
                opacity: 0;
                transform: translateY(-8px);
                pointer-events: none;
                margin-top: 0;
                transition:
                    grid-template-rows 0.35s cubic-bezier(0.16, 1, 0.3, 1),
                    opacity 0.3s ease,
                    transform 0.35s cubic-bezier(0.16, 1, 0.3, 1),
                    margin-top 0.35s ease;
            }
            .rm-history-dropdown.open {
                grid-template-rows: 1fr;
                opacity: 1;
                transform: translateY(0);
                pointer-events: auto;
                margin-top: 2px;
            }
            .rm-history-inner {
                overflow: hidden;
            }
            .rm-history-list {
                max-height: 210px;
                overflow-y: auto;
                scrollbar-width: none;
                display: flex;
                flex-direction: column;
                gap: 4px;
                padding-top: 6px;
                border-top: 1px solid rgba(255, 255, 255, 0.15);
            }
            .rm-history-list::-webkit-scrollbar {
                display: none;
            }
            .rm-history-item {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                padding: 6px 10px;
                border-radius: 8px;
                background: rgba(30, 41, 59, 0.75);
                color: #f8fafc;
                font-size: 12.5px;
                cursor: pointer;
                transition: background 0.15s;
            }
            .rm-history-item:hover {
                background: rgba(56, 189, 248, 0.25);
            }
            .rm-history-title {
                flex: 1;
                min-width: 0;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                text-align: left;
            }
            .rm-history-actions {
                display: flex;
                align-items: center;
                gap: 2px;
                flex-shrink: 0;
            }
            .rm-history-del, .rm-history-copy {
                background: transparent;
                border: none;
                font-size: 14px;
                cursor: pointer;
                padding: 2px 4px;
                border-radius: 6px;
                transition: transform 0.15s;
            }
            .rm-history-del:hover, .rm-history-copy:hover {
                transform: scale(1.2);
            }
        `;
        document.head.appendChild(style);

        // 3. TẠO KHUNG TRÌNH PHÁT NHẠC
        const panel = document.createElement("div");
        panel.id = "rubik-music-panel";
        panel.innerHTML = `
            <input type="range" id="rm-seek" min="0" max="100" step="0.1" value="0" title="Tua thời gian" />
            <div class="rm-top-row">
                <div class="rm-search-wrap">
                    <input type="text" id="rm-url" placeholder="Dán link nhạc hoặc playlist..." />
                    <button id="rm-clear" type="button" title="Xóa link & dừng nhạc">✕</button>
                </div>
                <button id="rm-play" title="Phát / Tạm dừng">▶️</button>
                <button id="rm-prev" title="Bài trước trong lịch sử">⏮️</button>
                <button id="rm-next" title="Bài tiếp theo trong lịch sử">⏭️</button>
                <button id="rm-reset" title="Phát lại từ đầu">🔄</button>
                <button id="rm-loop" title="Lặp lại 1 bài">🔁</button>
                <button id="rm-shuffle" title="Ngẫu nhiên tất cả lịch sử">🔀</button>
                <div class="rm-vol-wrap">
                    <button id="rm-vol-btn" title="Âm lượng">🔊</button>
                    <div class="rm-vol-popup">
                        <input type="range" id="rm-vol-slider" min="0" max="1" step="0.01" value="1" />
                    </div>
                </div>
            </div>
            <div class="rm-history-dropdown">
                <div class="rm-history-inner">
                    <div class="rm-history-list"></div>
                </div>
            </div>
            <video id="rm-media" style="display:none"></video>
            <div id="rm-yt" style="position:fixed;width:1px;height:1px;opacity:0;pointer-events:none"></div>
            <iframe id="rm-sc" style="display:none" allow="autoplay"></iframe>
        `;
        document.body.appendChild(panel);

        // 4. LOGIC PLAYLIST, LỊCH SỬ, RANDOM & ĐỒNG BỘ LOCALSTORAGE
        const urlInput = document.getElementById("rm-url");
        const clearBtn = document.getElementById("rm-clear");
        const seekSlider = document.getElementById("rm-seek");
        const playBtn = document.getElementById("rm-play");
        const prevBtn = document.getElementById("rm-prev");
        const nextBtn = document.getElementById("rm-next");
        const resetBtn = document.getElementById("rm-reset");
        const loopBtn = document.getElementById("rm-loop");
        const shuffleBtn = document.getElementById("rm-shuffle");
        const volWrap = panel.querySelector(".rm-vol-wrap");
        const volBtn = document.getElementById("rm-vol-btn");
        const volSlider = document.getElementById("rm-vol-slider");
        const historyDropdown = panel.querySelector(".rm-history-dropdown");
        const historyList = panel.querySelector(".rm-history-list");
        const media = document.getElementById("rm-media");
        const scFrame = document.getElementById("rm-sc");

        let activeType = null;
        let ytPlayer = null;
        let ytReady = false;
        let pendingYt = null;
        let isYtPlaylist = false;
        let scWidget = null;
        let isShuffle = localStorage.getItem("music_shuffle") === "true";
        let isLoop = isShuffle
            ? false
            : localStorage.getItem("music_loop") !== "false";
        let currentUrl = "";
        let currentTitle = "";
        let isSeeking = false;
        let isReadyToSave = false;
        let needUnmute = false;

        function getHistory() {
            try {
                return JSON.parse(
                    localStorage.getItem("music_history") || "[]",
                );
            } catch {
                return [];
            }
        }

        function saveToHistory(url, title, moveToTop = false) {
            if (!url) return;
            const displayTitle = (title || url).trim();
            let list = getHistory();
            const existingIdx = list.findIndex((item) => item.url === url);

            if (existingIdx !== -1) {
                if (moveToTop) {
                    list.splice(existingIdx, 1);
                    list.unshift({ url, title: displayTitle });
                } else {
                    list[existingIdx].title = displayTitle;
                }
            } else {
                list.unshift({ url, title: displayTitle });
            }

            if (list.length > 100) list = list.slice(0, 100);
            localStorage.setItem("music_history", JSON.stringify(list));
            renderHistory();
        }

        function copyText(text, btnEl) {
            const done = () => {
                btnEl.textContent = "✅";
                setTimeout(() => (btnEl.textContent = "📋"), 1200);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard
                    .writeText(text)
                    .then(done)
                    .catch(() => fallbackCopy(text, done));
            } else {
                fallbackCopy(text, done);
            }
        }

        function fallbackCopy(text, cb) {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
            cb();
        }

        function renderHistory() {
            const items = getHistory();
            historyList.innerHTML = "";
            items.forEach((item) => {
                const row = document.createElement("div");
                row.className = "rm-history-item";
                row.title = item.title;

                const titleSpan = document.createElement("span");
                titleSpan.className = "rm-history-title";
                titleSpan.textContent = item.title;

                const actions = document.createElement("div");
                actions.className = "rm-history-actions";

                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.className = "rm-history-del";
                delBtn.title = "Xóa bài này khỏi lịch sử";
                delBtn.textContent = "🗑️";
                delBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    const updated = getHistory().filter(
                        (x) => x.url !== item.url,
                    );
                    localStorage.setItem(
                        "music_history",
                        JSON.stringify(updated),
                    );
                    renderHistory();
                    if (updated.length === 0) {
                        historyDropdown.classList.remove("open");
                    }
                });

                const copyBtn = document.createElement("button");
                copyBtn.type = "button";
                copyBtn.className = "rm-history-copy";
                copyBtn.title = "Copy link bài này";
                copyBtn.textContent = "📋";
                copyBtn.addEventListener("click", (e) => {
                    e.stopPropagation();
                    copyText(item.url, copyBtn);
                });

                row.addEventListener("click", () => {
                    historyDropdown.classList.remove("open");
                    panel.classList.remove("expanded");
                    localStorage.setItem("music_time", 0);
                    localStorage.setItem("music_index", 0);
                    localStorage.setItem("music_playing", "true");
                    currentTitle = item.title;
                    urlInput.value = item.title;
                    urlInput.title = item.title;
                    loadLink(item.url, 0, true, 0, false);
                });

                actions.appendChild(delBtn);
                actions.appendChild(copyBtn);
                row.appendChild(titleSpan);
                row.appendChild(actions);
                historyList.appendChild(row);
            });
        }
        renderHistory();

        function toggleClearBtn() {
            clearBtn.style.display = urlInput.value.trim() ? "block" : "none";
        }

        function setSongTitle(title) {
            const raw = (title || "").trim();
            if (!raw) return;
            const formatted =
                isYtPlaylist && !raw.startsWith("📑") ? `📑 ${raw}` : raw;
            if (formatted === currentTitle) return;
            currentTitle = formatted;
            urlInput.value = formatted;
            urlInput.title = formatted;
            localStorage.setItem("music_title", formatted);
            toggleClearBtn();
            saveToHistory(currentUrl, formatted, false);
        }

        function extractTitleFromUrl(link) {
            try {
                const cleanPath = link.split(/[?#]/)[0];
                const rawName = decodeURIComponent(
                    cleanPath.split("/").pop() || "",
                );
                const noExt = rawName.replace(/\.[a-zA-Z0-9]{2,5}$/, "");
                return noExt.replace(/[_-]+/g, " ").trim() || link;
            } catch {
                return link;
            }
        }

        function updateSeekUI(current, duration) {
            if (isSeeking) return;
            if (!duration || isNaN(duration) || duration <= 0) {
                seekSlider.value = 0;
                seekSlider.style.setProperty("--seek-pct", "0%");
                return;
            }
            seekSlider.max = duration;
            seekSlider.value = Math.min(current, duration);
            const pct = Math.min(100, Math.max(0, (current / duration) * 100));
            seekSlider.style.setProperty("--seek-pct", `${pct}%`);
        }

        function updateModeButtonsUI() {
            loopBtn.style.opacity = isLoop ? "1" : "0.35";
            loopBtn.title = isLoop
                ? "Lặp lại 1 bài: Bật"
                : "Lặp lại 1 bài: Tắt";
            shuffleBtn.style.opacity = isShuffle ? "1" : "0.35";
            shuffleBtn.title = isShuffle
                ? "Ngẫu nhiên tất cả lịch sử: Bật"
                : "Ngẫu nhiên tất cả lịch sử: Tắt";
            media.loop = isLoop;
            if (ytReady && ytPlayer && ytPlayer.setLoop) {
                ytPlayer.setLoop(isLoop);
            }
        }
        updateModeButtonsUI();

        function updateVolIcon(v) {
            volBtn.textContent = v === 0 ? "🔇" : v < 0.5 ? "🔉" : "🔊";
        }

        function playHistoryStep(delta) {
            const items = getHistory();
            if (!items.length) return;
            const idx = items.findIndex((item) => item.url === currentUrl);
            let nextIdx;
            if (idx === -1) {
                nextIdx = delta > 0 ? 0 : items.length - 1;
            } else {
                nextIdx = (idx + delta + items.length) % items.length;
            }
            const target = items[nextIdx];
            localStorage.setItem("music_time", 0);
            localStorage.setItem("music_index", 0);
            localStorage.setItem("music_playing", "true");
            currentTitle = target.title;
            urlInput.value = target.title;
            urlInput.title = target.title;
            loadLink(target.url, 0, true, 0, false);
        }

        function playRandomFromHistory() {
            const items = getHistory();
            if (!items.length) {
                playBtn.textContent = "▶️";
                return;
            }
            const candidates =
                items.length > 1
                    ? items.filter((item) => item.url !== currentUrl)
                    : items;
            const pick =
                candidates[Math.floor(Math.random() * candidates.length)];
            localStorage.setItem("music_time", 0);
            localStorage.setItem("music_index", 0);
            localStorage.setItem("music_playing", "true");
            currentTitle = pick.title;
            urlInput.value = pick.title;
            urlInput.title = pick.title;
            loadLink(pick.url, 0, true, 0, false);
        }

        function handleTrackEnded() {
            if (isShuffle) {
                playRandomFromHistory();
            } else if (isLoop) {
                if (activeType === "yt" && ytReady && !isYtPlaylist) {
                    ytPlayer.seekTo(0, true);
                    ytPlayer.playVideo();
                } else if (activeType === "sc" && scWidget) {
                    scWidget.seekTo(0);
                    scWidget.play();
                    playBtn.textContent = "⏸️";
                } else if (activeType === "media") {
                    media.currentTime = 0;
                    media.play().catch(() => {});
                }
            } else if (!isYtPlaylist) {
                playBtn.textContent = "▶️";
            }
        }

        function syncProgressAndSave() {
            if (!currentUrl || !isReadyToSave) return;
            localStorage.setItem("music_url", currentUrl);
            localStorage.setItem("music_vol", volSlider.value);

            if (activeType === "media") {
                const cur = media.currentTime || 0;
                const dur = media.duration || 0;
                updateSeekUI(cur, dur);
                localStorage.setItem("music_time", cur);
                localStorage.setItem("music_playing", !media.paused);
            } else if (
                activeType === "yt" &&
                ytReady &&
                ytPlayer.getCurrentTime
            ) {
                const state = ytPlayer.getPlayerState();
                if (state !== 1 && state !== 2) return;
                const cur = ytPlayer.getCurrentTime() || 0;
                const dur = ytPlayer.getDuration ? ytPlayer.getDuration() : 0;
                updateSeekUI(cur, dur);
                localStorage.setItem("music_time", cur);
                localStorage.setItem("music_playing", state === 1);
                if (isYtPlaylist && ytPlayer.getPlaylistIndex) {
                    localStorage.setItem(
                        "music_index",
                        ytPlayer.getPlaylistIndex(),
                    );
                }
                const ytTitle =
                    ytPlayer.getVideoData && ytPlayer.getVideoData().title;
                if (ytTitle) setSongTitle(ytTitle);
            } else if (activeType === "sc" && scWidget) {
                scWidget.getPosition((ms) => {
                    const cur = (ms || 0) / 1000;
                    localStorage.setItem("music_time", cur);
                    scWidget.getDuration((durMs) => {
                        updateSeekUI(cur, (durMs || 0) / 1000);
                    });
                });
                scWidget.isPaused((p) =>
                    localStorage.setItem("music_playing", !p),
                );
            }
        }

        setInterval(syncProgressAndSave, 500);
        window.addEventListener("beforeunload", syncProgressAndSave);

        function startYoutube(cfg) {
            isYtPlaylist = Boolean(cfg.listId);
            if (cfg.listId) {
                ytPlayer.loadPlaylist({
                    list: cfg.listId,
                    listType: "playlist",
                    index: cfg.index || 0,
                    startSeconds: cfg.start || 0,
                });
                ytPlayer.setLoop(isLoop);
            } else {
                ytPlayer.loadVideoById({
                    videoId: cfg.videoId,
                    startSeconds: cfg.start || 0,
                });
            }
            ytPlayer.setVolume(volSlider.value * 100);
            if (cfg.autoplay) {
                if (needUnmute) ytPlayer.mute();
                ytPlayer.playVideo();
            } else {
                ytPlayer.pauseVideo();
                isReadyToSave = true;
            }
        }

        function createYtPlayer() {
            ytPlayer = new YT.Player("rm-yt", {
                height: "1",
                width: "1",
                playerVars: { autoplay: 1, playsinline: 1 },
                events: {
                    onReady: () => {
                        ytReady = true;
                        if (pendingYt) {
                            startYoutube(pendingYt);
                            pendingYt = null;
                        }
                    },
                    onStateChange: (e) => {
                        if (e.data === 1 || e.data === 3) {
                            const ytTitle =
                                ytPlayer.getVideoData &&
                                ytPlayer.getVideoData().title;
                            if (ytTitle) setSongTitle(ytTitle);
                        }
                        if (e.data === 1) {
                            isReadyToSave = true;
                            playBtn.textContent = "⏸️";
                        }
                        if (e.data === 2) {
                            isReadyToSave = true;
                            playBtn.textContent = "▶️";
                        }
                        if (e.data === 0) {
                            handleTrackEnded();
                        }
                    },
                    onError: () => {
                        activeType = null;
                        playBtn.textContent = "▶️";
                    },
                },
            });
        }

        if (window.YT && window.YT.Player) {
            createYtPlayer();
        } else {
            window.onYouTubeIframeAPIReady = createYtPlayer;
            const ytScript = document.createElement("script");
            ytScript.src = "https://www.youtube.com/iframe_api";
            document.head.appendChild(ytScript);
        }

        const scScript = document.createElement("script");
        scScript.src = "https://w.soundcloud.com/player/api.js";
        document.head.appendChild(scScript);

        function stopAll() {
            isReadyToSave = false;
            media.pause();
            media.removeAttribute("src");
            media.load();
            if (ytReady && ytPlayer.stopVideo) ytPlayer.stopVideo();
            scFrame.removeAttribute("src");
            scWidget = null;
            activeType = null;
            isYtPlaylist = false;
            playBtn.textContent = "▶️";
            updateSeekUI(0, 0);
        }

        function loadLink(
            link,
            startTime = 0,
            autoplay = true,
            startIndex = 0,
            moveToTop = false,
        ) {
            stopAll();
            currentUrl = link;
            if (!link) {
                currentTitle = "";
                urlInput.title = "";
                localStorage.removeItem("music_url");
                localStorage.removeItem("music_title");
                localStorage.removeItem("music_time");
                localStorage.removeItem("music_index");
                toggleClearBtn();
                return;
            }
            toggleClearBtn();
            saveToHistory(link, currentTitle || link, moveToTop);

            const isYtDomain = /(?:youtube\.com|youtu\.be)/i.test(link);
            const listMatch = link.match(/[?&]list=([a-zA-Z0-9_-]+)/);
            const vidMatch = link.match(
                /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
            );

            if (isYtDomain && (listMatch || vidMatch)) {
                activeType = "yt";
                const idxMatch = link.match(/[?&]index=(\d+)/);
                const targetIndex =
                    startIndex > 0
                        ? startIndex
                        : idxMatch
                          ? Math.max(0, parseInt(idxMatch[1], 10) - 1)
                          : 0;

                const cfg = {
                    listId: listMatch ? listMatch[1] : null,
                    videoId: vidMatch ? vidMatch[1] : null,
                    index: targetIndex,
                    start: startTime,
                    autoplay,
                };
                if (ytReady) startYoutube(cfg);
                else pendingYt = cfg;
                return;
            }

            if (link.includes("soundcloud.com/")) {
                activeType = "sc";
                scFrame.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(link)}&auto_play=${autoplay}`;
                scFrame.onload = () => {
                    if (!window.SC) return;
                    scWidget = SC.Widget(scFrame);
                    scWidget.bind(SC.Widget.Events.READY, () => {
                        scWidget.setVolume(volSlider.value * 100);
                        scWidget.getCurrentSound((sound) => {
                            if (sound && sound.title) setSongTitle(sound.title);
                        });
                        if (startTime > 0) scWidget.seekTo(startTime * 1000);
                        if (autoplay) {
                            scWidget.play();
                            playBtn.textContent = "⏸️";
                        }
                        isReadyToSave = true;
                    });
                    scWidget.bind(SC.Widget.Events.PLAY, () => {
                        isReadyToSave = true;
                        scWidget.getCurrentSound((sound) => {
                            if (sound && sound.title) setSongTitle(sound.title);
                        });
                    });
                    scWidget.bind(SC.Widget.Events.FINISH, () => {
                        handleTrackEnded();
                    });
                };
                return;
            }

            activeType = "media";
            media.src = link;
            media.loop = isLoop;
            media.volume = parseFloat(volSlider.value);
            media.onloadedmetadata = () => {
                if (startTime > 0 && startTime < media.duration)
                    media.currentTime = startTime;
                updateSeekUI(media.currentTime, media.duration);
                if (autoplay) {
                    media
                        .play()
                        .then(() => {
                            isReadyToSave = true;
                            playBtn.textContent = "⏸️";
                            setSongTitle(extractTitleFromUrl(link));
                        })
                        .catch(() => {
                            setSongTitle(extractTitleFromUrl(link));
                        });
                } else {
                    isReadyToSave = true;
                    setSongTitle(extractTitleFromUrl(link));
                }
            };
            media.onerror = () => {
                activeType = null;
                playBtn.textContent = "▶️";
            };
        }

        urlInput.addEventListener("input", () => {
            const link = urlInput.value.trim();
            currentTitle = "";
            localStorage.removeItem("music_title");
            localStorage.setItem("music_time", 0);
            localStorage.setItem("music_index", 0);
            localStorage.setItem("music_playing", "true");
            toggleClearBtn();
            if (link) historyDropdown.classList.remove("open");
            loadLink(link, 0, true, 0, true);
        });

        clearBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            urlInput.value = "";
            loadLink("", 0, false, 0, false);
            urlInput.focus();
        });

        seekSlider.addEventListener("input", () => {
            isSeeking = true;
            const val = parseFloat(seekSlider.value);
            const max = parseFloat(seekSlider.max) || 100;
            seekSlider.style.setProperty("--seek-pct", `${(val / max) * 100}%`);
        });

        seekSlider.addEventListener("change", () => {
            const target = parseFloat(seekSlider.value);
            localStorage.setItem("music_time", target);
            if (activeType === "media") {
                media.currentTime = target;
            } else if (activeType === "yt" && ytReady) {
                ytPlayer.seekTo(target, true);
            } else if (activeType === "sc" && scWidget) {
                scWidget.seekTo(target * 1000);
            }
            isSeeking = false;
        });

        playBtn.onclick = () => {
            if (activeType === "yt" && ytReady) {
                ytPlayer.getPlayerState() === 1
                    ? ytPlayer.pauseVideo()
                    : ytPlayer.playVideo();
            } else if (activeType === "sc" && scWidget) {
                scWidget.isPaused((p) => {
                    p ? scWidget.play() : scWidget.pause();
                    playBtn.textContent = p ? "⏸️" : "▶️";
                });
            } else if (activeType === "media") {
                if (media.paused) {
                    media
                        .play()
                        .then(() => {
                            isReadyToSave = true;
                            playBtn.textContent = "⏸️";
                        })
                        .catch(() => {});
                } else {
                    media.pause();
                    playBtn.textContent = "▶️";
                }
            }
        };

        prevBtn.onclick = () => playHistoryStep(-1);
        nextBtn.onclick = () => playHistoryStep(1);

        resetBtn.onclick = () => {
            localStorage.setItem("music_time", 0);
            updateSeekUI(0, parseFloat(seekSlider.max));
            if (activeType === "yt" && ytReady) {
                ytPlayer.seekTo(0, true);
                ytPlayer.playVideo();
            } else if (activeType === "sc" && scWidget) {
                scWidget.seekTo(0);
                scWidget.play();
                playBtn.textContent = "⏸️";
            } else if (activeType === "media") {
                media.currentTime = 0;
                media
                    .play()
                    .then(() => (playBtn.textContent = "⏸️"))
                    .catch(() => {});
            }
        };

        loopBtn.onclick = () => {
            isLoop = !isLoop;
            if (isLoop) isShuffle = false;
            localStorage.setItem("music_loop", isLoop);
            localStorage.setItem("music_shuffle", isShuffle);
            updateModeButtonsUI();
        };

        shuffleBtn.onclick = () => {
            isShuffle = !isShuffle;
            if (isShuffle) isLoop = false;
            localStorage.setItem("music_shuffle", isShuffle);
            localStorage.setItem("music_loop", isLoop);
            updateModeButtonsUI();
        };

        volSlider.oninput = () => {
            const v = parseFloat(volSlider.value);
            media.volume = v;
            if (ytReady && ytPlayer.setVolume) ytPlayer.setVolume(v * 100);
            if (scWidget && scWidget.setVolume) scWidget.setVolume(v * 100);
            updateVolIcon(v);
            localStorage.setItem("music_vol", v);
        };

        toggleMusicBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            panel.classList.toggle("open");
        });

        urlInput.addEventListener("focus", () => {
            panel.classList.add("expanded");
            if (getHistory().length > 0) {
                renderHistory();
                historyDropdown.classList.add("open");
            }
            if (urlInput.value) urlInput.select();
        });

        urlInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                urlInput.blur();
                panel.classList.remove("expanded");
                historyDropdown.classList.remove("open");
            }
        });

        volBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            volWrap.classList.toggle("show");
        });

        document.addEventListener("click", (e) => {
            if (!panel.contains(e.target) && e.target !== toggleMusicBtn) {
                panel.classList.remove("expanded", "open");
                historyDropdown.classList.remove("open");
            }
            if (!volWrap.contains(e.target)) {
                volWrap.classList.remove("show");
            }
        });

        media.onended = () => {
            handleTrackEnded();
        };

        // Khôi phục nhạc khi mở hoặc F5 trang Rubik
        const savedVol = localStorage.getItem("music_vol");
        if (savedVol !== null) {
            volSlider.value = savedVol;
            updateVolIcon(parseFloat(savedVol));
        }

        const savedUrl = localStorage.getItem("music_url");
        const savedTitle = localStorage.getItem("music_title");
        if (savedUrl) {
            currentUrl = savedUrl;
            currentTitle = savedTitle || "";
            urlInput.value = savedTitle || savedUrl;
            urlInput.title = urlInput.value;
            toggleClearBtn();

            needUnmute = false;
            const shouldPlay =
                localStorage.getItem("music_playing") !== "false";
            if (shouldPlay) needUnmute = true;

            loadLink(
                savedUrl,
                parseFloat(localStorage.getItem("music_time")) || 0,
                shouldPlay,
                parseInt(localStorage.getItem("music_index"), 10) || 0,
                false,
            );

            if (shouldPlay) {
                const unlockAudio = () => {
                    if (activeType === "yt") {
                        if (!ytReady) return; // Chưa tải xong YouTube thì giữ lại sự kiện
                        ytPlayer.unMute();
                        ytPlayer.setVolume(volSlider.value * 100);
                        if (ytPlayer.getPlayerState() !== 1)
                            ytPlayer.playVideo();
                    } else if (activeType === "media" && media.paused) {
                        media
                            .play()
                            .then(() => {
                                isReadyToSave = true;
                                playBtn.textContent = "⏸️";
                            })
                            .catch(() => {});
                    } else if (activeType === "sc" && scWidget) {
                        scWidget.play();
                        playBtn.textContent = "⏸️";
                    }
                    needUnmute = false;
                    document.removeEventListener("pointerdown", unlockAudio);
                };
                document.addEventListener("pointerdown", unlockAudio);
            }
        }

        // 5. TỰ ĐỘNG THÊM COPYRIGHT Ở GÓC DƯỚI BÊN PHẢI MỌI TRANG RUBIK
        if (!document.getElementById("copyright")) {
            const copyrightEl = document.createElement("div");
            copyrightEl.id = "copyright";
            copyrightEl.textContent = "© 2026 RUBIK - duydat1";
            Object.assign(copyrightEl.style, {
                position: "fixed",
                bottom: "12px",
                right: "16px",
                zIndex: "999",
                fontSize: "13px",
                fontWeight: "600",
                color: "rgba(248, 250, 252, 0.65)",
                userSelect: "none",
                pointerEvents: "none",
                fontFamily: "sans-serif",
            });
            document.body.appendChild(copyrightEl);
        }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initSound);
    } else {
        initSound();
    }
})();

// 6. TỰ ĐỘNG THÊM NÚT HOME + MENU 17 RUBIK KÍNH MỜ BÚNG KIỂU iOS CẠNH CHỮ "3D"
const ALL_RUBIKS = [
    { name: "Rubik 2×2×2 3D", href: "../cube/2x2x2.html", tag: "Cube" },
    { name: "Rubik 3×3×3 3D", href: "../cube/3x3x3.html", tag: "Cube" },
    { name: "Rubik 4×4×4 3D", href: "../cube/4x4x4.html", tag: "Cube" },
    { name: "Rubik 5×5×5 3D", href: "../cube/5x5x5.html", tag: "Cube" },
    { name: "Rubik 6×6×6 3D", href: "../cube/6x6x6.html", tag: "Cube" },
    { name: "Rubik 7×7×7 3D", href: "../cube/7x7x7.html", tag: "Cube" },
    { name: "Rubik 8×8×8 3D", href: "../cube/8x8x8.html", tag: "Cube" },
    { name: "Rubik 9×9×9 3D", href: "../cube/9x9x9.html", tag: "Cube" },
    {
        name: "Pyraminx 3×3 3D",
        href: "../bien_the/tam_giac_3x3.html",
        tag: "Biến thể",
    },
    {
        name: "Pyraminx 4×4 3D",
        href: "../bien_the/tam_giac_4x4.html",
        tag: "Biến thể",
    },
    {
        name: "Megaminx 12 Mặt 3D",
        href: "../bien_the/megaminx_3x3.html",
        tag: "Biến thể",
    },
    {
        name: "Megaminx 4×4 3D",
        href: "../bien_the/megaminx_4x4.html",
        tag: "Biến thể",
    },
    {
        name: "Hanoiminx 3D",
        href: "../bien_the/hanoiminx.html",
        tag: "Biến thể",
    },
    { name: "Skewb 3D", href: "../bien_the/skewb.html", tag: "Biến thể" },
    {
        name: "GAN Skewb M 3D",
        href: "../bien_the/gan_skewb_m.html",
        tag: "Biến thể",
    },
    {
        name: "Mirror / Bump 3D",
        href: "../bien_the/bump.html",
        tag: "Biến thể",
    },
    { name: "Ghost Cube 3D", href: "../bien_the/ghost.html", tag: "Biến thể" },
    { name: "Windmill 3D", href: "../bien_the/windmill.html", tag: "Biến thể" },
];

const titleEl =
    document.querySelector("header h1") ||
    Array.from(document.querySelectorAll("h1, h2")).find((el) =>
        el.textContent.trim().endsWith("3D"),
    );

if (titleEl && !document.getElementById("rubik-title-nav")) {
    const navStyle = document.createElement("style");
    navStyle.textContent = `
                #rubik-title-nav {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    margin-left: 8px;
                    vertical-align: middle;
                    flex-shrink: 0;
                }
                .rtn-btn {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 28px;
                    height: 28px;
                    border-radius: 9px;
                    border: 1px solid rgba(255, 255, 255, 0.2);
                    background: rgba(30, 41, 59, 0.65);
                    backdrop-filter: blur(12px);
                    -webkit-backdrop-filter: blur(12px);
                    color: #e2e8f0;
                    cursor: pointer;
                    text-decoration: none;
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25);
                    transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.2s, border-color 0.2s, color 0.2s;
                }
                .rtn-btn:hover {
                    background: rgba(56, 189, 248, 0.25);
                    border-color: rgba(56, 189, 248, 0.55);
                    color: #38bdf8;
                    transform: scale(1.08);
                }
                .rtn-btn:active {
                    transform: scale(0.94);
                }
                #rtn-arrow svg {
                    transition: transform 0.42s cubic-bezier(0.34, 1.56, 0.64, 1);
                }
                #rtn-arrow.open svg {
                    transform: rotate(180deg);
                }

                /* Bảng Liquid Glass búng kiểu iOS */
                #rtn-glass-menu {
                    position: fixed;
                    z-index: 10000;
                    box-sizing: border-box;
                    padding: 6px;
                    border-radius: 20px;
                    border: 1px solid rgba(255, 255, 255, 0.28);
                    background: linear-gradient(
                        160deg,
                        rgba(30, 41, 59, 0.68) 0%,
                        rgba(15, 23, 42, 0.82) 100%
                    );
                    backdrop-filter: blur(28px) saturate(200%);
                    -webkit-backdrop-filter: blur(28px) saturate(200%);
                    box-shadow:
                        0 24px 50px rgba(0, 0, 0, 0.58),
                        inset 0 1px 1px rgba(255, 255, 255, 0.45),
                        inset 0 -1px 1px rgba(255, 255, 255, 0.08);
                    /* Đặt tâm nở/thu trùng đúng tâm nút mũi tên phía trên */
                    transform-origin: 14px -22px;
                    opacity: 0;
                    filter: blur(16px);
                    transform: scale(0.08);
                    pointer-events: none;
                    /* Animation thu ngược vào nút mũi tên khi bấm ra ngoài */
                    transition:
                        transform 0.28s cubic-bezier(0.4, 0, 0.2, 1),
                        opacity 0.2s ease,
                        filter 0.22s ease;
                }
                #rtn-glass-menu.open {
                    opacity: 1;
                    filter: blur(0px);
                    transform: scale(1);
                    pointer-events: auto;
                    /* Animation bật bung lò xo từ nút mũi tên + rõ nét dần */
                    transition:
                        transform 0.52s cubic-bezier(0.22, 1.36, 0.36, 1),
                        opacity 0.2s ease-out,
                        filter 0.4s ease-out 0.07s;
                }

                /* Hiện tối đa 5 Rubik (5 * 42px + gap), ẩn thanh cuộn */
                #rtn-list {
                    max-height: 226px;
                    overflow-y: auto;
                    overscroll-behavior: contain;
                    scrollbar-width: none;
                    -ms-overflow-style: none;
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                #rtn-list::-webkit-scrollbar {
                    display: none;
                }
                .rtn-item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    height: 42px;
                    min-height: 42px;
                    padding: 0 14px;
                    border-radius: 13px;
                    color: #f8fafc;
                    text-decoration: none;
                    font-size: 13.5px;
                    font-weight: 600;
                    background: rgba(255, 255, 255, 0.04);
                    border: 1px solid transparent;
                    opacity: 0;
                    filter: blur(6px);
                    transform: translateY(-6px) scale(0.96);
                    transition:
                        opacity 0.22s ease,
                        filter 0.25s ease,
                        transform 0.25s ease,
                        background 0.18s ease,
                        border-color 0.18s ease;
                }
                #rtn-glass-menu.open .rtn-item {
                    opacity: 1;
                    filter: blur(0px);
                    transform: translateY(0) scale(1);
                    transition:
                        opacity 0.32s ease 0.1s,
                        filter 0.36s ease 0.1s,
                        transform 0.42s cubic-bezier(0.22, 1.25, 0.36, 1) 0.08s,
                        background 0.18s ease,
                        border-color 0.18s ease;
                }
                .rtn-item:hover {
                    background: rgba(56, 189, 248, 0.22);
                    border-color: rgba(56, 189, 248, 0.4);
                    transform: translateX(3px);
                }
                .rtn-item-tag {
                    font-size: 11px;
                    font-weight: 500;
                    padding: 2px 8px;
                    border-radius: 999px;
                    color: #94a3b8;
                    background: rgba(15, 23, 42, 0.55);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                }
                .rtn-item:hover .rtn-item-tag {
                    color: #38bdf8;
                    border-color: rgba(56, 189, 248, 0.35);
                }
            `;
    document.head.appendChild(navStyle);

    // Tạo cụm [Home] [Mũi tên] gắn ngay sau chữ "3D" trong tiêu đề
    const navCluster = document.createElement("span");
    navCluster.id = "rubik-title-nav";
    navCluster.innerHTML = `
                <a href="../../index.html" class="rtn-btn" title="Về trang chủ">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M3 10.5L12 3l9 7.5"></path>
                        <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"></path>
                    </svg>
                </a>
                <button type="button" id="rtn-arrow" class="rtn-btn" title="Chuyển nhanh sang Rubik khác">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                </button>
            `;
    titleEl.style.display = "inline-flex";
    titleEl.style.alignItems = "center";
    titleEl.style.flexWrap = "wrap";
    titleEl.appendChild(navCluster);

    // Tạo danh sách 17 Rubik còn lại (loại bỏ trang hiện tại)
    const currentFile = window.location.pathname.split("/").pop() || "";
    const otherRubiks = ALL_RUBIKS.filter(
        (item) => !item.href.endsWith("/" + currentFile),
    );

    const glassMenu = document.createElement("div");
    glassMenu.id = "rtn-glass-menu";
    glassMenu.innerHTML = `
                <div id="rtn-list">
                    ${otherRubiks
                        .map(
                            (r) => `
                        <a href="${r.href}" class="rtn-item">
                            <span>${r.name}</span>
                            <span class="rtn-item-tag">${r.tag}</span>
                        </a>
                    `,
                        )
                        .join("")}
                </div>
            `;
    document.body.appendChild(glassMenu);

    const arrowBtn = document.getElementById("rtn-arrow");

    const updateMenuPosition = () => {
        const rect = arrowBtn.getBoundingClientRect();
        const shiftLeft = 110;
        const MAX_WIDTH = 340; // Chiều rộng tối đa cố định (px)

        const menuLeft = Math.max(12, rect.left - shiftLeft);
        const menuWidth = Math.min(
            MAX_WIDTH,
            window.innerWidth - menuLeft - 12,
        );

        glassMenu.style.left = `${menuLeft}px`;
        glassMenu.style.top = `${rect.bottom + 8}px`;
        glassMenu.style.width = `${menuWidth}px`;
        glassMenu.style.transformOrigin = `${rect.left + rect.width / 2 - menuLeft}px -22px`;
    };

    arrowBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !glassMenu.classList.contains("open");
        if (willOpen) updateMenuPosition();
        glassMenu.classList.toggle("open", willOpen);
        arrowBtn.classList.toggle("open", willOpen);
    });

    window.addEventListener("resize", () => {
        if (glassMenu.classList.contains("open")) updateMenuPosition();
    });

    document.addEventListener("click", (e) => {
        if (!glassMenu.contains(e.target) && !arrowBtn.contains(e.target)) {
            glassMenu.classList.remove("open");
            arrowBtn.classList.remove("open");
        }
    });
}
