let levels = [];
let players = [];
let originalLevels = [];
let originalPlayers = [];
let packs = [];
let originalPacks = [];
let fileShas = { levels: null, players: null, packs: null };
let pendingImages = [];
let pendingRenames = [];
let changes = [];

const $ = id => document.getElementById(id);

window.addEventListener("DOMContentLoaded", initMod);

async function initMod() {
  try {
    consumeRedirectSession();

    const session = sessionStorage.getItem(SESSION_KEY);
    if (!session) return denyAccess();

    const me = await workerFetch("/me");

    if (!me.ok) return denyAccess();

    const user = await me.json();

    if (!user.canMod) return denyAccess();

    const [levelsFile, playersFile, packsFile] = await Promise.all([
      getRepoFile("data/levels.json"),
      getRepoFile("data/players.json"),
      getRepoFile("data/packs.json")
    ]);

    levels = JSON.parse(
      decodeBase64Utf8(levelsFile.content)
    );

    players = JSON.parse(
      decodeBase64Utf8(playersFile.content)
    );

    packs = JSON.parse(decodeBase64Utf8(packsFile.content));

    normalizeRanks();
    SSCLPoints.applyPoints(levels);

    originalPacks = structuredClone(packs);
    originalLevels = structuredClone(levels);
    originalPlayers = structuredClone(players);

    fileShas.levels = levelsFile.sha;
    fileShas.players = playersFile.sha;
    fileShas.packs = packsFile.sha;

    $("mod-loading").remove();

    $("admin-workspace").hidden = false;
    $("admin-workspace").classList.remove(
      "disabled-workspace"
    );



    $("add-level-form").addEventListener(
      "submit",
      addLevel
    );

    $("move-level-select").addEventListener("change", syncEditLevelFields);

    $("move-level-form").addEventListener(
      "submit",
      moveLevel
    );

    $("add-record-form").addEventListener("submit", addRecord);
    $("remove-record-form").addEventListener("submit", removeRecord);
    $("remove-record-level-select").addEventListener("change", refreshRemoveRecordOptions);

    $("save-button").addEventListener(
      "click",
      saveChanges
    );

    $("discard-button").addEventListener(
      "click",
      discardChanges
    );

    installPackTools();
    refreshUI();

  } catch (error) {
    console.error(error);

    denyAccess(
      "Could not load MOD tools: " +
      (error.message || error)
    );
  }
}

function consumeRedirectSession() {
  const hash = new URLSearchParams(
    location.hash.slice(1)
  );

  const session = hash.get(
    "github_session"
  );

  if (session) {
    sessionStorage.setItem(
      SESSION_KEY,
      session
    );

    history.replaceState(
      null,
      "",
      location.pathname +
      location.search
    );
  }
}

function denyAccess(
  message =
    "You do not have MOD access to this repository."
) {
  const loading = $("mod-loading");

  if (loading) {
    loading.innerHTML =
      `<div class="admin-panel-body">
        <div class="admin-status error">
          ${escapeHTML(message)}
        </div>

        <div class="admin-actions">
          <a
            class="admin-button"
            href="index.html"
          >
            BACK
          </a>
        </div>
      </div>`;
  }

  $("admin-workspace").hidden = true;
}

async function workerFetch(
  path,
  options = {}
) {
  const session =
    sessionStorage.getItem(
      SESSION_KEY
    );

  const headers =
    new Headers(
      options.headers || {}
    );

  if (session) {
    headers.set(
      "Authorization",
      `Bearer ${session}`
    );
  }

  return fetch(
    `${AUTH_WORKER}${path}`,
    {
      ...options,
      headers
    }
  );
}

async function getRepoFile(path) {
  const response =
    await workerFetch(
      `/repo-file?path=${encodeURIComponent(path)}`
    );

  if (!response.ok) {
    throw new Error(
      await workerError(response)
    );
  }

  return response.json();
}

