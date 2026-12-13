const $ = id => document.getElementById(id);
const API = AUTH_WORKER;
function takeSession() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const session = hash.get("github_session");
  if (session) { sessionStorage.setItem(SESSION_KEY, session); history.replaceState(null, "", location.pathname + location.search); }
}
async function api(path, options={}) {
  const headers = new Headers(options.headers || {});
  const token = sessionStorage.getItem(SESSION_KEY);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API}${path}`, {...options, headers});
}
function esc(value) { return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;"); }
async function init() {
  takeSession();
  if (!sessionStorage.getItem(SESSION_KEY)) return deny("Sign in with an authorized MOD account to view submissions.");
  try {
    const me = await api("/me");
    if (!me.ok || !(await me.json()).canMod) return deny("You do not have MOD access.");
    $("submission-loading").remove(); $("submission-workspace").hidden = false;
    await loadQueue();
  } catch (error) { deny(error.message || "Could not verify MOD access."); }
}
function deny(message) { $("submission-loading").innerHTML = `<div class="admin-panel-body"><div class="admin-status error">${esc(message)}</div><div class="admin-actions"><a class="admin-button" href="index.html">BACK TO LIST</a><a class="admin-button" href="mod.html">MOD TOOLS</a></div></div>`; }
async function loadQueue() {
  $("submission-queue-status").textContent = "Loading submissions…";
  const response = await api("/mod-submissions");
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.message || `Could not load submissions (${response.status}).`);
  const queue = $("submission-queue"); queue.innerHTML = "";
  const pending = (data.submissions || []).filter(item => item.status === "pending");
  $("submission-queue-status").textContent = `${pending.length} pending submission${pending.length === 1 ? "" : "s"}.`;
  if (!pending.length) { queue.innerHTML = '<section class="admin-panel"><div class="admin-panel-body">There are no queued submissions right now.</div></section>'; return; }
  pending.forEach(item => {
    const card = document.createElement("section"); card.className = "admin-panel submission-review-card";
    const date = item.createdAt ? new Date(item.createdAt).toLocaleString() : "Unknown date";
    card.innerHTML = `<div class="panel-title">${esc(item.levelName)} — ${Number(item.percent)}%</div><div class="admin-panel-body"><div class="submission-review-meta"><strong>Player:</strong> ${esc(item.player)}<br><strong>Level:</strong> #${Number(item.levelRank)} ${esc(item.levelName)}<br><strong>Submitted:</strong> ${esc(date)}</div><p><strong>Video proof:</strong> <a href="${esc(item.video)}" target="_blank" rel="noopener noreferrer">Open video</a></p>${item.notes ? `<p><strong>Notes:</strong><br>${esc(item.notes).replaceAll("\n","<br>")}</p>` : ""}<div class="admin-actions"><button class="admin-button primary" data-action="approve">APPROVE</button><button class="admin-button danger" data-action="reject">REJECT</button></div></div>`;
    card.querySelector('[data-action="approve"]').addEventListener("click",()=>review(item.id,"approve",card));
    card.querySelector('[data-action="reject"]').addEventListener("click",()=>{ const reason=prompt("Optional rejection reason:") ?? null; if(reason !== null) review(item.id,"reject",card,reason); });
    queue.appendChild(card);
  });
}
async function review(id, action, card, reason="") {
  const buttons = card.querySelectorAll("button"); buttons.forEach(button=>button.disabled=true);
  try {
    const response = await api("/review-submission", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action,reason})});
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.message || `Review failed (${response.status}).`);
    card.remove(); await loadQueue();
  } catch(error) { alert(error.message || "Could not review submission."); buttons.forEach(button=>button.disabled=false); }
}
document.addEventListener("DOMContentLoaded", init);
