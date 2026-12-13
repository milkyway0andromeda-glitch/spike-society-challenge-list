const levelList = document.getElementById("level-list");
const playerList = document.getElementById("player-list");

let levels = [];
let players = [];
let packs = [];
let activeCategory = null;
let categoryFilter = "";

async function loadData() {
  try {
    // Resolve data beside this script so GitHub Pages works from both a
    // project subpath and a custom-domain root.
    const dataBase = new URL("data/", document.baseURI);
    const [levelResponse, playerResponse, packResponse] = await Promise.all([
      fetch(new URL("levels.json", dataBase)),
      fetch(new URL("players.json", dataBase)),
      fetch(new URL("packs.json", dataBase)).catch(() => null)
    ]);

    if (!levelResponse.ok) throw new Error(`levels.json returned ${levelResponse.status}`);
    if (!playerResponse.ok) throw new Error(`players.json returned ${playerResponse.status}`);

    levels = SSCLPoints.applyPoints(await levelResponse.json());
    players = await playerResponse.json();
    packs = packResponse && packResponse.ok ? await packResponse.json() : [];

    renderLevels();
    renderLeaderboard();
    renderPacks();
    populateSubmissionLevels();
  } catch (error) {
    console.error(error);
    const message = `<div class="error-message">Failed to load challenge data. Please refresh the page or check that the site data files are available.</div>`;
    levelList.innerHTML = message;
    playerList.innerHTML = message;
  }
}

function categoryFor(level) {
  if (SSCLPoints.isLegacy(level)) return "legacy";
  return Number(level.rank) <= SSCLPoints.MAIN_LIST_END ? "main" : "extended";
}

// Compact cards are used ONLY inside the three category popups.
function createLevelCard(level) {
  const legacy = SSCLPoints.isLegacy(level);
  const card = document.createElement(legacy ? "div" : "a");
  card.className = `level-card${legacy ? " legacy-level-card" : ` rank-${level.rank}`}`;
  if (!legacy) card.href = `level.html?id=${encodeURIComponent(level.id)}`;
  card.innerHTML = `
    <div class="level-rank">#${Number(level.rank)}</div>
    <div class="level-info">
      <div class="level-name">${escapeHTML(level.name)}</div>
      <div class="level-creator">Published by ${escapeHTML(level.creator)}</div>
    </div>
  `;
  return card;
}

// The regular page keeps the original full-size cards, thumbnails and points.
function createMainLevelCard(level) {
  const legacy = SSCLPoints.isLegacy(level);
  const card = document.createElement(legacy ? "div" : "a");
  card.className = `level-card${legacy ? " legacy-level-card" : ` rank-${level.rank}`}`;
  if (!legacy) card.href = `level.html?id=${encodeURIComponent(level.id)}`;
  card.innerHTML = `
    <div class="level-rank">#${Number(level.rank)}</div>
    <div class="level-image-wrap"><img class="level-image" src="${escapeAttribute(level.image || '')}" alt="${escapeAttribute(level.name)} thumbnail" loading="lazy"></div>
    <div class="level-info">
      <div class="level-name">${escapeHTML(level.name)}</div>
      <div class="level-creator">Published by ${escapeHTML(level.creator)}</div>
      ${level.verifier ? `<div class="level-verifier">Verified by ${escapeHTML(level.verifier)}</div>` : ""}
    </div>
    ${legacy ? "" : `<div class="level-side"><div class="level-points">${SSCLPoints.formatPointsHTML(level.points)}<span class="points-label">POINTS</span></div></div>`}
  `;
  return card;
}