function addLevel(event) {
  event.preventDefault();

  const name =
    $("level-name").value.trim();

  const id =
    uniqueSlug(
      slugify(name)
    );

  const desiredRank =
    clampRank(
      Number(
        $("level-rank").value
      ),
      levels.length + 1
    );

  const imageFile =
    $("level-image-file").files[0]
    || null;

  const extension =
    imageFile
      ? extensionForImage(
          imageFile
        )
      : "png";

  const imagePath =
    `images/${id}.${extension}`;

  const video = $("level-video").value.trim();
  if (!video || !/^https?:\/\//i.test(video)) {
    return setSaveStatus("A valid verification video URL is required.", "error");
  }

  const level = {
    id,

    gdId:
      Number(
        $("level-gd-id").value
      ),

    rank:
      desiredRank,

    name,

    points: SSCLPoints.pointsForRank(desiredRank),

    creator:
      $("level-creator")
        .value
        .trim(),

    verifier:
      $("level-verifier")
        .value
        .trim(),

    video:
      $("level-video")
        .value
        .trim(),

    listPercent: desiredRank <= SSCLPoints.MAIN_LIST_END ? 56 : null,
    records: [],
    image:
      imagePath,

    victors: []
  };

  const ordered =
    sortedLevels();

  ordered.splice(
    desiredRank - 1,
    0,
    level
  );

  levels = ordered;

  normalizeRanks();

  ensurePlayer(
    level.verifier
  );

  if (imageFile) {
    pendingImages.push({
      path: imagePath,
      file: imageFile
    });
  }

  changes.push(
    `Added ${name} at #${desiredRank}`
  );

  event.target.reset();

  refreshUI();
}

function moveLevel(event) {
  event.preventDefault();

  const id =
    $("move-level-select").value;

  const desiredRank =
    clampRank(
      Number(
        $("move-level-rank").value
      ),
      levels.length + 1
    );

  const ordered =
    sortedLevels();

  const oldIndex =
    ordered.findIndex(
      level =>
        level.id === id
    );

  if (oldIndex < 0) {
    return;
  }

  const [level] =
    ordered.splice(
      oldIndex,
      1
    );

  const oldRank =
    oldIndex + 1;

  const previousListPercent = level.listPercent ?? null;
  const percentInput = $("move-level-list-percent").value.trim();
  if (percentInput !== "") {
    const percent = Number(percentInput);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return setSaveStatus("List percent must be between 0 and 100.", "error");
    level.listPercent = percent;
  } else {
    delete level.listPercent;
  }
  const nextListPercent = level.listPercent ?? null;
  if (previousListPercent !== nextListPercent) {
    changes.push(`Changed ${level.name} List Percent from ${previousListPercent === null ? "unset" : `${previousListPercent}%`} to ${nextListPercent === null ? "unset" : `${nextListPercent}%`}`);
  }
  const newName = $("move-level-name").value.trim();
  if (!newName) { alert("Enter a level name."); return; }
  const oldName = level.name;
  if (newName !== oldName) {
    const newId = slugify(newName);
    if (!newId || levels.some(other => other !== level && other.id === newId)) {
      alert("That name conflicts with another level. Choose a unique name.");
      return;
    }
    const oldId = level.id;
    const oldImage = level.image;
    const ext = /\.(png|jpg|jpeg|webp)$/i.exec(oldImage || "")?.[1];
    const newImage = ext ? `images/${newId}.${ext}` : oldImage;
    // Stage the image copy. The Worker copies it on Save, then deletes the old image.
    if (newImage !== oldImage && oldImage) {
      const pendingUpload = pendingImages.find(img => img.path === oldImage);
      if (pendingUpload) pendingUpload.path = newImage;
      else pendingRenames.push({ oldPath: oldImage, newPath: newImage });
    }
    level.name = newName;
    level.id = newId;
    level.image = newImage;
    players.forEach(player => {
      if (Array.isArray(player.completed)) {
        player.completed = player.completed.map(id => id === oldId ? newId : id);
      }
    });
    packs.forEach(pack => {
      if (Array.isArray(pack.levelIds)) {
        pack.levelIds = pack.levelIds.map(id => id === oldId ? newId : id);
      }
    });
    changes.push(`Renamed ${oldName} to ${newName}`);
  }

  ordered.splice(
    desiredRank - 1,
    0,
    level
  );

  levels =
    ordered;

  normalizeRanks();

  const rankChanged =
    oldRank !==
    desiredRank;

  if (rankChanged) {
    changes.push(`Moved ${level.name} from #${oldRank} to #${desiredRank}`);
  }

  refreshUI();
}

