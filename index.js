// =========================================
// 1. CHUYỂN ĐỔI GIAO DIỆN SÁNG / TỐI
// =========================================
const btn = document.getElementById("theme-toggle");
if (localStorage.getItem("theme") === "dark") {
    document.body.classList.add("dark");
    btn.textContent = "☀️ Sáng";
}
btn.onclick = () => {
    const isDark = document.body.classList.toggle("dark");
    btn.textContent = isDark ? "☀️ Sáng" : "🌙 Tối";
    localStorage.setItem("theme", isDark ? "dark" : "light");
};

// =========================================
// 2. TRÌNH PHÁT NHẠC NỀN
// =========================================
const audioUrl = document.getElementById("audio-url");
const playPauseBtn = document.getElementById("play-pause-btn");
const resetBtn = document.getElementById("reset-btn");
const volumeSlider = document.getElementById("volume-slider");
const musicBar = document.querySelector(".music-bar");
const volumeWrapper = document.querySelector(".volume-wrapper");
const volumeBtn = document.getElementById("volume-btn");
const bgMedia = document.getElementById("bg-media");
const scPlayer = document.getElementById("sc-player");

// Tạo các nút điều khiển mới: ⏮️ ⏭️ (phải nút Play) và 🔀 (trái nút Loa)
const prevBtn = document.createElement("button");
prevBtn.id = "prev-btn";
prevBtn.type = "button";
prevBtn.title = "Bài trước trong lịch sử";
prevBtn.textContent = "⏮️";

const nextBtn = document.createElement("button");
nextBtn.id = "next-btn";
nextBtn.type = "button";
nextBtn.title = "Bài tiếp theo trong lịch sử";
nextBtn.textContent = "⏭️";

let loopBtn = document.getElementById("loop-btn");
if (!loopBtn) {
    loopBtn = document.createElement("button");
    loopBtn.id = "loop-btn";
    loopBtn.type = "button";
    loopBtn.textContent = "🔁";
}

const shuffleBtn = document.createElement("button");
shuffleBtn.id = "shuffle-btn";
shuffleBtn.type = "button";
shuffleBtn.textContent = "🔀";

