const levelList = document.getElementById("level-list");
const playerList = document.getElementById("player-list");

let levels = [];
let players = [];
let packs = [];
let activeCategory = "main";
let levelFilter = "";

async function loadData() {
  try {
    const [levelResponse, playerResponse, packResponse] = await Promise.all([
      fetch("data/levels.json"),
      fetch("data/players.json"),
      fetch("data/packs.json").catch(() => null)
    ]);

    if (!levelResponse.ok) throw new Error(`levels.json returned ${levelResponse.status}`);
    if (!playerResponse.ok) throw new Error(`players.json returned ${playerResponse.status}`);

    levels = SSCLPoints.applyPoints(await levelResponse.json());
    players = await playerResponse.json();
    packs = packResponse && packResponse.ok ? await packResponse.json() : [];

    renderLevels();
    renderLeaderboard();
    renderPacks();
  } catch (error) {
    console.error(error);
    const message = `<div class="error-message">Failed to load challenge data.</div>`;
    levelList.innerHTML = message;
    playerList.innerHTML = message;
  }
}

function renderLevels() {
  levelList.innerHTML = "";
  const sortedLevels = [...levels].sort((a, b) => Number(a.rank) - Number(b.rank));
  const visibleLevels = sortedLevels.filter(level => {
    const legacy = SSCLPoints.isLegacy(level);
    const rank = Number(level.rank);
    const inCategory = activeCategory === "legacy" ? legacy :
      activeCategory === "extended" ? (!legacy && rank > SSCLPoints.MAIN_LIST_END) :
      (!legacy && rank <= SSCLPoints.MAIN_LIST_END);
    const query = `${level.name || ""} ${level.creator || ""} ${level.verifier || ""} ${level.rank || ""}`.toLowerCase();
    return inCategory && (!levelFilter || query.includes(levelFilter));
  });
  if (!visibleLevels.length) {
    levelList.innerHTML = `<div class="empty-category">${levelFilter ? "No levels match your search." : "There are no levels in this section yet."}</div>`;
    return;
  }
  visibleLevels.forEach(level => {
    const legacy = SSCLPoints.isLegacy(level);
    const card = document.createElement(legacy ? "div" : "a");
    card.className = `level-card${legacy ? " legacy-level-card" : ` rank-${level.rank}`}`;
    if (!legacy) card.href = `level.html?id=${encodeURIComponent(level.id)}`;
    card.innerHTML = `
      <div class="level-rank">#${Number(level.rank)}</div>
      <div class="level-image-wrap"><img class="level-image" src="${escapeAttribute(level.image)}" alt="${escapeAttribute(level.name)} thumbnail" loading="lazy"></div>
      <div class="level-info"><div class="level-name">${escapeHTML(level.name)}</div><div class="level-creator">Created by ${escapeHTML(level.creator)}</div></div>
      ${legacy ? "" : `<div class="level-side"><div class="level-points">${SSCLPoints.formatPointsHTML(level.points)}<span class="points-label">POINTS</span></div></div>`}
    `;
    levelList.appendChild(card);
  });
}

function renderPacks() {
  const target = document.getElementById("pack-list");
  if (!target) return;
  target.innerHTML = "";
  if (!packs.length) { target.innerHTML = '<div class="no-victors">No packs have been added yet.</div>'; return; }
  packs.forEach((pack, i) => {
    const card = document.createElement("a");
    card.className = "pack-card";
    card.href = `pack.html?id=${encodeURIComponent(pack.id)}`;
    const color = safeColor(pack.color);
    const end = pack.gradient ? safeColor(pack.gradient) : color;
    card.style.setProperty("--pack-color", color);
    card.style.setProperty("--pack-end", end);
    card.innerHTML = `<span class="pack-position">#${i + 1}</span><div class="pack-card-info"><strong>${escapeHTML(pack.name)}</strong><small>${(pack.levelIds || []).length} LEVELS</small></div><span class="pack-arrow">→</span>`;
    target.appendChild(card);
  });
}
function safeColor(value) { return /^#[0-9a-fA-F]{6}$/.test(value || "") ? value : "#55aaff"; }

function calculatePlayerPoints(player) {
  let total = 0;

  levels.forEach(level => {
    const victors = Array.isArray(level.victors) ? level.victors : [];
    const completedNormally = victors.includes(player.name);
    const isVerifier = level.verifier === player.name;

    if (!SSCLPoints.isLegacy(level) && (completedNormally || isVerifier)) total += level.points;
  });

  return Number(total.toFixed(2));
}

function renderLeaderboard() {
  playerList.innerHTML = "";

  const rankedPlayers = players
    .map(player => ({ ...player, points: calculatePlayerPoints(player) }))
    .sort((a, b) => b.points !== a.points ? b.points - a.points : a.name.localeCompare(b.name));

  rankedPlayers.forEach((player, index) => {
    const row = document.createElement("a");
    row.className = "player-card";
    row.href = `player.html?name=${encodeURIComponent(player.name)}`;
    row.innerHTML = `
      <div class="player-rank">#${index + 1}</div>
      <div class="player-name">${escapeHTML(player.name)}</div>
      <div class="player-points">${SSCLPoints.formatPointsHTML(player.points)} Points <span aria-hidden="true">›</span></div>
    `;
    playerList.appendChild(row);
  });
}

function showPage(pageName) {
  document.querySelectorAll(".tabs .nav-button[data-page]").forEach(btn => btn.classList.toggle("active", btn.dataset.page === pageName));
  document.querySelectorAll(".page").forEach(page => page.classList.toggle("active-page", page.id === `${pageName}-page`));
  document.querySelector(".list-category-tabs")?.classList.toggle("is-hidden", pageName !== "list");
  document.querySelector(".list-filter-wrap")?.classList.toggle("is-hidden", pageName !== "list");
}
document.querySelectorAll(".tabs .nav-button[data-page]").forEach(button => button.addEventListener("click", () => showPage(button.dataset.page)));
document.querySelectorAll(".category-tab").forEach(button => button.addEventListener("click", () => {
  activeCategory = button.dataset.category;
  document.querySelectorAll(".category-tab").forEach(tab => tab.classList.toggle("active", tab === button));
  renderLevels();
}));
const filterInput = document.getElementById("level-filter");
filterInput?.addEventListener("input", () => { levelFilter = filterInput.value.trim().toLowerCase(); renderLevels(); });
document.getElementById("clear-level-filter")?.addEventListener("click", () => {
  if (filterInput) { filterInput.value = ""; levelFilter = ""; renderLevels(); filterInput.focus(); }
});

// Dark mode is the default. Persist the selected theme between visits.
const themeToggle = document.getElementById("theme-toggle");
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const light = theme === "light";
  if (themeToggle) {
    themeToggle.innerHTML = `<span class="theme-icon" aria-hidden="true">${light ? "☾" : "☼"}</span>`;
    themeToggle.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
    themeToggle.title = light ? "Switch to dark mode" : "Switch to light mode";
  }
  try { localStorage.setItem("sscl-theme", theme); } catch (_) {}
}
let savedTheme = "dark";
try { savedTheme = localStorage.getItem("sscl-theme") || "dark"; } catch (_) {}
setTheme(savedTheme === "light" ? "light" : "dark");
themeToggle?.addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function escapeAttribute(value) { return escapeHTML(value); }

if (location.hash === "#leaderboard") showPage("leaderboard");
if (location.hash === "#packs") {
  document.getElementById("list-page").classList.remove("active-page");
  document.getElementById("packs-page").classList.add("active-page");
}
loadData();