function addVictor(event) {
  event.preventDefault();

  const level =
    levels.find(
      item =>
        item.id ===
        $("victor-level-select").value
    );

  const playerName =
    $("victor-player")
      .value
      .trim();

  if (
    !level ||
    !playerName
  ) {
    return;
  }
  if (SSCLPoints.isLegacy(level)) {
    return setSaveStatus("Legacy List levels do not track victors.", "error");
  }

  level.victors =
    Array.isArray(
      level.victors
    )
      ? level.victors
      : [];

  if (
    level.verifier
      .toLowerCase() ===
    playerName
      .toLowerCase()
  ) {
    return setSaveStatus(
      `${playerName} is already the verifier.`,
      "error"
    );
  }

  if (
    level.victors.some(
      name =>
        name.toLowerCase() ===
        playerName.toLowerCase()
    )
  ) {
    return setSaveStatus(
      `${playerName} is already a victor of ${level.name}.`,
      "error"
    );
  }

  const canonicalName =
    ensurePlayer(
      playerName
    );

  level.victors.push(
    canonicalName
  );

  changes.push(
    `Added ${canonicalName} as a victor of ${level.name}`
  );

  $("victor-player").value =
    "";

  refreshUI();
}

function removeVictor(event) {
  event.preventDefault();

  const level =
    levels.find(
      item =>
        item.id ===
        $("remove-victor-level-select").value
    );

  const playerName =
    $("remove-victor-player-select").value;

  if (
    !level ||
    !playerName
  ) {
    return;
  }
  if (SSCLPoints.isLegacy(level)) {
    return setSaveStatus("Legacy List levels do not track victors.", "error");
  }

  const index =
    level.victors.findIndex(
      name =>
        name ===
        playerName
    );

  if (index < 0) {
    return;
  }

  level.victors.splice(
    index,
    1
  );

  changes.push(
    `Removed ${playerName} as a victor of ${level.name}`
  );

  refreshUI();
}

