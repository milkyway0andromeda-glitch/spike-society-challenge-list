const playerProfile = document.getElementById("player-profile");

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function rankOf(level) { return Number(level.rank) || 0; }
function isVictor(level, name) {
  return (Array.isArray(level.victors) && level.victors.includes(name)) ||
    SSCLPoints.bestRecordPercent(level, name) >= 100;
}
function isCreditedCompletion(level, name) {
  // Verifiers receive the full level score in the site's existing points model.
  return isVictor(level, name) || level.verifier === name;
}
function levelCategory(level) {
  if (SSCLPoints.isLegacy(level)) return "legacy";
  return rankOf(level) <= SSCLPoints.MAIN_LIST_END ? "main" : "extended";
}
function levelRow(level, playerName, label) {
  const points = SSCLPoints.pointsForPlayerLevel(level, playerName);
  return `<a class="profile-level" href="level.html?id=${encodeURIComponent(level.id)}">
    <span class="profile-level-rank">#${rankOf(level)}</span>
    <img src="${escapeHTML(level.image || "")}" alt="" loading="lazy">
    <span class="profile-level-title">${escapeHTML(level.name)}</span>
    <span class="profile-level-meta">${escapeHTML(label || "Completed")}</span>
    <strong>${SSCLPoints.formatPointsHTML(points)} PTS</strong>
  </a>`;
}
function profileSection(title, count, rows, emptyText) {
  return `<section class="profile-completions">
    <div class="panel-title"><span>${title}</span><span>${count}</span></div>
    ${rows || `<div class="no-victors">${emptyText}</div>`}
  </section>`;
}

function renderPlayerProfile(player, levels, players) {
  const name = player.name;
  const sorted = [...levels].sort((a, b) => rankOf(a) - rankOf(b));
  const credited = sorted.filter(level => isCreditedCompletion(level, name));
  const mainCompletions = credited.filter(level => levelCategory(level) === "main");
  const extendedCompletions = credited.filter(level => levelCategory(level) === "extended");
  const legacyCompletions = credited.filter(level => levelCategory(level) === "legacy");
  const verified = sorted.filter(level => level.verifier === name);
  const published = sorted.filter(level => String(level.creator || "").toLowerCase() === name.toLowerCase());
  const progress = sorted.filter(level => {
    if (levelCategory(level) === "legacy" || isCreditedCompletion(level, name)) return false;
    return SSCLPoints.bestRecordPercent(level, name) > 0;
  });

  const leaderboard = players.map(entry => ({
    name: entry.name,
    points: levels.reduce((sum, level) => sum + SSCLPoints.pointsForPlayerLevel(level, entry.name), 0)
  })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  const rank = leaderboard.findIndex(entry => entry.name === name) + 1;
  const totalPoints = levels.reduce((sum, level) => sum + SSCLPoints.pointsForPlayerLevel(level, name), 0);
  const hardest = credited.find(level => levelCategory(level) !== "legacy") || credited[0];
  const completionRows = credited.map(level => levelRow(level, name, level.verifier === name && !isVictor(level, name) ? "Verified" : "Completed")).join("");
  const verificationRows = verified.map(level => levelRow(level, name, "Verifier")).join("");
  const progressRows = progress.map(level => levelRow(level, name, `${SSCLPoints.bestRecordPercent(level, name)}% progress`)).join("");

  document.title = `${name} - Spike Society`;
  playerProfile.innerHTML = `
    <div class="page-header profile-heading"><h1>${escapeHTML(name)}'s</h1><p>player profile</p></div>
    <section class="profile-overview">
      <div class="profile-rank-block"><small>SPIKE SOCIETY RANK</small><strong>#${rank || "—"}</strong><span>${SSCLPoints.formatPoints(totalPoints)} points</span></div>
      <div class="profile-stat-grid">
        <div><small>CHALLENGES COMPLETED</small><strong>${credited.length}</strong></div>
        <div><small>MAIN LIST</small><strong>${mainCompletions.length}</strong></div>
        <div><small>EXTENDED LIST</small><strong>${extendedCompletions.length}</strong></div>
        <div><small>LEGACY LIST</small><strong>${legacyCompletions.length}</strong></div>
        <div><small>LEVELS PUBLISHED</small><strong>${published.length}</strong></div>
        <div><small>LEVELS VERIFIED</small><strong>${verified.length}</strong></div>
        <div><small>PROGRESS ON</small><strong>${progress.length}</strong></div>
        <div><small>HARDEST COMPLETION</small><strong class="profile-hardest">${hardest ? `#${rankOf(hardest)} — ${escapeHTML(hardest.name)}` : "None yet"}</strong></div>
      </div>
    </section>
    ${profileSection("COMPLETIONS", credited.length, completionRows, "No completed challenges yet.")}
    ${profileSection("VERIFICATIONS", verified.length, verificationRows, "No verified challenges yet.")}
    ${profileSection("PROGRESS", progress.length, progressRows, "No active progress records yet.")}
  `;
}

async function loadPlayerProfile() {
  try {
    const [levelsResponse, playersResponse] = await Promise.all([fetch("data/levels.json"), fetch("data/players.json")]);
    if (!levelsResponse.ok || !playersResponse.ok) throw new Error("Could not load leaderboard data.");
    const [rawLevels, players] = await Promise.all([levelsResponse.json(), playersResponse.json()]);
    if (!Array.isArray(rawLevels) || !Array.isArray(players)) throw new Error("Leaderboard data has an invalid format.");
    const playerName = new URLSearchParams(window.location.search).get("name");
    const player = players.find(entry => entry.name === playerName);
    if (!player) {
      playerProfile.innerHTML = `<div class="error-message">Player not found. <a href="index.html#leaderboard">Return to leaderboard</a></div>`;
      return;
    }
    renderPlayerProfile(player, SSCLPoints.applyPoints(rawLevels), players);
  } catch (error) {
    console.error("Unable to load player profile:", error);
    playerProfile.innerHTML = `<div class="error-message">${escapeHTML(error.message || "Unable to load this profile.")}</div>`;
  }
}
loadPlayerProfile();