// CSS giao diện
const barStyle = document.createElement("style");
barStyle.textContent = `
    .music-bar {
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 6px !important;
        padding: 8px 12px !important;
        width: 440px;
        max-width: calc(100vw - 24px);
        box-sizing: border-box;
    }
    /* Thanh trượt nhỏ gọn căn giữa phía trên */
    #seek-slider {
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
            #00d4ff var(--seek-pct, 0%),
            rgba(128, 128, 128, 0.35) var(--seek-pct, 0%)
        );
        outline: none;
    }
    #seek-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #00d4ff;
        cursor: pointer;
        transition: transform 0.15s;
    }
    #seek-slider:hover::-webkit-slider-thumb {
        transform: scale(1.3);
    }
    #seek-slider::-moz-range-thumb {
        width: 7px;
        height: 7px;
        border: none;
        border-radius: 50%;
        background: #00d4ff;
        cursor: pointer;
    }
    .music-top-row {
        display: flex;
        align-items: center;
        gap: 4px;
        width: 100%;
    }
    .search-box-wrap {
        position: relative;
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
    }
    .search-box-wrap #audio-url {
        width: 100%;
        padding: 6px 24px 6px 10px !important;
    }
    #clear-btn {
        position: absolute;
        right: 6px;
        top: 50%;
        transform: translateY(-50%);
        background: transparent;
        border: none;
        color: inherit;
        font-size: 13px;
        font-weight: bold;
        cursor: pointer;
        opacity: 0.65;
        padding: 2px 4px;
        display: none;
        line-height: 1;
    }
    #clear-btn:hover {
        opacity: 1;
        transform: translateY(-50%) scale(1.15);
    }
    body.dark #clear-btn {
        color: #f8fafc;
    }
    #play-pause-btn, #prev-btn, #next-btn, #reset-btn, #loop-btn, #shuffle-btn, #volume-btn {
        background: transparent;
        border: none;
        font-size: 16px;
        cursor: pointer;
        padding: 3px 4px;
        transition: transform 0.15s, opacity 0.2s;
        flex-shrink: 0;
    }
    #play-pause-btn:hover, #prev-btn:hover, #next-btn:hover,
    #reset-btn:hover, #loop-btn:hover, #shuffle-btn:hover, #volume-btn:hover {
        transform: scale(1.15);
    }
    .music-bar.expanded #prev-btn,
    .music-bar.expanded #next-btn,
    .music-bar.expanded #reset-btn,
    .music-bar.expanded #loop-btn,
    .music-bar.expanded #shuffle-btn,
    .music-bar.expanded .volume-wrapper {
        display: none !important;
    }
    .volume-popup {
        z-index: 20;
    }
    /* Danh sách lịch sử thả xuống từ từ */
    .history-dropdown {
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
    .history-dropdown.open {
        grid-template-rows: 1fr;
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
        margin-top: 2px;
    }
    .history-inner {
        overflow: hidden;
    }
    .history-list {
        max-height: 210px;
        overflow-y: auto;
        scrollbar-width: none;
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding-top: 6px;
        border-top: 1px solid rgba(255, 255, 255, 0.35);
    }
    .history-list::-webkit-scrollbar {
        display: none;
    }
    body.dark .history-list {
        border-top-color: rgba(255, 255, 255, 0.15);
    }
    .history-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 6px 10px;
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.35);
        color: #0f172a;
        font-size: 12.5px;
        cursor: pointer;
        transition: background 0.15s;
    }
    .history-item:hover {
        background: rgba(255, 255, 255, 0.65);
    }
    body.dark .history-item {
        background: rgba(30, 41, 59, 0.75);
        color: #f8fafc;
    }
    body.dark .history-item:hover {
        background: rgba(56, 189, 248, 0.25);
    }
    .history-title {
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        text-align: left;
    }
    .history-actions {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
    }
    .history-del, .history-copy {
        background: transparent;
        border: none;
        font-size: 14px;
        cursor: pointer;
        padding: 2px 4px;
        border-radius: 6px;
        transition: transform 0.15s;
    }
    .history-del:hover, .history-copy:hover {
        transform: scale(1.2);
    }
`;
document.head.appendChild(barStyle);

// Sắp xếp lại DOM theo đúng thứ tự nút
const seekSlider = document.createElement("input");
seekSlider.id = "seek-slider";
seekSlider.type = "range";
seekSlider.min = "0";
seekSlider.max = "100";
seekSlider.step = "0.1";
seekSlider.value = "0";
seekSlider.title = "Tua thời gian";

const topRow = document.createElement("div");
topRow.className = "music-top-row";

const searchWrap = document.createElement("div");
searchWrap.className = "search-box-wrap";
searchWrap.appendChild(audioUrl);

const clearBtn = document.createElement("button");
clearBtn.id = "clear-btn";
clearBtn.type = "button";
clearBtn.title = "Xóa link & dừng nhạc";
clearBtn.textContent = "✕";
searchWrap.appendChild(clearBtn);

topRow.appendChild(searchWrap);
topRow.appendChild(playPauseBtn);
topRow.appendChild(prevBtn);
topRow.appendChild(nextBtn);
topRow.appendChild(resetBtn);
topRow.appendChild(loopBtn);
topRow.appendChild(shuffleBtn);
topRow.appendChild(volumeWrapper);

const historyDropdown = document.createElement("div");
historyDropdown.className = "history-dropdown";
historyDropdown.innerHTML = `<div class="history-inner"><div class="history-list"></div></div>`;
const historyList = historyDropdown.querySelector(".history-list");

musicBar.insertBefore(seekSlider, musicBar.firstChild);
seekSlider.insertAdjacentElement("afterend", topRow);
topRow.insertAdjacentElement("afterend", historyDropdown);

let activeType = null;
let ytPlayer = null;
let ytReady = false;
let pendingYt = null;
let isYtPlaylist = false;
let scWidget = null;
let isShuffle = localStorage.getItem("music_shuffle") === "true";
let isLoop = isShuffle ? false : localStorage.getItem("music_loop") !== "false";
let currentUrl = "";
let currentTitle = "";
let isSeeking = false;
let isReadyToSave = false;