function addRecord(event) {
  event.preventDefault();
  const level = levels.find(item => item.id === $("record-level-select").value);
  const player = $("record-player").value.trim();
  const percent = Number($("record-percent").value);
  const video = $("record-video").value.trim();
  if (!level || !player) return;
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return setSaveStatus("Record percent must be between 0 and 100.", "error");
  if (video && !/^https?:\/\//i.test(video)) return setSaveStatus("Video link must start with http:// or https://.", "error");
  level.records = Array.isArray(level.records) ? level.records : [];
  if (level.records.some(record => !record.preUpdate && String(record.player).toLowerCase() === player.toLowerCase() && Number(record.percent) === percent)) return setSaveStatus("That player already has this record percentage on the selected level.", "error");
  const canonicalName = ensurePlayer(player);
  level.records.push({ player: canonicalName, percent, video, preUpdate: false });
  level.records.sort((a,b) => (Number(b.percent) || -1) - (Number(a.percent) || -1));
  changes.push(`Added ${canonicalName}'s ${percent}% record for ${level.name}`);
  $("record-player").value = ""; $("record-percent").value = ""; $("record-video").value = "";
  refreshUI();
}

function refreshRemoveRecordOptions() {
  const level = levels.find(item => item.id === $("remove-record-level-select").value);
  const records = level && Array.isArray(level.records) ? level.records : [];
  $("remove-record-select").innerHTML = records.length ? records.map((record,index) => `<option value="${index}">${escapeHTML(record.player || "Unknown player")} — ${record.preUpdate ? "PRE-UPDATE RECORD" : `${escapeHTML(record.percent)}%`}</option>`).join("") : `<option value="">No records</option>`;
}

function removeRecord(event) {
  event.preventDefault();
  const level = levels.find(item => item.id === $("remove-record-level-select").value);
  const index = Number($("remove-record-select").value);
  if (!level || !Array.isArray(level.records) || !Number.isInteger(index) || !level.records[index]) return;
  const [removed] = level.records.splice(index, 1);
  changes.push(`Removed ${removed.player}'s record from ${level.name}`);
  refreshUI();
}

function ensurePlayer(name) {
  const existing =
    players.find(
      player =>
        player.name
          .toLowerCase() ===
        name.toLowerCase()
    );

  if (existing) {
    return existing.name;
  }

  players.push({
    name,
    completed: []
  });

  return name;
}

function syncEditLevelFields() {
  const select =
    $("move-level-select");

  if (
    !select
  ) {
    return;
  }

  const level =
    levels.find(
      item =>
        item.id ===
        select.value
    );

  if (!level) {
    return;
  }

  $("move-level-rank").value =
    level.rank;

  $("move-level-name").value = level.name;
  $("move-level-list-percent").value = level.listPercent ?? "";

}

function refreshUI() {
  const ordered =
    sortedLevels();

  const options =
    ordered
      .map(
        level =>
          `<option value="${escapeAttribute(level.id)}">
            #${level.rank} — ${escapeHTML(level.name)}
          </option>`
      )
      .join("");

  $("move-level-select")
    .innerHTML =
      options;

  $("record-level-select").innerHTML = options;
  $("remove-record-level-select").innerHTML = options;

  $("player-options")
    .innerHTML =
      [...players]
        .sort(
          (a, b) =>
            a.name.localeCompare(
              b.name
            )
        )
        .map(
          player =>
            `<option value="${escapeAttribute(player.name)}"></option>`
        )
        .join("");

  $("level-rank").max =
    levels.length + 1;

  $("level-rank").value =
    levels.length + 1;

  $("move-level-rank").max =
    Math.max(
      1,
      levels.length
    );

  syncEditLevelFields();

  refreshRemoveRecordOptions();

  refreshPackTools();
  refreshPendingSummary();
}

function refreshRemoveVictorOptions() {
  const level =
    levels.find(
      item =>
        item.id ===
        $("remove-victor-level-select").value
    );

  const victors =
    level &&
    Array.isArray(
      level.victors
    )
      ? level.victors
      : [];

  $("remove-victor-player-select")
    .innerHTML =
      victors.length
        ? victors
            .map(
              name =>
                `<option value="${escapeAttribute(name)}">
                  ${escapeHTML(name)}
                </option>`
            )
            .join("")
        : `<option value="">No victors</option>`;
}

function refreshPendingSummary() {
  if (!changes.length) {
    $("pending-summary")
      .textContent =
        "No changes yet.";

    $("save-button").disabled =
      true;

    return;
  }

  $("pending-summary")
    .innerHTML =
      `<strong>
        ${changes.length} pending change${changes.length === 1 ? "" : "s"}
      </strong>

      <ul>
        ${changes
          .map(
            change =>
              `<li>${escapeHTML(change)}</li>`
          )
          .join("")}
      </ul>`;

  $("save-button").disabled =
    false;
}

function discardChanges() {
  pendingRenames = [];
  levels =
    structuredClone(
      originalLevels
    );

  players =
    structuredClone(
      originalPlayers
    );

  packs = structuredClone(originalPacks);

  pendingImages = [];

  changes = [];

  refreshUI();

  setSaveStatus(
    "Pending changes discarded.",
    "muted"
  );
}

async function saveChanges() {
  if (!changes.length) {
    return;
  }

  $("save-button").disabled =
    true;

  $("discard-button").disabled =
    true;

  setSaveStatus(
    "Saving to GitHub…",
    "muted"
  );

  try {
    for (
      const image of
      pendingImages
    ) {
      const existing =
        await workerFetch(
          `/repo-file?path=${encodeURIComponent(image.path)}`
        );

      let sha = null;

      if (existing.ok) {
        sha =
          (
            await existing.json()
          ).sha;

      } else if (
        existing.status !== 404
      ) {
        throw new Error(
          await workerError(
            existing
          )
        );
      }

      await putRepoFile(
        image.path,
        await fileToBase64(
          image.file
        ),
        sha,
        `Add thumbnail for ${image.path.split("/").pop()}`
      );
    }

    for (const rename of pendingRenames) {
      const response = await workerFetch("/rename-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rename)
      });
      if (!response.ok) throw new Error(await workerError(response));
    }

    recordPositionHistoryForSave();

    fileShas.levels =
      await putJsonFile(
        "data/levels.json",
        levels,
        fileShas.levels,
        "Update challenge list"
      );

    fileShas.players =
      await putJsonFile(
        "data/players.json",
        players,
        fileShas.players,
        "Update challenge players"
      );

    fileShas.packs = await putJsonFile("data/packs.json", packs, fileShas.packs, "Update challenge packs");

    originalPacks = structuredClone(packs);
    originalLevels =
      structuredClone(
        levels
      );

    originalPlayers =
      structuredClone(
        players
      );

    pendingImages = [];
    pendingRenames = [];

    changes = [];

    refreshUI();

    setSaveStatus(
      "Saved to GitHub successfully. GitHub Pages may take a moment to update.",
      "success"
    );

  } catch (error) {
    console.error(error);

    setSaveStatus(
      error.message ||
      "Save failed.",
      "error"
    );

    $("save-button").disabled =
      false;

  } finally {
    $("discard-button").disabled =
      false;
  }
}

