// ---------------------------------------------------------
// Real-Time Web Search Module
// Enables live internet search capabilities for up-to-date info
// ---------------------------------------------------------

let isWebSearchEnabled = false;

function toggleWebSearch() {
  isWebSearchEnabled = !isWebSearchEnabled;
  updateWebSearchUI();
}

function isWebSearchActive() {
  return isWebSearchEnabled;
}

function updateWebSearchUI() {
  const btn = document.getElementById("websearch-btn");
  const icon = document.getElementById("websearch-icon");
  const badge = document.getElementById("websearch-badge");

  if (!btn) return;

  if (isWebSearchEnabled) {
    btn.classList.add("bg-blue-500/15", "text-blue-500", "border-blue-500/30");
    btn.classList.remove("text-on-surface-variant", "dark-text-muted");
    if (icon) icon.classList.add("text-blue-500", "animate-pulse");
    if (badge) {
      badge.textContent = "Web Search ON";
      badge.classList.remove("hidden");
    }
  } else {
    btn.classList.remove("bg-blue-500/15", "text-blue-500", "border-blue-500/30");
    btn.classList.add("text-on-surface-variant", "dark-text-muted");
    if (icon) icon.classList.remove("text-blue-500", "animate-pulse");
    if (badge) {
      badge.classList.add("hidden");
    }
  }
}
