// ---------------------------------------------------------
// Axon AI Creative Media Handler (Persistent IndexedDB + Batch up to 10)
// ---------------------------------------------------------

function escapeMediaHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _scrollChatToMedia() {
  if (typeof scrollToBottom === "function") {
    scrollToBottom();
  } else {
    const main = document.getElementById("chat-main");
    if (main) main.scrollTop = main.scrollHeight;
  }
}

function _triggerBlobDownload(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

function _extFromImageSrc(src) {
  if (!src) return "jpg";
  if (src.startsWith("data:")) {
    const mime = ((src.match(/^data:([^;]+);/i) || [])[1] || "").toLowerCase();
    if (mime.includes("png")) return "png";
    if (mime.includes("webp")) return "webp";
    if (mime.includes("gif")) return "gif";
    return "jpg";
  }
  const clean = src.split("?")[0].split("#")[0];
  const m = clean.match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase() : "jpg";
}

async function downloadImageNative(src, baseName = "axon-ai-image") {
  if (!src) return;
  const ext = _extFromImageSrc(src);
  const filename = `${baseName}.${ext}`;

  if (src.startsWith("data:")) {
    try {
      const parts = src.split(",");
      const mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
      const bin = atob(parts[1]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      _triggerBlobDownload(new Blob([arr], { type: mime }), filename);
      return;
    } catch (err) {
      console.warn("Data URL blob download fallback:", err);
    }
  }

  try {
    const resp = await fetch(src);
    if (resp.ok) {
      const blob = await resp.blob();
      _triggerBlobDownload(blob, filename);
      return;
    }
  } catch (err) {
    console.warn("Fetch download fallback:", err);
  }

  const a = document.createElement("a");
  a.href = src;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadAllImagesNative(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  urls.forEach((u, idx) => {
    setTimeout(() => {
      downloadImageNative(u, urls.length > 1 ? `axon-ai-image-${idx + 1}` : "axon-ai-image");
    }, idx * 220);
  });
}

function _openImageInNewTab(src) {
  if (!src) return;
  if (src.startsWith("data:")) {
    try {
      const parts = src.split(",");
      const mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
      const bin = atob(parts[1]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const blob = new Blob([arr], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank", "noopener");
      return;
    } catch (_) {}
  }
  window.open(src, "_blank", "noopener");
}

function openImageLightbox(url) {
  const modal = document.getElementById("axon-image-lightbox");
  const img = document.getElementById("axon-lightbox-img");
  const dlBtn = document.getElementById("axon-lightbox-download");
  const tabBtn = document.getElementById("axon-lightbox-open-tab");
  if (!modal || !img) {
    _openImageInNewTab(url);
    return;
  }
  img.src = url;
  if (dlBtn) {
    dlBtn.href = "#";
    dlBtn.onclick = (e) => {
      e.preventDefault();
      downloadImageNative(url, "axon-ai-image");
    };
  }
  if (tabBtn) {
    tabBtn.href = "#";
    tabBtn.onclick = (e) => {
      e.preventDefault();
      _openImageInNewTab(url);
    };
  }
  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeImageLightbox() {
  const modal = document.getElementById("axon-image-lightbox");
  const img = document.getElementById("axon-lightbox-img");
  if (modal) modal.classList.add("hidden");
  if (img) img.src = "";
  document.body.style.overflow = "";
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const modal = document.getElementById("axon-image-lightbox");
    if (modal && !modal.classList.contains("hidden")) {
      closeImageLightbox();
    }
  }
});

function appendDownloadAllCard(rowEl, urls) {
  if (!rowEl || !Array.isArray(urls) || urls.length < 2) return;
  const existing = rowEl.querySelector(".axon-download-all-slot");
  if (existing) existing.remove();

  const card = document.createElement("button");
  card.type = "button";
  card.className = "axon-download-all-slot axon-media-card flex flex-col items-center justify-center gap-2 h-[195px] rounded-2xl cursor-pointer hover:opacity-95 active:scale-[0.98] transition-all text-center px-3";
  card.title = `Download all ${urls.length} images`;
  card.innerHTML = `
    <div class="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-md">
      <span class="material-symbols-outlined text-[22px]">download_for_offline</span>
    </div>
    <div class="text-xs font-bold text-primary dark:text-purple-200 leading-tight">Download All</div>
    <div class="text-[11px] text-on-surface-variant dark-text-muted">${urls.length} images</div>
  `;
  card.addEventListener("click", () => downloadAllImagesNative(urls));
  rowEl.appendChild(card);
}

function renderBatchLoadingCards(wrapper, count) {
  const contentDiv = wrapper.querySelector(".msg-content");
  if (!contentDiv) return [];

  const isMulti = count > 1;
  const wrapClass = isMulti ? "axon-media-row" : "w-full max-w-[340px]";
  const imgBoxH = isMulti ? "195px" : "240px";

  let html = `<div class="${wrapClass}">`;
  for (let i = 0; i < count; i++) {
    html += `
      <div class="axon-media-slot axon-media-card is-loading w-full">
        <div class="axon-visual-box" style="height: ${imgBoxH}; min-height: ${imgBoxH};">
          <div class="w-11 h-11 rounded-full bg-primary/15 dark:bg-purple-400/15 flex items-center justify-center mb-2.5">
            <span class="material-symbols-outlined text-[24px] text-primary dark:text-purple-300">image</span>
          </div>
          <div class="text-sm font-semibold axon-shimmer-text">Creating your image...</div>
        </div>
      </div>
    `;
  }
  html += `</div>`;
  contentDiv.innerHTML = html;
  requestAnimationFrame(_scrollChatToMedia);
  return Array.from(contentDiv.querySelectorAll(".axon-media-slot"));
}

function renderFinishedImageIntoSlot(slotEl, url, isMulti = false) {
  slotEl.classList.remove("is-loading", "axon-media-card");
  slotEl.classList.add("axon-image-clean");
  const imgBoxH = isMulti ? "h-[195px]" : "h-[240px]";

  const box = document.createElement("div");
  box.className = `relative group w-full ${imgBoxH} rounded-2xl overflow-hidden shadow-md`;

  const img = document.createElement("img");
  img.src = url;
  img.alt = "Generated image";
  img.className = "w-full h-full object-cover cursor-zoom-in block transition-transform duration-200 group-hover:scale-[1.02]";
  img.addEventListener("click", () => openImageLightbox(url));

  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.title = "Download image";
  dlBtn.setAttribute("aria-label", "Download image");
  dlBtn.className = "axon-top-dl-btn";
  dlBtn.innerHTML = '<span class="material-symbols-outlined text-[17px]">download</span>';
  dlBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    downloadImageNative(url, "axon-ai-image");
  });

  box.appendChild(img);
  box.appendChild(dlBtn);
  slotEl.innerHTML = "";
  slotEl.appendChild(box);
}

function renderFinishedImageCard(contentDiv, urlOrUrls) {
  const urls = Array.isArray(urlOrUrls) ? urlOrUrls : [urlOrUrls];
  const isMulti = urls.length > 1;
  const wrapClass = isMulti ? "axon-media-row" : "w-full max-w-[340px]";

  let html = `<div class="${wrapClass}">`;
  for (let i = 0; i < urls.length; i++) {
    html += `<div class="axon-media-slot w-full"></div>`;
  }
  html += `</div>`;
  contentDiv.innerHTML = html;

  const rowEl = contentDiv.querySelector(".axon-media-row");
  const slots = Array.from(contentDiv.querySelectorAll(".axon-media-slot"));
  slots.forEach((slot, idx) => renderFinishedImageIntoSlot(slot, urls[idx], isMulti));
  if (isMulti && rowEl) {
    appendDownloadAllCard(rowEl, urls);
  }
}

function attachActionBarDownloadBtn(wrapper, urls) {
  if (!wrapper || !urls || urls.length === 0) return;
  const actionRow = wrapper.querySelector(".axon-action-row") || wrapper.querySelector(".flex.items-center.gap-1.mt-xs");
  if (!actionRow || actionRow.querySelector(".axon-action-dl-btn")) return;

  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "axon-action-dl-btn flex items-center justify-center p-1 rounded hover:bg-surface-variant dark:hover:bg-surface-container-high text-on-surface-variant dark-text-muted hover:text-primary transition-colors";
  dlBtn.title = urls.length > 1 ? `Download all ${urls.length} images` : "Download image";
  dlBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">download</span>';
  dlBtn.onclick = () => downloadAllImagesNative(urls);

  const regenBtn = actionRow.querySelector(".regenerate-btn");
  if (regenBtn) {
    actionRow.insertBefore(dlBtn, regenBtn);
  } else {
    actionRow.appendChild(dlBtn);
  }
}

function renderSlotError(slotEl, msg) {
  slotEl.classList.remove("is-loading");
  slotEl.innerHTML = `
    <div class="p-4 text-xs text-on-surface-variant dark-text-muted flex items-center gap-2">
      <span class="material-symbols-outlined text-[18px] text-red-500">error</span>
      <span>${escapeMediaHtml(msg)}</span>
    </div>
  `;
}

function _getLastImagePromptFromHistory() {
  if (typeof currentMessages === "undefined" || !Array.isArray(currentMessages)) return "";
  for (let i = currentMessages.length - 1; i >= 0; i--) {
    if (currentMessages[i] && currentMessages[i].imagePrompt) {
      return currentMessages[i].imagePrompt;
    }
  }
  return "";
}

function _getRecentHistoryForRouter() {
  if (typeof currentMessages === "undefined" || !Array.isArray(currentMessages)) return [];
  return currentMessages.slice(-6).map((m) => ({
    role: m.role === "user" ? "user" : "assistant",
    content: m.content || "",
    imagePrompt: m.imagePrompt || "",
  }));
}

async function _requestSingleImage(prompt, signal, staggerMs = 0) {
  if (staggerMs > 0) {
    await new Promise((r) => setTimeout(r, staggerMs));
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal && signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const res = await fetch("/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, batch_reset: false }),
        signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && (data.data_url || data.url)) {
        return {
          url: data.url || data.data_url,
          persistentSrc: data.data_url || data.url,
        };
      }
      if (attempt === 2) {
        throw new Error(data.error || "Image generation is currently unavailable from the server side.");
      }
    } catch (err) {
      if (err.name === "AbortError" || attempt === 2) throw err;
    }
    await new Promise((r) => setTimeout(r, 800 + attempt * 400));
  }
}

async function runImageBatchGeneration(rawUserText, promptsList, signal, existingWrapper = null, saveUserTurn = true) {
  const prompts = (Array.isArray(promptsList) ? promptsList : [promptsList])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .slice(0, 10);

  if (prompts.length === 0) return;

  const wrapper = existingWrapper || addBubble("bot", "");
  const slots = renderBatchLoadingCards(wrapper, prompts.length);
  const isMulti = prompts.length > 1;
  const generatedResults = new Array(prompts.length).fill(null);

  await Promise.allSettled(
    prompts.map(async (p, idx) => {
      try {
        const resObj = await _requestSingleImage(p, signal, idx * 120);
        generatedResults[idx] = resObj;
        if (slots[idx]) {
          renderFinishedImageIntoSlot(slots[idx], resObj.persistentSrc, isMulti);
        }
      } catch (err) {
        const msg =
          err.name === "AbortError"
            ? "Generation stopped."
            : err.message || "Image generation is currently unavailable from the server side.";
        if (slots[idx]) renderSlotError(slots[idx], msg);
      }
    })
  );

  const validResults = generatedResults.filter(Boolean);
  if (validResults.length === 0) return;

  const persistentSrcs = validResults.map((r) => r.persistentSrc);
  const serverUrls = validResults.map((r) => r.url);

  if (validResults.length >= 2) {
    const rowEl = wrapper.querySelector(".axon-media-row");
    if (rowEl) appendDownloadAllCard(rowEl, persistentSrcs);
  }
  attachActionBarDownloadBtn(wrapper, persistentSrcs);

  const combinedPrompt = prompts.join(" | ");
  const summaryText = `[Image generated and displayed to user for prompt: "${combinedPrompt}"]`;
  wrapper.dataset.fullText = summaryText;

  if (saveUserTurn) {
    await fetch("/save-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "user", content: rawUserText }),
    });
  }
  await fetch("/save-message", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      role: "assistant",
      content: summaryText,
      generated_images: serverUrls,
      last_image_prompt: prompts[prompts.length - 1],
    }),
  });

  currentMessages.push({
    role: "assistant",
    content: summaryText,
    image: persistentSrcs[0],
    images: persistentSrcs,
    imagePrompt: prompts[prompts.length - 1],
  });
  await saveCurrentChat();

  if (typeof fetchAndDisplaySuggestions === "function") {
    fetchAndDisplaySuggestions(wrapper, `Generated ${validResults.length} image(s) showing: ${combinedPrompt}`);
  }
}