function recordPositionHistoryForSave() {
  SSCLPoints.applyPoints(levels);
  const now = new Date().toISOString();
  const previousFor = level => originalLevels.find(old => old.id === level.id ||
    (old.gdId && old.gdId === level.gdId));

  for (const level of levels) {
    const previous = previousFor(level);
    const history = Array.isArray(previous?.positionHistory)
      ? structuredClone(previous.positionHistory) : [];
    if (SSCLPoints.isLegacy(level)) {
      delete level.positionHistory;
      level.victors = [];
      level.points = 0;
      continue;
    }
    if (!previous) {
      level.positionHistory = [{rank:level.rank,date:now,type:"added"}];
      continue;
    }
    if (Number(previous.rank) !== Number(level.rank)) {
      if (!history.length) history.push({rank:previous.rank,date:null,type:"initial"});
      const previousRank = Number(previous.rank);
      const currentRank = Number(level.rank);
      const causeEvents = [];
      for (const other of levels) {
        if (other.id === level.id || SSCLPoints.isLegacy(other)) continue;
        const oldOther = previousFor(other);
        const newRank = Number(other.rank);
        if (currentRank > previousRank) {
          // This level fell: identify newly placed or moved levels that crossed above it.
          if (!oldOther && newRank < currentRank) {
            causeEvents.push({name:other.name,type:"added",direction:"above"});
          } else if (oldOther && Number(oldOther.rank) > previousRank && newRank < currentRank && newRank < Number(oldOther.rank)) {
            causeEvents.push({name:other.name,type:"moved",direction:"above"});
          }
        } else {
          // This level rose: identify levels that were moved down below it.
          if (oldOther && Number(oldOther.rank) < previousRank && newRank > currentRank && newRank > Number(oldOther.rank)) {
            causeEvents.push({name:other.name,type:"moved",direction:"below"});
          }
        }
      }
      const cause = causeEvents.map(item => `${item.name} was ${item.type === "added" ? "placed" : "moved"} ${item.direction}`).join(", ");
      history.push({rank:level.rank,date:now,type:"moved",...(cause ? {cause,causeEvents} : {})});
    }
    level.positionHistory = history;
  }
}

async function putJsonFile(
  path,
  data,
  sha,
  message
) {
  const text =
    JSON.stringify(
      data,
      null,
      2
    ) + "\n";

  return putRepoFile(
    path,
    encodeBase64Utf8(
      text
    ),
    sha,
    message
  );
}

async function putRepoFile(
  path,
  content,
  sha,
  message
) {
  const response =
    await workerFetch(
      "/repo-file",
      {
        method:
          "PUT",

        headers: {
          "Content-Type":
            "application/json"
        },

        body:
          JSON.stringify({
            path,
            content,
            sha,
            message
          })
      }
    );

  if (!response.ok) {
    throw new Error(
      await workerError(
        response
      )
    );
  }

  const result =
    await response.json();

  return result.sha;
}

async function workerError(
  response
) {
  try {
    const data =
      await response.json();

    return (
      data.message ||
      data.error ||
      `Request failed with ${response.status}.`
    );

  } catch {
    return `Request failed with ${response.status}.`;
  }
}

function sortedLevels() {
  return [...levels].sort(
    (a, b) =>
      a.rank - b.rank
  );
}

function normalizeRanks() {
  levels.forEach((level, index) => {
    level.rank = index + 1;
  });
  SSCLPoints.applyPoints(levels);
}

