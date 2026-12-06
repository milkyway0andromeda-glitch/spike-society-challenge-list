const levelList = document.getElementById("level-list");
const playerList = document.getElementById("player-list");

let levels = [];
let players = [];
let packs = [];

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
  const groups = [
    {key:"main", title:"MAIN LIST", range:"#1–25", items:sortedLevels.filter(l => !SSCLPoints.isLegacy(l) && Number(l.rank) <= 25)},
    {key:"extended", title:"EXTENDED LIST", range:"#26–75", items:sortedLevels.filter(l => !SSCLPoints.isLegacy(l) && Number(l.rank) > 25)},
    {key:"legacy", title:"LEGACY LIST", range:"#76+", items:sortedLevels.filter(l => SSCLPoints.isLegacy(l))}
  ];
  groups.forEach(group => {
    if (!group.items.length) return;
    const heading = document.createElement("div");
    heading.className = `list-section-divider ${group.key}-list-divider`;
    heading.innerHTML = `<span>${group.title}</span><small>${group.range}</small>`;
    levelList.appendChild(heading);
    group.items.forEach(level => {
      const legacy = group.key === "legacy";
      const card = document.createElement(legacy ? "div" : "a");
      card.className = `level-card ${legacy ? "legacy-level-card" : `rank-${level.rank}`}`;
      if (!legacy) card.href = `level.html?id=${encodeURIComponent(level.id)}`;
      card.innerHTML = `
        <div class="level-rank">#${Number(level.rank)}</div>
        <div class="level-image-wrap"><img class="level-image" src="${escapeAttribute(level.image)}" alt="${escapeAttribute(level.name)} thumbnail" loading="lazy"></div>
        <div class="level-info"><div class="level-name">${escapeHTML(level.name)}</div><div class="level-creator">Created by ${escapeHTML(level.creator)}</div></div>
        ${legacy ? "" : `<div class="level-side"><div class="level-points">${SSCLPoints.formatPointsHTML(level.points)}<span class="points-label">POINT${level.points === 1 ? "" : "S"}</span></div></div>`}`;
      levelList.appendChild(card);
    });
  });
  renderCategoryButtons(groups);
}

function renderCategoryButtons(groups) {
  const overlay = document.getElementById("category-overlay");
  const grid = document.getElementById("category-grid");
  const title = document.getElementById("category-modal-title");
  const search = document.getElementById("category-search");
  if (!overlay || !grid || !title || !search) return;
  const openCategory = key => {
    const group = groups.find(g => g.key === key);
    if (!group) return;
    title.textContent = group.title;
    search.value = "";
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const shown = group.items.filter(l => `${l.name} ${l.creator}`.toLowerCase().includes(q));
      grid.innerHTML = shown.map(level => `<a class="category-level" href="level.html?id=${encodeURIComponent(level.id)}"><span class="category-level-rank">#${Number(level.rank)}</span><span>${escapeHTML(level.name)}</span></a>`).join("") || '<div class="category-empty">No matching levels.</div>';
    };
    draw(); search.oninput = draw;
    overlay.classList.add("open"); overlay.setAttribute("aria-hidden","false");
    document.body.classList.add("modal-open"); search.focus();
    document.querySelectorAll(".category-button").forEach(b => b.classList.toggle("selected", b.dataset.category === key));
  };
  document.querySelectorAll(".category-button").forEach(button => button.onclick = () => {
    if (overlay.classList.contains("open") && button.classList.contains("selected")) closeCategory();
    else openCategory(button.dataset.category);
  });
  function closeCategory() {
    overlay.classList.remove("open"); overlay.setAttribute("aria-hidden","true");
    document.body.classList.remove("modal-open");
    document.querySelectorAll(".category-button").forEach(b => b.classList.remove("selected"));
  }
  document.getElementById("close-category-modal").onclick = closeCategory;
  overlay.onclick = e => { if (e.target === overlay) closeCategory(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeCategory(); });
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

document.querySelectorAll(".nav-button[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-button[data-page]").forEach(btn => btn.classList.remove("active"));
    document.querySelectorAll(".page").forEach(page => page.classList.remove("active-page"));
    button.classList.add("active");
    document.getElementById(`${button.dataset.page}-page`).classList.add("active-page");
  });
});
const leaderboardLink = document.getElementById("sidebar-leaderboard-link");
if (leaderboardLink) leaderboardLink.addEventListener("click", event => {
  event.preventDefault();
  document.querySelector('.nav-button[data-page="leaderboard"]').click();
});
const themeToggle = document.getElementById("theme-toggle");
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  if (themeToggle) {
    themeToggle.textContent = theme === "dark" ? "☼" : "☾";
    themeToggle.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    themeToggle.title = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  }
}
applyTheme(localStorage.getItem("sscl-theme") || "dark");
if (themeToggle) themeToggle.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("sscl-theme", next); applyTheme(next);
});

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function escapeAttribute(value) { return escapeHTML(value); }

if (location.hash === "#leaderboard") {
  document.querySelector('.nav-button[data-page="leaderboard"]').click();
}
if (location.hash === "#packs") {
  document.querySelector('.nav-button[data-page="packs"]').click();
}
loadData();