function getHistory() {
    try {
        return JSON.parse(localStorage.getItem("music_history") || "[]");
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
        row.className = "history-item";
        row.title = item.title;

        const titleSpan = document.createElement("span");
        titleSpan.className = "history-title";
        titleSpan.textContent = item.title;

        const actions = document.createElement("div");
        actions.className = "history-actions";

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "history-del";
        delBtn.title = "Xóa bài này khỏi lịch sử";
        delBtn.textContent = "🗑️";
        delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const updated = getHistory().filter((x) => x.url !== item.url);
            localStorage.setItem("music_history", JSON.stringify(updated));
            renderHistory();
            if (updated.length === 0) {
                historyDropdown.classList.remove("open");
            }
        });

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "history-copy";
        copyBtn.title = "Copy link bài này";
        copyBtn.textContent = "📋";
        copyBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            copyText(item.url, copyBtn);
        });

        row.addEventListener("click", () => {
            historyDropdown.classList.remove("open");
            musicBar.classList.remove("expanded");
            localStorage.setItem("music_time", 0);
            localStorage.setItem("music_index", 0);
            localStorage.setItem("music_playing", "true");
            currentTitle = item.title;
            audioUrl.value = item.title;
            audioUrl.title = item.title;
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
    clearBtn.style.display = audioUrl.value.trim() ? "block" : "none";
}

function setSongTitle(title) {
    const raw = (title || "").trim();
    if (!raw) return;
    const formatted = isYtPlaylist && !raw.startsWith("📑") ? `📑 ${raw}` : raw;
    if (formatted === currentTitle) return;
    currentTitle = formatted;
    audioUrl.value = formatted;
    audioUrl.title = formatted;
    localStorage.setItem("music_title", formatted);
    toggleClearBtn();
    saveToHistory(currentUrl, formatted, false);
}

function extractTitleFromUrl(link) {
    try {
        const cleanPath = link.split(/[?#]/)[0];
        const rawName = decodeURIComponent(cleanPath.split("/").pop() || "");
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
    loopBtn.title = isLoop ? "Lặp lại 1 bài: Bật" : "Lặp lại 1 bài: Tắt";
    shuffleBtn.style.opacity = isShuffle ? "1" : "0.35";
    shuffleBtn.title = isShuffle
        ? "Ngẫu nhiên tất cả lịch sử: Bật"
        : "Ngẫu nhiên tất cả lịch sử: Tắt";
    bgMedia.loop = isLoop;
    if (ytReady && ytPlayer && ytPlayer.setLoop) {
        ytPlayer.setLoop(isLoop);
    }
}
updateModeButtonsUI();

function updateVolumeIcon(vol) {
    volumeBtn.textContent = vol === 0 ? "🔇" : vol < 0.5 ? "🔉" : "🔊";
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
    audioUrl.value = target.title;
    audioUrl.title = target.title;
    loadLink(target.url, 0, true, 0, false);
}

function playRandomFromHistory() {
    const items = getHistory();
    if (!items.length) {
        playPauseBtn.textContent = "▶️";
        return;
    }
    const candidates =
        items.length > 1
            ? items.filter((item) => item.url !== currentUrl)
            : items;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    localStorage.setItem("music_time", 0);
    localStorage.setItem("music_index", 0);
    localStorage.setItem("music_playing", "true");
    currentTitle = pick.title;
    audioUrl.value = pick.title;
    audioUrl.title = pick.title;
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
            playPauseBtn.textContent = "⏸️";
        } else if (activeType === "media") {
            bgMedia.currentTime = 0;
            bgMedia.play().catch(() => {});
        }
    } else if (!isYtPlaylist) {
        playPauseBtn.textContent = "▶️";
    }
}

function syncProgressAndSave() {
    if (!currentUrl || !isReadyToSave) return;
    localStorage.setItem("music_url", currentUrl);
    localStorage.setItem("music_vol", volumeSlider.value);

    if (activeType === "media") {
        const cur = bgMedia.currentTime || 0;
        const dur = bgMedia.duration || 0;
        updateSeekUI(cur, dur);
        localStorage.setItem("music_time", cur);
        localStorage.setItem("music_playing", !bgMedia.paused);
    } else if (activeType === "yt" && ytReady && ytPlayer.getCurrentTime) {
        const state = ytPlayer.getPlayerState();
        if (state !== 1 && state !== 2) return;
        const cur = ytPlayer.getCurrentTime() || 0;
        const dur = ytPlayer.getDuration ? ytPlayer.getDuration() : 0;
        updateSeekUI(cur, dur);
        localStorage.setItem("music_time", cur);
        localStorage.setItem("music_playing", state === 1);
        if (isYtPlaylist && ytPlayer.getPlaylistIndex) {
            localStorage.setItem("music_index", ytPlayer.getPlaylistIndex());
        }
        const ytTitle = ytPlayer.getVideoData && ytPlayer.getVideoData().title;
        if (ytTitle) setSongTitle(ytTitle);
    } else if (activeType === "sc" && scWidget) {
        scWidget.getPosition((ms) => {
            const cur = (ms || 0) / 1000;
            localStorage.setItem("music_time", cur);
            scWidget.getDuration((durMs) => {
                updateSeekUI(cur, (durMs || 0) / 1000);
            });
        });
        scWidget.isPaused((paused) => {
            localStorage.setItem("music_playing", !paused);
        });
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
    ytPlayer.setVolume(volumeSlider.value * 100);
    if (!cfg.autoplay) {
        ytPlayer.pauseVideo();
        isReadyToSave = true;
    }
}

window.onYouTubeIframeAPIReady = () => {
    ytPlayer = new YT.Player("yt-player", {
        height: "0",
        width: "0",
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
                        ytPlayer.getVideoData && ytPlayer.getVideoData().title;
                    if (ytTitle) setSongTitle(ytTitle);
                }
                if (e.data === 1) {
                    isReadyToSave = true;
                    playPauseBtn.textContent = "⏸️";
                }
                if (e.data === 2) {
                    isReadyToSave = true;
                    playPauseBtn.textContent = "▶️";
                }
                if (e.data === 0) {
                    handleTrackEnded();
                }
            },
            onError: () => {
                activeType = null;
                playPauseBtn.textContent = "▶️";
            },
        },
    });
};

