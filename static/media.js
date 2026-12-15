// ---------------------------------------------------------
// Axon AI Creative Media Handler (Context-Aware + Batch up to 7)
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

function openImageLightbox(url) {
  const modal = document.getElementById("axon-image-lightbox");
  const img = document.getElementById("axon-lightbox-img");
  const dlBtn = document.getElementById("axon-lightbox-download");
  const tabBtn = document.getElementById("axon-lightbox-open-tab");
  if (!modal || !img) {
    window.open(url, "_blank", "noopener");
    return;
  }
  img.src = url;
  if (dlBtn) {
    dlBtn.href = url;
    dlBtn.setAttribute("download", "axon-ai-image.png");
  }
  if (tabBtn) {
    tabBtn.href = url;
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
  slotEl.innerHTML = `
    <div class="relative group w-full ${imgBoxH} rounded-2xl overflow-hidden shadow-md">
      <img src="${url}" alt="Generated image"
           onclick="openImageLightbox('${url}')"
           class="w-full h-full object-cover cursor-zoom-in block transition-transform duration-200 group-hover:scale-[1.02]" />
      <a href="${url}" download="axon-ai-image.png"
         onclick="event.stopPropagation()"
         title="Download PNG"
         aria-label="Download PNG"
         class="axon-top-dl-btn">
        <span class="material-symbols-outlined text-[17px]">download</span>
      </a>
    </div>
  `;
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

  const slots = Array.from(contentDiv.querySelectorAll(".axon-media-slot"));
  slots.forEach((slot, idx) => renderFinishedImageIntoSlot(slot, urls[idx], isMulti));
}

function attachActionBarDownloadBtn(wrapper, urls) {
  if (!wrapper || !urls || urls.length === 0) return;
  const actionRow = wrapper.querySelector(".axon-action-row") || wrapper.querySelector(".flex.items-center.gap-1.mt-xs");
  if (!actionRow || actionRow.querySelector(".axon-action-dl-btn")) return;

  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "axon-action-dl-btn flex items-center justify-center p-1 rounded hover:bg-surface-variant dark:hover:bg-surface-container-high text-on-surface-variant dark-text-muted hover:text-primary transition-colors";
  dlBtn.title = urls.length > 1 ? `Download ${urls.length} PNG images` : "Download PNG";
  dlBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">download</span>';
  dlBtn.onclick = () => {
    urls.forEach((u, idx) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = u;
        a.download = urls.length > 1 ? `axon-ai-image-${idx + 1}.png` : "axon-ai-image.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 180);
    });
  };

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

async function _requestSingleImage(prompt, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal && signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const res = await fetch("/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, batch_reset: false }),
        signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.url) {
        return data.url;
      }
      if (attempt === 1) {
        throw new Error(data.error || "Image generation is currently unavailable from the server side.");
      }
    } catch (err) {
      if (err.name === "AbortError" || attempt === 1) throw err;
    }
    await new Promise((r) => setTimeout(r, 700));
  }
}

async function runImageBatchGeneration(rawUserText, promptsList, signal, existingWrapper = null, saveUserTurn = true) {
  const prompts = (Array.isArray(promptsList) ? promptsList : [promptsList])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .slice(0, 7);

  if (prompts.length === 0) return;

  const wrapper = existingWrapper || addBubble("bot", "");
  const slots = renderBatchLoadingCards(wrapper, prompts.length);
  const isMulti = prompts.length > 1;
  const generatedUrls = new Array(prompts.length).fill(null);

  await Promise.allSettled(
    prompts.map(async (p, idx) => {
      try {
        const url = await _requestSingleImage(p, signal);
        generatedUrls[idx] = url;
        if (slots[idx]) {
          renderFinishedImageIntoSlot(slots[idx], url, isMulti);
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

  const validUrls = generatedUrls.filter(Boolean);
  if (validUrls.length === 0) return;

  attachActionBarDownloadBtn(wrapper, validUrls);

  const combinedPrompt = prompts.join(" | ");
  // Store internal context summary (avoid phrases that trick chat models into mimicking text-only image claims)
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
      generated_images: validUrls,
      last_image_prompt: prompts[prompts.length - 1],
    }),
  });

  currentMessages.push({
    role: "assistant",
    content: summaryText,
    image: validUrls[0],
    images: validUrls,
    imagePrompt: prompts[prompts.length - 1],
  });
  saveCurrentChat();

  if (typeof fetchAndDisplaySuggestions === "function") {
    fetchAndDisplaySuggestions(wrapper, `Generated ${validUrls.length} image(s) showing: ${combinedPrompt}`);
  }
}

async function handleStreamedImageDirective(wrapper, rawUserText, fullReply, signal) {
  if (!fullReply) return false;

  // Match [[GENERATE_IMAGES: [...]]] or [[GENERATE_IMAGE: ...]]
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
      saveCurrentChat();
      return true;
    }
  } catch (e) {
    if (e.name === "AbortError") throw e;
    console.warn("Media intent check skipped:", e);
  }
  return false;
}
