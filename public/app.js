const healthStatus = document.querySelector("#health-status");
const branch = document.querySelector("#branch");
const head = document.querySelector("#head");
const worktree = document.querySelector("#worktree");
const law = document.querySelector("#law");
const snapshotCount = document.querySelector("#snapshot-count");
const snapshotList = document.querySelector("#snapshot-list");
const syncButton = document.querySelector("#sync-button");
const workspacePicker = document.querySelector("#workspace-picker");
const removeWorkspaceButton = document.querySelector("#remove-workspace");
const workspaceForm = document.querySelector("#workspace-form");
const workspacePath = document.querySelector("#workspace-path");
const workspaceMessage = document.querySelector("#workspace-message");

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

function renderWorkspaces(workspaces, activeWorkspace) {
  workspacePicker.replaceChildren();
  for (const workspace of workspaces) {
    const option = document.createElement("option");
    option.value = workspace.id;
    option.textContent = `${workspace.name} — ${workspace.path}`;
    workspacePicker.append(option);
  }
  workspacePicker.value = activeWorkspace?.id || "";
  removeWorkspaceButton.disabled = workspaces.length <= 1;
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

    const workspaceState = await readJson("/api/workspaces");
    renderWorkspaces(workspaceState.workspaces, workspaceState.activeWorkspace);
    const state = await readJson("/api/state");
    branch.textContent = state.repository.branch;
    head.textContent = state.repository.head.slice(0, 12);
    worktree.textContent = state.repository.clean ? "Clean" : "Evolution pending";
    law.textContent = state.law;
    renderSnapshots(state.snapshots);
  } catch (error) {
    healthStatus.querySelector("span:last-child").textContent = "Offline";
    snapshotList.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
    workspaceMessage.textContent = error.message;
  }
}

workspacePicker.addEventListener("change", async () => {
  workspaceMessage.textContent = "";
  try {
    await readJson("/api/workspaces/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: workspacePicker.value }),
    });
    await refresh();
  } catch (error) {
    workspaceMessage.textContent = error.message;
  }
});

removeWorkspaceButton.addEventListener("click", async () => {
  const workspaceId = workspacePicker.value;
  if (!workspaceId || !window.confirm("Remove this workspace registration? Repository files will not be deleted.")) {
    return;
  }

  workspaceMessage.textContent = "";
  try {
    const result = await readJson(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    });
    workspaceMessage.textContent =
      `Removed ${result.removedWorkspace.name}; repository files were kept.`;
    await refresh();
  } catch (error) {
    workspaceMessage.textContent = error.message;
  }
});

workspaceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  workspaceMessage.textContent = "";
  try {
    await readJson("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: workspacePath.value.trim() }),
    });
    workspacePath.value = "";
    workspaceMessage.textContent = "Workspace added";
    await refresh();
  } catch (error) {
    workspaceMessage.textContent = error.message;
  }
});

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
