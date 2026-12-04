"use strict";

let games = [];
let charts = [];
let currentFilter = { verdict: "", genre: "", search: "", sort: "date-desc" };

function safeStorageGet(key, fallback = null) {
    try { return localStorage.getItem(key) ?? fallback; }
    catch (error) { console.warn("Не удалось прочитать настройки браузера:", error); return fallback; }
}

function safeStorageSet(key, value) {
    try { localStorage.setItem(key, value); }
    catch (error) { console.warn("Не удалось сохранить настройки браузера:", error); }
}

try {
    const stored = safeStorageGet("gameFilter");
    if (stored) currentFilter = { ...currentFilter, ...JSON.parse(stored) };
} catch (error) {
    console.warn("Сохранённые фильтры повреждены — будут использованы настройки по умолчанию.", error);
}

function saveFilter() {
    safeStorageSet("gameFilter", JSON.stringify(currentFilter));
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
}

function safeHttpUrl(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    try {
        const url = new URL(raw, window.location.href);
        return (url.protocol === "https:" || url.protocol === "http:") ? url.href : "";
    } catch { return ""; }
}

function textValue(row, header) {
    return String(row[header] ?? "").trim();
}

function numberOrNull(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const n = Number(String(value).replace("%", "").replace(",", ".").trim());
    return Number.isFinite(n) ? n : null;
}

function percentFromAchievements(value) {
    const match = String(value ?? "").match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/);
    if (!match) return null;
    const earned = Number(match[1]);
    const total = Number(match[2]);
    return total > 0 ? Math.round((earned / total) * 100) : null;
}

