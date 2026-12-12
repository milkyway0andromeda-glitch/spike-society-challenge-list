const levelPage = document.getElementById("level-page");

async function loadLevel() {
  try {
    const params = new URLSearchParams(window.location.search);
    const levelId = params.get("id");
    if (!levelId) throw new Error("No challenge ID supplied.");

    const response = await fetch("data/levels.json", { cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`levels.json returned ${response.status}`);

    const levels = SSCLPoints.applyPoints(await response.json());
    const packsResponse = await fetch("data/packs.json", { cache: "no-store", signal: AbortSignal.timeout(6000) }).catch(() => null);
    const packData = packsResponse && packsResponse.ok ? await packsResponse.json().catch(() => []) : [];
    const packs = Array.isArray(packData) ? packData : [];
    if (!Array.isArray(levels)) throw new Error("levels.json is not an array");
    const level = levels.find(item => String(item.id) === String(levelId));
    if (!level) throw new Error(`Challenge "${levelId}" was not found.`);

    renderLevel(level, packs, levels);
  } catch (error) {
    console.error(error);
  levelPage.innerHTML = `
      <div class="error-message">
        Challenge could not be loaded.<br><small>${escapeHTML(error.message)}</small><br><br>
        <a href="index.html">← Back to list</a>
      </div>
    `;
  }
}

function renderLevel(level, packs = [], allLevels = []) {
  document.title = `${level.name} - Spike Society Challenge List`;

  const youtubeEmbed = getYouTubeEmbedURL(level.video);
  const records = Array.isArray(level.records) ? level.records : [];
  const listPercent = Number.isFinite(Number(level.listPercent)) ? Number(level.listPercent) : null;

  const recordHTML = records.length === 0
    ? `<div class="no-victors">No records have been submitted yet.</div>`
    : records.map((record, index) => {
        const oldRecord = record.preUpdate === true;
        const percent = Number.isFinite(Number(record.percent)) && record.percent !== null && record.percent !== "" ? `${Number(record.percent)}%` : "100%";
        const videoLink = record.video && /^https?:\/\//i.test(record.video)
          ? `<a class="record-video-link" href="${escapeAttribute(record.video)}" target="_blank" rel="noopener noreferrer">WATCH VIDEO ↗</a>`
          : `<span class="record-video-na">N/A</span>`;
        return `<div class="record-row ${oldRecord ? "pre-update-record" : ""}">
          <div class="record-rank">#${index + 1}</div>
          <div class="record-player"><strong>${escapeHTML(record.player || "Unknown player")}</strong>${oldRecord ? `<span class="record-status">PRE-UPDATE RECORD</span>` : ""}</div>
          <div class="record-percent">${escapeHTML(percent)}</div>
          <div class="record-video">${videoLink}</div>
        </div>`;
      }).join("");

  const videoHTML = youtubeEmbed
    ? `
      <div class="verification-video">
        <iframe
          src="${youtubeEmbed}"
          title="${escapeAttribute(level.name)} verification"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
        ></iframe>
      </div>
    `
    : `
      <div class="verification-video no-video">
        <div>
          <strong>No verification video</strong>
          <span>Add a YouTube URL to this challenge in levels.json.</span>
        </div>
      </div>
    `;

  const history = Array.isArray(level.positionHistory) ? level.positionHistory : [];
  // History is stored oldest first. Display the most recent placement first.
  const orderedHistory = [...history].reverse();
  const positionHistoryHTML = history.length
    ? `<div class="position-history-scroll"><table class="position-history-table">
        <thead><tr><th scope="col">Position</th><th scope="col">Change</th><th scope="col">Cause</th><th scope="col">Date</th></tr></thead>
        <tbody>${orderedHistory.map((entry, index) => {
          const older = orderedHistory[index + 1];
          const current = Number(entry.rank);
          const previous = older ? Number(older.rank) : null;
          const validRanks = Number.isFinite(current) && (previous === null || Number.isFinite(previous));
          const diff = validRanks && previous !== null ? previous - current : 0;
          const direction = diff > 0 ? "up" : diff < 0 ? "down" : "none";
          const change = diff > 0
            ? `<span class="history-arrow" aria-label="Up">↑</span><span>${Math.abs(diff)}</span>`
            : diff < 0
              ? `<span class="history-arrow" aria-label="Down">↓</span><span>${Math.abs(diff)}</span>`
              : `<span class="history-no-change">—</span>`;
          // Describe the actual level event that caused this level to change position.
          let cause = typeof entry.cause === "string" && entry.cause.trim() ? entry.cause.trim() : "";
          const causeEvents = Array.isArray(entry.causeEvents) ? entry.causeEvents : [];
          if (!cause && causeEvents.length) {
            cause = causeEvents.map(item => `${item.name} was ${item.type === "added" ? "placed" : "moved"} ${item.direction}`).join(", ");
          }
          if (!cause && entry.date && previous !== null && diff !== 0) {
            const sameDate = value => {
              if (!value || !entry.date) return false;
              const a = Date.parse(value), b = Date.parse(entry.date);
              return Number.isFinite(a) && Number.isFinite(b) && a === b;
            };
            const causes = [];
            for (const other of allLevels.filter(item => item.id !== level.id)) {
              const events = Array.isArray(other.positionHistory) ? other.positionHistory : [];
              events.forEach((event, eventIndex) => {
                if (!sameDate(event.date)) return;
                const oldEvent = events[eventIndex - 1];
                const oldRank = oldEvent ? Number(oldEvent.rank) : null;
                const newRank = Number(event.rank);
                if (diff < 0 && newRank < current) {
                  if (event.type === "added") causes.push(`${other.name} was placed above`);
                  else if (event.type === "moved" && oldRank !== null && oldRank > previous && newRank < current) causes.push(`${other.name} was moved above`);
                } else if (diff > 0 && event.type === "moved" && oldRank !== null && oldRank < previous && newRank > current) {
                  causes.push(`${other.name} was moved below`);
                }
              });
            }
            if (causes.length) cause = [...new Set(causes)].join(", ");
          }
          if (!cause) cause = previous === null
            ? (entry.type === "added" ? "Added to the list" : "First recorded position")
            : diff > 0 ? `Moved up to #${current}`
            : diff < 0 ? `Moved down to #${current}`
            : "Position unchanged";
          const date = entry.date && !Number.isNaN(Date.parse(entry.date))
            ? new Date(entry.date).toLocaleDateString("en-US", { year: "numeric", month: "numeric", day: "numeric" })
            : "Date unavailable";
          return `<tr class="history-${direction}">
            <td class="history-rank">#${escapeHTML(current)}</td>
            <td><span class="history-change">${change}</span></td>
            <td class="history-cause">${escapeHTML(cause)}</td>
            <td class="history-date">${escapeHTML(date)}</td>
          </tr>`;
        }).join("")}</tbody></table></div>`
    : `<div class="no-victors">No placement changes recorded yet. Current position: #${escapeHTML(level.rank)}.</div>`;

  levelPage.innerHTML = `
    <section class="detail-hero">
      <div class="detail-rank">#${level.rank}</div>
      <div class="detail-thumbnail-wrap">
        <img class="detail-thumbnail" src="${escapeAttribute(level.image)}" alt="${escapeAttribute(level.name)} thumbnail">
      </div>
      <div class="detail-title-area">
        <h1>${escapeHTML(level.name)}</h1>
        <div class="detail-creator">Published by <strong>${escapeHTML(level.creator)}</strong></div>
      </div>
      <div class="detail-points">
        ${SSCLPoints.formatPointsHTML(level.points)}
        <span class="points-label">POINT${level.points === 1 ? "" : "S"}</span>
      </div>
    </section>

    <section class="detail-grid">
      <div class="video-panel">
        <div class="panel-title">VERIFICATION</div>
        ${videoHTML}
        ${level.video ? `
          <a class="youtube-button" href="${escapeAttribute(level.video)}" target="_blank" rel="noopener noreferrer">
            WATCH ON YOUTUBE
          </a>
        ` : ""}
      </div>

      <aside class="info-panel">
        <div class="panel-title">LEVEL INFORMATION</div>
        <div class="info-row">
          <div class="info-label">CREATOR</div>
          <div class="info-value">${escapeHTML(level.creator)}</div>
        </div>
        <div class="info-row">
          <div class="info-label">VERIFIER</div>
          <div class="info-value">${escapeHTML(level.verifier)}</div>
        </div>
        <div class="info-row">
          <div class="info-label">LEVEL ID</div>
          <div class="info-value level-id-value">${escapeHTML(level.gdId)}</div>
        </div>
        <div class="info-row">
          <div class="info-label">LIST POSITION</div>
          <div class="info-value">#${level.rank}</div>
        </div>
        <div class="info-row">
          <div class="info-label">POINTS</div>
          <div class="info-value blue-value">${SSCLPoints.formatPointsHTML(level.points)}</div>
        </div>
      </aside>
    </section>

    ${packs.some(pack => (pack.levelIds || []).includes(level.id)) ? `<section class="victors-panel"><div class="panel-title">FEATURED IN PACKS</div><div class="pack-tag-list">${packs.filter(pack => (pack.levelIds || []).includes(level.id)).map(pack => `<a class="pack-tag" style="--pack-color:${/^#[0-9a-fA-F]{6}$/.test(pack.color || "") ? pack.color : "#55aaff"}" href="pack.html?id=${encodeURIComponent(pack.id)}">${escapeHTML(pack.name)}</a>`).join("")}</div></section>` : ""}
    <details class="victors-panel position-history-panel">
      <summary class="panel-title position-history-toggle"><span>POSITION HISTORY</span><span class="position-history-toggle-right"><span class="position-history-count">${history.length} ${history.length === 1 ? "ENTRY" : "ENTRIES"}</span><span class="position-history-chevron" aria-hidden="true"></span></span></summary>
      <div class="position-history-content">${positionHistoryHTML}</div>
    </details>
    <section class="victors-panel">
      ${listPercent !== null ? `<div class="list-percent-display">LIST PERCENT <strong>${escapeHTML(listPercent)}%</strong></div>` : ""}
      <div class="panel-title victors-title">
        <span>RECORDS</span>
        <span class="victor-count">${records.length}</span>
      </div>
      <div class="record-list">${recordHTML}</div>
    </section>
  `;
}

function getYouTubeEmbedURL(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    let videoId = null;

    if (parsed.hostname === "youtu.be" || parsed.hostname === "www.youtu.be") {
      videoId = parsed.pathname.replace("/", "").split("/")[0];
    } else if (
      parsed.hostname === "youtube.com" ||
      parsed.hostname === "www.youtube.com" ||
      parsed.hostname === "m.youtube.com"
    ) {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v");
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/")[2];
      } else if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/")[2];
      }
    }

    return videoId ? `https://www.youtube.com/embed/${encodeURIComponent(videoId)}` : null;
  } catch {
    return null;
  }
}

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
function escapeAttribute(value) { return escapeHTML(value); }

loadLevel();