const ytScript = document.createElement("script");
ytScript.src = "https://www.youtube.com/iframe_api";
document.head.appendChild(ytScript);

const scScript = document.createElement("script");
scScript.src = "https://w.soundcloud.com/player/api.js";
document.head.appendChild(scScript);

function stopAll() {
    isReadyToSave = false;
    bgMedia.pause();
    bgMedia.removeAttribute("src");
    bgMedia.load();
    if (ytReady && ytPlayer.stopVideo) ytPlayer.stopVideo();
    scPlayer.removeAttribute("src");
    scWidget = null;
    activeType = null;
    isYtPlaylist = false;
    playPauseBtn.textContent = "▶️";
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
        audioUrl.title = "";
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
            scWidget = SC.Widget(scPlayer);
            scWidget.bind(SC.Widget.Events.READY, () => {
                scWidget.setVolume(volumeSlider.value * 100);
                scWidget.getCurrentSound((sound) => {
                    if (sound && sound.title) setSongTitle(sound.title);
                });
                if (startTime > 0) scWidget.seekTo(startTime * 1000);
                if (autoplay) {
                    scWidget.play();
                    playPauseBtn.textContent = "⏸️";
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
    bgMedia.src = link;
    bgMedia.loop = isLoop;
    bgMedia.volume = parseFloat(volumeSlider.value);
    bgMedia.onloadedmetadata = () => {
        if (startTime > 0 && startTime < bgMedia.duration) {
            bgMedia.currentTime = startTime;
        }
        updateSeekUI(bgMedia.currentTime, bgMedia.duration);
        if (autoplay) {
            bgMedia
                .play()
                .then(() => {
                    isReadyToSave = true;
                    playPauseBtn.textContent = "⏸️";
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
    bgMedia.onerror = () => {
        activeType = null;
        playPauseBtn.textContent = "▶️";
    };
}

audioUrl.addEventListener("input", () => {
    const link = audioUrl.value.trim();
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
    audioUrl.value = "";
    loadLink("", 0, false, 0, false);
    audioUrl.focus();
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
        bgMedia.currentTime = target;
    } else if (activeType === "yt" && ytReady) {
        ytPlayer.seekTo(target, true);
    } else if (activeType === "sc" && scWidget) {
        scWidget.seekTo(target * 1000);
    }
    isSeeking = false;
});

playPauseBtn.onclick = () => {
    if (activeType === "yt" && ytReady) {
        ytPlayer.getPlayerState() === 1
            ? ytPlayer.pauseVideo()
            : ytPlayer.playVideo();
    } else if (activeType === "sc" && scWidget) {
        scWidget.isPaused((paused) => {
            if (paused) {
                scWidget.play();
                playPauseBtn.textContent = "⏸️";
            } else {
                scWidget.pause();
                playPauseBtn.textContent = "▶️";
            }
        });
    } else if (activeType === "media") {
        if (bgMedia.paused) {
            bgMedia
                .play()
                .then(() => {
                    isReadyToSave = true;
                    playPauseBtn.textContent = "⏸️";
                })
                .catch(() => {});
        } else {
            bgMedia.pause();
            playPauseBtn.textContent = "▶️";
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
        playPauseBtn.textContent = "⏸️";
    } else if (activeType === "media") {
        bgMedia.currentTime = 0;
        bgMedia
            .play()
            .then(() => (playPauseBtn.textContent = "⏸️"))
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

volumeSlider.oninput = () => {
    const vol = parseFloat(volumeSlider.value);
    bgMedia.volume = vol;
    if (ytReady && ytPlayer.setVolume) ytPlayer.setVolume(vol * 100);
    if (scWidget && scWidget.setVolume) scWidget.setVolume(vol * 100);
    updateVolumeIcon(vol);
    localStorage.setItem("music_vol", vol);
};

audioUrl.addEventListener("focus", () => {
    musicBar.classList.add("expanded");
    if (getHistory().length > 0) {
        renderHistory();
        historyDropdown.classList.add("open");
    }
    if (audioUrl.value) audioUrl.select();
});

audioUrl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        audioUrl.blur();
        musicBar.classList.remove("expanded");
        historyDropdown.classList.remove("open");
    }
});

volumeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    volumeWrapper.classList.toggle("show-volume");
});

document.addEventListener("click", (e) => {
    if (!musicBar.contains(e.target)) {
        musicBar.classList.remove("expanded");
        historyDropdown.classList.remove("open");
    }
    if (!volumeWrapper.contains(e.target)) {
        volumeWrapper.classList.remove("show-volume");
    }
});

bgMedia.onended = () => {
    handleTrackEnded();
};

// Khôi phục trạng thái khi tải trang
const savedVol = localStorage.getItem("music_vol");
if (savedVol !== null) {
    volumeSlider.value = savedVol;
    updateVolumeIcon(parseFloat(savedVol));
}

const savedUrl = localStorage.getItem("music_url");
const savedTitle = localStorage.getItem("music_title");
if (savedUrl) {
    currentUrl = savedUrl;
    currentTitle = savedTitle || "";
    audioUrl.value = savedTitle || savedUrl;
    audioUrl.title = audioUrl.value;
    toggleClearBtn();

    const shouldPlay = localStorage.getItem("music_playing") !== "false";
    loadLink(
        savedUrl,
        parseFloat(localStorage.getItem("music_time")) || 0,
        shouldPlay,
        parseInt(localStorage.getItem("music_index"), 10) || 0,
        false,
    );

    if (shouldPlay) {
        const unlockAudio = () => {
            if (
                activeType === "yt" &&
                ytReady &&
                ytPlayer.getPlayerState() !== 1
            ) {
                ytPlayer.playVideo();
            } else if (activeType === "media" && bgMedia.paused) {
                bgMedia
                    .play()
                    .then(() => {
                        isReadyToSave = true;
                        playPauseBtn.textContent = "⏸️";
                    })
                    .catch(() => {});
            } else if (activeType === "sc" && scWidget) {
                scWidget.play();
                playPauseBtn.textContent = "⏸️";
            }
        };
        document.addEventListener("pointerdown", unlockAudio, { once: true });
    }
}