function normalizeDate(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(raw)) return raw;
    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}.${iso[2]}.${iso[1]}`;
    return raw;
}

function mapSheetRow(row) {
    const name = textValue(row, "Название");
    if (!name) return null;
    const rating = numberOrNull(row["Оценка"]);
    const achievements = textValue(row, "Достижения");
    let percent = numberOrNull(row["Процент достижений"]);
    if (percent === null) percent = percentFromAchievements(achievements);
    const hours = numberOrNull(row["Часы"]);
    return {
        name,
        rating,
        verdict: textValue(row, "Вердикт"),
        genre: textValue(row, "Жанр"),
        date: normalizeDate(row["Дата прохождения"]),
        hours,
        achievements,
        percent,
        steamUrl: safeHttpUrl(row["Steam URL"]),
        cover: safeHttpUrl(row["Обложка URL"]),
        reviewKey: textValue(row, "Ключ обзора"),
        review: String(row["Обзор"] ?? "").trim()
    };
}

function parseCsvUrl(url) {
    return new Promise((resolve, reject) => {
        if (!window.Papa) return reject(new Error("Не загрузился инструмент чтения таблиц. Проверь подключение к интернету."));
        Papa.parse(url, {
            download: true,
            header: true,
            skipEmptyLines: "greedy",
            complete: result => {
                if (result.errors?.length && !result.data?.length) {
                    reject(new Error(result.errors[0].message || "Не удалось прочитать таблицу."));
                    return;
                }
                const parsed = (result.data || []).map(mapSheetRow).filter(Boolean);
                if (!parsed.length) {
                    reject(new Error("В таблице не нашлось строк с названиями игр."));
                    return;
                }
                resolve(parsed);
            },
            error: error => reject(error)
        });
    });
}

async function loadGames() {
    const remoteUrl = String(window.GOOGLE_SHEETS_CSV_URL || "").trim();
    if (remoteUrl) {
        try {
            const remoteGames = await parseCsvUrl(remoteUrl);
            return { data: remoteGames, source: "Google Таблицы" };
        } catch (error) {
            console.error("Не удалось загрузить Google Таблицы:", error);
            const fallbackGames = await parseCsvUrl("games.csv");
            return { data: fallbackGames, source: "локальная копия", warning: error.message };
        }
    }
    const localGames = await parseCsvUrl("games.csv");
    return { data: localGames, source: "файл games.csv" };
}

function fmtNum(value) {
    const n = numberOrNull(value);
    if (n === null) return "";
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function getRatingClass(rating) {
    if (rating === null || rating === undefined || Number.isNaN(rating)) return "empty";
    if (rating <= 4) return "red";
    if (rating <= 6) return "yellow";
    if (rating <= 9) return "green";
    return "purple";
}

function getInitials(name) {
    const words = String(name || "??").split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return words.map(word => word[0]).join("").toUpperCase().slice(0, 2);
}

function getAccentColor() {
    return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#7c5cff";
}

function fmtVerdict(verdict) {
    if (!verdict) return "";
    const key = verdict.toLowerCase().trim();
    let cssClass = "можно";
    if (key.includes("пик")) cssClass = "пик";
    else if (key.includes("не рекомендую") || key.includes("дроп")) cssClass = "не-рекомендую";
    else if (key.includes("рекомендую")) cssClass = "рекомендую";
    return `<span class="verdict ${cssClass}">${escapeHtml(verdict)}</span>`;
}

const GENRE_ICONS = {
    "ХОРРОР": "👻", "SOULSLIKE": "💀", "RPG": "🛡️", "JRPG": "🏯", "ROUGELIKE": "🎲",
    "ЭКШЕН-ПРИКЛЮЧЕНИЕ": "🗡️", "ЭКШЕН": "⚔️", "КИНО": "🎬", "ПЛАТФОРМЕР": "🏃",
    "СТРАТЕГИЯ": "♟️", "НОВЕЛЛА": "📖", "СЛЭШЕР": "🗡️", "МЕТРОИДВАНИЯ": "🦇",
    "СИМУЛЯТОР ХОДЬБЫ": "🚶", "ПРИКЛЮЧЕНИЕ": "🧭", "СТЕЛС-ЭКШЕН": "🥷", "МУСОР": "🗑️"
};

function renderGames(list) {
    const grid = document.getElementById("gamesGrid");
    grid.replaceChildren();
    const counter = document.createElement("div");
    counter.className = "results-counter";
    counter.textContent = `Найдено: ${list.length} игр`;
    grid.appendChild(counter);

    if (!list.length) {
        const empty = document.createElement("p");
        empty.style.cssText = "grid-column:1/-1;text-align:center;color:var(--muted)";
        empty.textContent = "Ничего не найдено 😕";
        grid.appendChild(empty);
        return;
    }

    list.forEach(game => {
        const card = document.createElement("div");
        card.className = "card";
        const hours = game.hours !== null ? `${fmtNum(game.hours)} ч` : "";
        const displayGenre = game.genre || "—";
        const genreIcon = GENRE_ICONS[displayGenre] || "🎮";
        const rating = game.rating !== null ? `${fmtNum(game.rating)}/10` : "–";
        const percentage = game.percent !== null ? `(${fmtNum(game.percent)}%)` : "";
        const steamUrl = safeHttpUrl(game.steamUrl);
        const coverUrl = safeHttpUrl(game.cover);

        card.innerHTML = `
            <div class="cover-wrapper">
                ${coverUrl
                    ? `<img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(game.name)}" class="game-cover" loading="lazy"><div class="cover-placeholder" style="display:none;">${escapeHtml(getInitials(game.name))}</div>`
                    : `<div class="cover-placeholder">${escapeHtml(getInitials(game.name))}</div>`}
            </div>
            <div class="card-header"><div class="game-title">${escapeHtml(game.name)}</div><div class="rating ${getRatingClass(game.rating)}">${escapeHtml(rating)}</div></div>
            ${steamUrl ? `<a href="${escapeHtml(steamUrl)}" target="_blank" rel="noopener noreferrer" class="steam-link">🎮 Steam</a>` : ""}
            <div style="padding:0 12px">${fmtVerdict(game.verdict)}</div>
            <div class="meta">
                <div>${genreIcon} ${escapeHtml(displayGenre)}</div><div>📅 ${escapeHtml(game.date || "—")}</div>
                <div>⏱ ${escapeHtml(hours)}</div><div>${game.achievements ? `🏆 ${escapeHtml(game.achievements)}` : ""} ${escapeHtml(percentage)}</div>
            </div>
            ${game.review ? `<div class="review-preview"><button class="review-btn" type="button">📄 Читать обзор →</button></div>` : ""}
        `;

        const img = card.querySelector(".game-cover");
        if (img) img.addEventListener("error", () => {
            img.style.display = "none";
            const placeholder = img.nextElementSibling;
            if (placeholder) placeholder.style.display = "flex";
        }, { once: true });

        const reviewButton = card.querySelector(".review-btn");
        if (reviewButton) reviewButton.addEventListener("click", () => openReview(game.name, game.review));
        grid.appendChild(card);
    });
}

function inlineMarkdown(text) {
    return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function markdownToSafeHtml(markdown) {
    const lines = String(markdown || "").replace(/\r/g, "").split("\n");
    const output = [];
    let paragraph = [];
    let listItems = [];
    const closeParagraph = () => {
        if (paragraph.length) output.push(`<p>${paragraph.map(inlineMarkdown).join("<br>")}</p>`);
        paragraph = [];
    };
    const closeList = () => {
        if (listItems.length) output.push(`<ul>${listItems.map(item => `<li>${inlineMarkdown(item)}</li>`).join("")}</ul>`);
        listItems = [];
    };
    for (const rawLine of lines) {
        const line = rawLine.trim();
        const heading = line.match(/^(#{1,3})\s+(.+)$/);
        const bullet = line.match(/^[-*]\s+(.+)$/);
        if (!line) { closeParagraph(); closeList(); continue; }
        if (heading) {
            closeParagraph(); closeList();
            const level = Math.min(3, heading[1].length);
            output.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
        } else if (bullet) {
            closeParagraph();
            listItems.push(bullet[1]);
        } else {
            closeList();
            paragraph.push(line);
        }
    }
    closeParagraph(); closeList();
    return output.join("\n");
}

function openReview(gameName, reviewText) {
    const modal = document.getElementById("reviewModal");
    document.getElementById("reviewTitle").textContent = gameName;
    document.getElementById("reviewContent").innerHTML = markdownToSafeHtml(reviewText);
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    document.getElementById("closeReview").focus();
}

function closeReview() {
    const modal = document.getElementById("reviewModal");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
}

function updateStats(list) {
    const total = list.length;
    const rated = list.filter(game => game.rating !== null);
    const average = rated.length ? (rated.reduce((sum, game) => sum + game.rating, 0) / rated.length).toFixed(1) : "–";
    const totalHours = list.reduce((sum, game) => sum + (game.hours || 0), 0).toFixed(1);
    document.getElementById("stats").textContent = `Игр: ${total} | Ср. оценка: ${average} | Всего часов: ${totalHours}`;
}

function populateGenres(list) {
    const select = document.getElementById("filterGenre");
    const selected = currentFilter.genre;
    select.replaceChildren(new Option("Все жанры", ""));
    const genres = [...new Set(list.map(game => game.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ru"));
    genres.forEach(genre => select.add(new Option(genre, genre)));
    select.value = genres.includes(selected) ? selected : "";
    if (!select.value) currentFilter.genre = "";
}

function dateToNumber(value) {
    const match = String(value || "").match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (!match) return null;
    return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])).getTime();
}

function compareNullable(a, b, direction = 1) {
    if (a === null || a === undefined || a === "") return b === null || b === undefined || b === "" ? 0 : 1;
    if (b === null || b === undefined || b === "") return -1;
    return (a < b ? -1 : a > b ? 1 : 0) * direction;
}

function filterAndRender() {
    const filtered = games.filter(game => {
        const verdictMatches = !currentFilter.verdict || game.verdict.toLowerCase() === currentFilter.verdict.toLowerCase();
        const genreMatches = !currentFilter.genre || game.genre === currentFilter.genre;
        const searchMatches = !currentFilter.search || game.name.toLowerCase().includes(currentFilter.search);
        return verdictMatches && genreMatches && searchMatches;
    });

    if (currentFilter.sort === "has-review") {
        filtered.sort((a, b) => Number(Boolean(b.review)) - Number(Boolean(a.review)));
    } else {
        const [field, order] = currentFilter.sort.split("-");
        const direction = order === "asc" ? 1 : -1;
        filtered.sort((a, b) => {
            if (field === "rating") return compareNullable(a.rating, b.rating, direction);
            if (field === "hours") return compareNullable(a.hours, b.hours, direction);
            if (field === "date") return compareNullable(dateToNumber(a.date), dateToNumber(b.date), direction);
            return 0;
        });
    }
    renderGames(filtered);
    updateStats(filtered);
}

function updateThemeIcon(theme) {
    const toggle = document.getElementById("themeToggle");
    if (toggle) toggle.textContent = theme === "dark" ? "🌞 Тема" : "🌙 Тема";
}

function initTheme() {
    const savedTheme = safeStorageGet("theme", "dark");
    const theme = savedTheme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    updateThemeIcon(theme);
    document.getElementById("themeToggle").addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", next);
        safeStorageSet("theme", next);
        updateThemeIcon(next);
        const statsContainer = document.getElementById("statsContainer");
        if (statsContainer && statsContainer.style.display !== "none") renderStatistics();
    });
}

function getGridColor() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)";
}

function switchTab(tab) {
    const gamesGrid = document.getElementById("gamesGrid");
    const statsContainer = document.getElementById("statsContainer");
    const buttons = document.querySelectorAll(".tab-btn");
    if (tab === "games") {
        gamesGrid.style.display = "grid";
        statsContainer.style.display = "none";
        buttons[0].classList.add("active");
        buttons[1].classList.remove("active");
    } else {
        gamesGrid.style.display = "none";
        statsContainer.style.display = "block";
        buttons[0].classList.remove("active");
        buttons[1].classList.add("active");
        renderStatistics();
    }
}
window.switchTab = switchTab;

function renderStatistics() {
    if (!window.Chart) return;
    const totalHours = games.reduce((sum, game) => sum + (game.hours || 0), 0);
    const ratedGames = games.filter(game => game.rating !== null);
    const averageRating = ratedGames.length ? (ratedGames.reduce((sum, game) => sum + game.rating, 0) / ratedGames.length).toFixed(1) : "—";
    const achievementValues = games.map(game => game.percent).filter(value => value !== null && value !== undefined);
    const averageAchievements = achievementValues.length ? (achievementValues.reduce((sum, value) => sum + value, 0) / achievementValues.length).toFixed(1) : "—";

    document.getElementById("totalGames").textContent = games.length;
    document.getElementById("totalHours").textContent = `${totalHours.toFixed(1)} ч`;
    document.getElementById("avgRating").textContent = `${averageRating}/10`;
    document.getElementById("avgAchievements").textContent = `${averageAchievements}${averageAchievements === "—" ? "" : "%"}`;

    ["genreChart", "ratingChart", "yearChart", "hoursChart"].forEach(id => {
        const oldChart = Chart.getChart(id);
        if (oldChart) oldChart.destroy();
    });

    const isDark = document.documentElement.getAttribute("data-theme") !== "light";
    const textColor = isDark ? "#d0d0d0" : "#333333";
    const gridColor = getGridColor();
    const genreCount = {};
    const genreHours = {};
    const yearCount = {};
    games.forEach(game => {
        const genre = game.genre || "Без жанра";
        genreCount[genre] = (genreCount[genre] || 0) + 1;
        genreHours[genre] = (genreHours[genre] || 0) + (game.hours || 0);
        const dateMatch = String(game.date || "").match(/\.(\d{4})$/);
        if (dateMatch) yearCount[dateMatch[1]] = (yearCount[dateMatch[1]] || 0) + 1;
    });

    new Chart(document.getElementById("genreChart"), {
        type: "doughnut",
        data: { labels: Object.keys(genreCount), datasets: [{ data: Object.values(genreCount), backgroundColor: ["#667eea", "#764ba2", "#f093fb", "#4facfe", "#43e97b", "#fa709a", "#fee140", "#30cfd0", "#a8edea", "#fed6e3"] }] },
        options: { responsive: true, plugins: { legend: { position: "bottom", labels: { color: textColor } } } }
    });

    const ratingRanges = { "0–2": 0, "3–4": 0, "5–6": 0, "7–8": 0, "9–10": 0 };
    ratedGames.forEach(game => {
        if (game.rating <= 2) ratingRanges["0–2"]++;
        else if (game.rating <= 4) ratingRanges["3–4"]++;
        else if (game.rating <= 6) ratingRanges["5–6"]++;
        else if (game.rating <= 8) ratingRanges["7–8"]++;
        else ratingRanges["9–10"]++;
    });
    new Chart(document.getElementById("ratingChart"), {
        type: "bar",
        data: { labels: Object.keys(ratingRanges), datasets: [{ label: "Количество игр", data: Object.values(ratingRanges), backgroundColor: isDark ? "rgba(124, 92, 255, 0.8)" : "rgba(102, 126, 234, 0.8)" }] },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor } }, x: { grid: { display: false }, ticks: { color: textColor } } } }
    });

    const years = Object.keys(yearCount).sort();
    new Chart(document.getElementById("yearChart"), {
        type: "line",
        data: { labels: years, datasets: [{ label: "Игр пройдено", data: years.map(year => yearCount[year]), borderColor: getAccentColor(), backgroundColor: isDark ? "rgba(124, 92, 255, 0.2)" : "rgba(102, 126, 234, 0.2)", fill: true, tension: 0.4 }] },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor } }, x: { grid: { display: false }, ticks: { color: textColor } } } }
    });

    new Chart(document.getElementById("hoursChart"), {
        type: "bar",
        data: { labels: Object.keys(genreHours), datasets: [{ label: "Часов", data: Object.values(genreHours), backgroundColor: "#764ba2" }] },
        options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { color: textColor } }, x: { ticks: { color: textColor } } } }
    });
}

function bindEvents() {
    document.getElementById("closeReview").addEventListener("click", closeReview);
    document.addEventListener("keydown", event => { if (event.key === "Escape") closeReview(); });
    document.getElementById("reviewModal").addEventListener("click", event => {
        if (event.target === document.getElementById("reviewModal")) closeReview();
    });
    document.getElementById("filterVerdict").addEventListener("change", event => {
        currentFilter.verdict = event.target.value; saveFilter(); filterAndRender();
    });
    document.getElementById("filterGenre").addEventListener("change", event => {
        currentFilter.genre = event.target.value; saveFilter(); filterAndRender();
    });
    document.getElementById("search").addEventListener("input", event => {
        currentFilter.search = event.target.value.toLowerCase().trim(); saveFilter(); filterAndRender();
    });
    document.getElementById("sortBy").addEventListener("change", event => {
        currentFilter.sort = event.target.value; saveFilter(); filterAndRender();
    });
}

async function init() {
    initTheme();
    bindEvents();
    document.getElementById("filterVerdict").value = currentFilter.verdict;
    document.getElementById("search").value = currentFilter.search;
    document.getElementById("sortBy").value = currentFilter.sort;
    const message = document.getElementById("loadMessage");
    try {
        const loaded = await loadGames();
        games = loaded.data;
        populateGenres(games);
        filterAndRender();
        if (loaded.warning) {
            message?.remove();
            console.warn(`Используется резервная копия: ${loaded.warning}`);
        }
        console.log(`Загружено игр: ${games.length}. Источник: ${loaded.source}`);
    } catch (error) {
        console.error(error);
        if (message) {
            message.classList.add("error-message");
            message.textContent = `Не удалось загрузить игры: ${error.message}. Проверь, что сайт открыт через GitHub Pages, а файл games.csv находится рядом с index.html.`;
        }
        document.getElementById("stats").textContent = "Библиотеку не удалось загрузить";
    }
}

document.addEventListener("DOMContentLoaded", init);
