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
        <div class="px-3.5 py-2 text-xs opacity-0 select-none">Save</div>
      </div>
    `;
  }
  html += `</div>`;
  contentDiv.innerHTML = html;
  // Scroll once when the row appears (no repeated jumps per image)
  requestAnimationFrame(_scrollChatToMedia);
  return Array.from(contentDiv.querySelectorAll(".axon-media-slot"));
}

function renderFinishedImageIntoSlot(slotEl, url, isMulti = false) {
  slotEl.classList.remove("is-loading");
  const imgBoxH = isMulti ? "h-[195px]" : "h-[240px]";
  slotEl.innerHTML = `
    <a href="${url}" target="_blank" rel="noopener" class="block">
      <img src="${url}" alt="Generated image" class="w-full ${imgBoxH} object-cover rounded-t-2xl cursor-zoom-in block" />
    </a>
    <div class="flex items-center justify-end px-3.5 py-2 text-xs text-on-surface-variant dark-text-muted">
      <a href="${url}" download class="inline-flex items-center gap-1 text-primary dark:text-purple-300 font-semibold hover:underline">
        <span class="material-symbols-outlined text-[16px]">download</span>
        <span>Save</span>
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
    html += `<div class="axon-media-slot axon-media-card w-full"></div>`;
  }
  html += `</div>`;
  contentDiv.innerHTML = html;

  const slots = Array.from(contentDiv.querySelectorAll(".axon-media-slot"));
  slots.forEach((slot, idx) => renderFinishedImageIntoSlot(slot, urls[idx], isMulti));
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

async function runImageBatchGeneration(rawUserText, promptsList, signal) {
  const prompts = (Array.isArray(promptsList) ? promptsList : [promptsList])
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .slice(0, 7);

  if (prompts.length === 0) return;

  const wrapper = addBubble("bot", "");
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

  const combinedPrompt = prompts.join(" | ");
  const summaryText =
    validUrls.length > 1
      ? `I created ${validUrls.length} images for: "${combinedPrompt}".`
      : `I created an image for: "${prompts[0]}".`;
  wrapper.dataset.fullText = summaryText;

  await fetch("/save-message", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "user", content: rawUserText }),
  });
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

async function detectAndHandleMedia(text, currentModelId, signal) {
  try {
    const lastImgPrompt = _getLastImagePromptFromHistory();
    const res = await fetch("/detect-media-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        last_image_prompt: lastImgPrompt,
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