function clampRank(
  rank,
  max
) {
  return Math.max(
    1,
    Math.min(
      Number.isFinite(rank)
        ? Math.floor(rank)
        : max,
      max
    )
  );
}

function uniqueSlug(base) {
  let id =
    base || "level";

  let n = 2;

  while (
    levels.some(
      level =>
        level.id === id
    )
  ) {
    id =
      `${base}-${n++}`;
  }

  return id;
}

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(
      /[^a-z0-9]+/g,
      "-"
    )
    .replace(
      /^-+|-+$/g,
      ""
    );
}

function extensionForImage(
  file
) {
  if (
    file.type ===
    "image/jpeg"
  ) {
    return "jpg";
  }

  if (
    file.type ===
    "image/webp"
  ) {
    return "webp";
  }

  return "png";
}

function fileToBase64(
  file
) {
  return new Promise(
    (
      resolve,
      reject
    ) => {
      const r =
        new FileReader();

      r.onload =
        () =>
          resolve(
            String(
              r.result
            ).split(",")[1]
          );

      r.onerror =
        reject;

      r.readAsDataURL(
        file
      );
    }
  );
}

function encodeBase64Utf8(
  text
) {
  const bytes =
    new TextEncoder()
      .encode(text);

  let binary = "";

  bytes.forEach(
    byte =>
      binary +=
        String.fromCharCode(
          byte
        )
  );

  return btoa(
    binary
  );
}

function decodeBase64Utf8(
  base64
) {
  const binary =
    atob(
      base64.replace(
        /\n/g,
        ""
      )
    );

  const bytes =
    Uint8Array.from(
      binary,
      char =>
        char.charCodeAt(0)
    );

  return new TextDecoder()
    .decode(bytes);
}

function setSaveStatus(
  message,
  type
) {
  const el =
    $("save-status");

  el.textContent =
    message;

  el.className =
    `admin-status ${type}`;
}

function escapeHTML(value) {
  return String(
    value ?? ""
  )
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );
}

function escapeAttribute(
  value
) {
  return escapeHTML(
    value
  );
}

// Pack management uses the same staged changes and Save to GitHub flow.
function packSlug(name) {
  const base = slugify(name) || "pack";
  let slug = base;
  let suffix = 2;

  while (packs.some(pack => pack.id === slug)) {
    slug = `${base}-${suffix++}`;
  }

  return slug;
}

function activePack() {
  const selectedId = $("manage-pack-select").value;
  return packs.find(pack => pack.id === selectedId);
}

