const healthStatus = document.querySelector("#health-status");
const branch = document.querySelector("#branch");
const head = document.querySelector("#head");
const worktree = document.querySelector("#worktree");
const law = document.querySelector("#law");
const snapshotCount = document.querySelector("#snapshot-count");
const snapshotList = document.querySelector("#snapshot-list");
const syncButton = document.querySelector("#sync-button");

async function readJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body;
}

function renderSnapshots(snapshots) {
  snapshotCount.textContent = String(snapshots.length);
  if (!snapshots.length) {
    snapshotList.innerHTML = '<p class="empty">No snapshots yet</p>';
    return;
  }

  snapshotList.innerHTML = snapshots.map((snapshot) =>
    `<a class="snapshot-row" href="/api/snapshots/${encodeURIComponent(snapshot.fileName)}" download>
      <span>${escapeHtml(snapshot.fileName)}</span><span>Download</span>
    </a>`
  ).join("");
}

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}

async function refresh() {
  try {
    const health = await readJson("/api/health");
    healthStatus.querySelector("span:last-child").textContent =
      health.status === "online" ? "System online" : health.status;

    const state = await readJson("/api/state");
    branch.textContent = state.repository.branch;
    head.textContent = state.repository.head.slice(0, 12);
    worktree.textContent = state.repository.clean ? "Clean" : "Evolution pending";
    law.textContent = state.law;
    renderSnapshots(state.snapshots);
  } catch (error) {
    healthStatus.querySelector("span:last-child").textContent = "Offline";
    snapshotList.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  }
}

syncButton.addEventListener("click", async () => {
  syncButton.disabled = true;
  syncButton.textContent = "Executing...";
  try {
    await readJson("/api/sync", { method: "POST" });
    await refresh();
  } catch (error) {
    snapshotList.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
  } finally {
    syncButton.disabled = false;
    syncButton.textContent = "Execute 1% strike";
  }
});

refresh();