function renderLevels() {
  levelList.innerHTML = "";
  const sortedLevels = [...levels].sort((a, b) => Number(a.rank) - Number(b.rank));
  const sections = [
    {id:"main", title:"MAIN LIST", note:`TOP 25`},
    {id:"extended", title:"EXTENDED LIST", note:"TOP 75"},
    {id:"legacy", title:"LEGACY LIST", note:""}
  ];
  sections.forEach(section => {
    const sectionLevels = sortedLevels.filter(level => categoryFor(level) === section.id);
    if (!sectionLevels.length && section.id === "legacy") return;
    const heading = document.createElement("div");
    heading.className = `list-section-divider ${section.id}-list-divider`;
    heading.innerHTML = `<span>${section.title}</span><small>${section.note}</small>`;
    levelList.appendChild(heading);
    sectionLevels.forEach(level => levelList.appendChild(createMainLevelCard(level)));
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
    total += SSCLPoints.pointsForPlayerLevel(level, player.name);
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


function renderCategoryModal() {
  const target = document.getElementById("category-modal-list");
  if (!target || !activeCategory) return;
  target.innerHTML = "";
  const sorted = [...levels].sort((a,b) => Number(a.rank)-Number(b.rank));
  const visible = sorted.filter(level => {
    if (categoryFor(level) !== activeCategory) return false;
    const query = `${level.name || ""} ${level.creator || ""} ${level.verifier || ""} ${level.rank || ""}`.toLowerCase();
    return !categoryFilter || query.includes(categoryFilter);
  });
  if (!visible.length) {
    target.innerHTML = `<div class="empty-category">${categoryFilter ? "No levels match your search." : "There are no levels in this section yet."}</div>`;
    return;
  }
  visible.forEach(level => target.appendChild(createLevelCard(level)));
}

function openCategory(category) {
  activeCategory = category;
  categoryFilter = "";
  const input = document.getElementById("category-filter");
  if (input) input.value = "";
  const names = {main:"Main List",extended:"Extended List",legacy:"Legacy List"};
  document.getElementById("category-modal-title").textContent = names[category];
  document.getElementById("category-modal").classList.add("open");
  document.getElementById("category-modal").setAttribute("aria-hidden", "false");
  document.querySelectorAll(".category-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.category === category));
  renderCategoryModal();
  input?.focus();
}

function closeCategory() {
  activeCategory = null;
  const modal = document.getElementById("category-modal");
  modal?.classList.remove("open");
  modal?.setAttribute("aria-hidden", "true");
  document.querySelectorAll(".category-tab").forEach(tab => tab.classList.remove("active"));
}

function showPage(pageName) {
  const validPage = ["list", "leaderboard", "packs", "submit"].includes(pageName) ? pageName : "list";
  document.querySelectorAll(".tabs .nav-button[data-page]").forEach(btn => btn.classList.toggle("active", btn.dataset.page === validPage));
  document.querySelectorAll(".page").forEach(page => page.classList.toggle("active-page", page.id === `${validPage}-page`));
  document.querySelector(".list-category-tabs")?.classList.toggle("is-hidden", validPage !== "list");
  if (validPage !== "list") closeCategory();
}
document.querySelectorAll(".tabs .nav-button[data-page]").forEach(button => button.addEventListener("click", event => {
  event.preventDefault();
  const page = button.dataset.page;
  if (page === "list") { history.pushState(null, "", location.pathname + location.search); showPage("list"); }
  else { location.hash = page; showPage(page); }
}));
document.querySelectorAll(".category-tab").forEach(button => button.addEventListener("click", () => {
  if (activeCategory === button.dataset.category) closeCategory();
  else openCategory(button.dataset.category);
}));
document.querySelectorAll("[data-close-category]").forEach(button => button.addEventListener("click", closeCategory));
document.getElementById("category-filter")?.addEventListener("input", event => {
  categoryFilter = event.target.value.trim().toLowerCase();
  renderCategoryModal();
});
document.getElementById("clear-category-filter")?.addEventListener("click", () => {
  const input = document.getElementById("category-filter");
  if (input) { input.value = ""; categoryFilter = ""; renderCategoryModal(); input.focus(); }
});
document.addEventListener("keydown", event => { if (event.key === "Escape" && activeCategory) closeCategory(); });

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

function populateSubmissionLevels() {
  const select = document.getElementById("submission-level");
  if (!select) return;
  const eligible = [...levels].filter(level => !SSCLPoints.isLegacy(level)).sort((a,b) => Number(a.rank)-Number(b.rank));
  select.innerHTML = '<option value="">Choose a level…</option>' + eligible.map(level => {
    const min = Number(level.rank) <= SSCLPoints.MAIN_LIST_END ? Number(level.listPercent ?? 56) : 100;
    return `<option value="${escapeAttribute(level.id)}" data-min="${min}">#${Number(level.rank)} — ${escapeHTML(level.name)} (min. ${min}%)</option>`;
  }).join("");
  updateSubmissionMinimum();
}

function updateSubmissionMinimum() {
  const select = document.getElementById("submission-level");
  const info = document.getElementById("submission-minimum");
  const percent = document.getElementById("submission-percent");
  const option = select?.selectedOptions?.[0];
  const min = option?.dataset?.min;
  if (info) info.textContent = min ? `Minimum accepted progress for this level: ${min}%.` : "Select a level to see its minimum accepted progress.";
  if (percent) percent.min = min || "1";
}

document.getElementById("submission-level")?.addEventListener("change", updateSubmissionMinimum);
document.getElementById("record-submission-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.getElementById("submission-status");
  const button = event.currentTarget.querySelector("button[type=submit]");
  const payload = {
    levelId: document.getElementById("submission-level").value,
    player: document.getElementById("submission-player").value.trim(),
    percent: Number(document.getElementById("submission-percent").value),
    video: document.getElementById("submission-video").value.trim(),
    notes: document.getElementById("submission-notes").value.trim()
  };
  const min = Number(document.getElementById("submission-level").selectedOptions[0]?.dataset.min || 1);
  if (!payload.levelId || !payload.player || !payload.video || !Number.isFinite(payload.percent) || payload.percent < min || payload.percent > 100) {
    status.textContent = `Please complete the form. Progress must be between ${min}% and 100%.`; status.className = "submission-status error"; return;
  }
  button.disabled = true; status.textContent = "Submitting…"; status.className = "submission-status";
  try {
    const response = await fetch(`${AUTH_WORKER}/submit-record`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || `Submission failed (${response.status}).`);
    status.textContent = result.message || "Your record was submitted for moderator review."; status.className = "submission-status success";
    form.reset(); updateSubmissionMinimum();
  } catch (error) { status.textContent = error.message || "Could not submit your record. Please try again."; status.className = "submission-status error"; }
  finally { button.disabled = false; }
});

function syncPageFromHash() {
  const page = location.hash === "#leaderboard" ? "leaderboard"
    : location.hash === "#packs" ? "packs"
    : location.hash === "#submit" ? "submit" : "list";
  showPage(page);
}

// Sidebar links use URL hashes so navigation also works with browser back/forward,
// and when the user switches sections without reloading the page.
window.addEventListener("hashchange", syncPageFromHash);
syncPageFromHash();
loadData();