function installPackTools() {
  $("create-pack-form").addEventListener("submit", event => {
    event.preventDefault();

    const name = $("pack-name").value.trim();
    if (!name) return;

    const pack = {
      id: packSlug(name),
      name,
      color: $("pack-color").value,
      gradient: $("pack-use-gradient").checked
        ? $("pack-gradient").value
        : null,
      levelIds: []
    };

    const requestedPosition = Number($("pack-placement").value) || packs.length + 1;
    const position = Math.max(1, Math.min(packs.length + 1, requestedPosition));

    packs.splice(position - 1, 0, pack);
    changes.push(`Created pack ${name}`);

    event.target.reset();
    refreshUI();
    $("manage-pack-select").value = pack.id;
    syncPackFields();
  });

  $("manage-pack-select").addEventListener("change", syncPackFields);

  $("move-pack-form").addEventListener("submit", event => {
    event.preventDefault();

    const pack = activePack();
    if (!pack) return;

    const oldIndex = packs.indexOf(pack);
    const requestedPosition = Number($("pack-new-placement").value) || 1;
    const newIndex = Math.max(0, Math.min(packs.length - 1, requestedPosition - 1));

    packs.splice(oldIndex, 1);
    packs.splice(newIndex, 0, pack);
    changes.push(`Moved pack ${pack.name} to #${newIndex + 1}`);

    refreshUI();
    $("manage-pack-select").value = pack.id;
    syncPackFields();
  });

  $("edit-pack-form").addEventListener("submit", event => {
    event.preventDefault();

    const pack = activePack();
    if (!pack) return;

    const name = $("edit-pack-name").value.trim();
    if (!name) return;

    pack.name = name;
    pack.color = $("edit-pack-color").value;
    pack.gradient = $("edit-pack-use-gradient").checked
      ? $("edit-pack-gradient").value
      : null;

    changes.push(`Updated pack ${name}`);
    refreshUI();
    $("manage-pack-select").value = pack.id;
    syncPackFields();
  });

  $("delete-pack-button").addEventListener("click", () => {
    const pack = activePack();
    if (!pack || !confirm(`Delete pack "${pack.name}"? Levels will not be deleted.`)) {
      return;
    }

    packs = packs.filter(item => item.id !== pack.id);
    changes.push(`Deleted pack ${pack.name}`);
    refreshUI();
  });

  $("add-pack-level-form").addEventListener("submit", event => {
    event.preventDefault();

    const pack = activePack();
    if (!pack) return;

    const levelId = $("pack-add-level").value;
    const level = levels.find(item => item.id === levelId);
    if (!level) return;

    pack.levelIds = Array.isArray(pack.levelIds) ? pack.levelIds : [];
    pack.levelIds = pack.levelIds.filter(id => id !== levelId);

    const requestedPosition = Number($("pack-add-placement").value) || pack.levelIds.length + 1;
    const position = Math.max(1, Math.min(pack.levelIds.length + 1, requestedPosition));

    pack.levelIds.splice(position - 1, 0, levelId);
    changes.push(`Placed ${level.name} at #${position} in ${pack.name}`);

    syncPackFields();
    refreshPendingSummary();
  });

  $("remove-pack-level-form").addEventListener("submit", event => {
    event.preventDefault();

    const pack = activePack();
    if (!pack) return;

    const levelId = $("pack-remove-level").value;
    if (!Array.isArray(pack.levelIds) || !pack.levelIds.includes(levelId)) {
      return;
    }

    pack.levelIds = pack.levelIds.filter(id => id !== levelId);
    changes.push(`Removed level from ${pack.name}`);

    syncPackFields();
    refreshPendingSummary();
  });
}

function refreshPackTools() {
  const selectedId = $("manage-pack-select").value;

  $("manage-pack-select").innerHTML = packs
    .map((pack, index) => `
      <option value="${escapeAttribute(pack.id)}">
        #${index + 1} — ${escapeHTML(pack.name)}
      </option>
    `)
    .join("");

  if (packs.some(pack => pack.id === selectedId)) {
    $("manage-pack-select").value = selectedId;
  }

  $("pack-placement").value = packs.length + 1;
  $("pack-placement").max = packs.length + 1;

  $("pack-add-level").innerHTML = sortedLevels()
    .map(level => `
      <option value="${escapeAttribute(level.id)}">
        #${level.rank} — ${escapeHTML(level.name)}
      </option>
    `)
    .join("");

  syncPackFields();
}

function syncPackFields() {
  const pack = activePack();
  const packActions = [
    ["move-pack-form", "button"],
    ["edit-pack-form", "button"],
    ["add-pack-level-form", "button"],
    ["remove-pack-level-form", "button"]
  ];

  for (const [formId, selector] of packActions) {
    $(formId).querySelector(selector).disabled = !pack;
  }
  $("delete-pack-button").disabled = !pack;

  if (!pack) {
    $("pack-remove-level").innerHTML = "";
    return;
  }

  const levelIds = Array.isArray(pack.levelIds) ? pack.levelIds : [];

  $("pack-new-placement").value = packs.indexOf(pack) + 1;
  $("pack-new-placement").max = packs.length;

  $("edit-pack-name").value = pack.name;
  $("edit-pack-color").value = pack.color || "#55aaff";
  $("edit-pack-use-gradient").checked = Boolean(pack.gradient);
  $("edit-pack-gradient").value = pack.gradient || "#171a1f";

  $("pack-add-placement").value = levelIds.length + 1;
  $("pack-add-placement").max = levelIds.length + 1;

  $("pack-remove-level").innerHTML = levelIds
    .map((levelId, index) => {
      const level = levels.find(item => item.id === levelId);
      const label = level ? level.name : levelId;
      return `
        <option value="${escapeAttribute(levelId)}">
          #${index + 1} — ${escapeHTML(label)}
        </option>
      `;
    })
    .join("");
}