async function handleStreamedImageDirective(wrapper, rawUserText, fullReply, signal) {
  if (!fullReply) return false;

  const multiMatch = fullReply.match(/\[\[GENERATE_IMAGES:\s*(\[[\s\S]*?\])\s*\]\]/i);
  if (multiMatch) {
    try {
      const arr = JSON.parse(multiMatch[1]);
      if (Array.isArray(arr) && arr.length > 0) {
        await runImageBatchGeneration(rawUserText, arr, signal, wrapper, false);
        return true;
      }
    } catch (_) {}
  }

  const singleMatch = fullReply.match(/\[\[GENERATE_IMAGE:\s*([^\]]+?)\s*\]\]/i);
  if (singleMatch && singleMatch[1]) {
    await runImageBatchGeneration(rawUserText, [singleMatch[1].trim()], signal, wrapper, false);
    return true;
  }

  return false;
}

async function detectAndHandleMedia(text, currentModelId, signal) {
  try {
    const lastImgPrompt = _getLastImagePromptFromHistory();
    const recentHistory = _getRecentHistoryForRouter();
    const res = await fetch("/detect-media-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        last_image_prompt: lastImgPrompt,
        recent_history: recentHistory,
      }),
      signal,
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));

    if (data.media_type === "image") {
      removeTypingIndicator();
      const prompts =
        Array.isArray(data.prompts) && data.prompts.length > 0
          ? data.prompts
          : [data.prompt || text];
      await runImageBatchGeneration(text, prompts, signal);
      return true;
    }

    if (data.media_type === "unavailable") {
      removeTypingIndicator();
      const kind = data.unavailable_kind || "This feature";
      const msg = `${kind} is currently unavailable from the server side. Please try again later.`;
      const wrapper = addBubble("bot", "");
      updateBotBubble(wrapper, msg);
      await fetch("/save-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "user", content: text }),
      });
      await fetch("/save-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "assistant", content: msg }),
      });
      currentMessages.push({ role: "assistant", content: msg });
      await saveCurrentChat();
      return true;
    }
  } catch (e) {
    if (e.name === "AbortError") throw e;
    console.warn("Media intent check skipped:", e);
  }
  return false;
}
