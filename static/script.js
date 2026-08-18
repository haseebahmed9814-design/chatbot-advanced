// ---------------------------------------------------------
// State
// ---------------------------------------------------------
let currentMessages = [];      // {role, content} for the active chat
let currentChatId = null;      // id of the active chat in history
let activeController = null;   // AbortController for the in-flight request

// ---------------------------------------------------------
// Theme (dark / light) — persisted in localStorage
// ---------------------------------------------------------
function applyTheme(theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  localStorage.setItem("axon-theme", theme);
}

function toggleTheme() {
  const isDark = document.documentElement.classList.contains("dark");
  applyTheme(isDark ? "light" : "dark");
}

/**
 * Robust copy helper that works across all devices (Mobile/Desktop)
 * and protocols (HTTPS, localhost, and HTTP local network IPs e.g. 192.168.x.x).
 */
async function copyToClipboard(text) {
  if (!text) return false;
  
  // 1. Try modern Clipboard API (works on HTTPS & localhost)
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn("navigator.clipboard.writeText failed, using fallback...", err);
    }
  }

  // 2. Fallback for HTTP / Mobile IP addresses / WebViews
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    // For iOS Safari selection
    if (navigator.userAgent.match(/ipad|iphone/i)) {
      const range = document.createRange();
      range.selectNodeContents(textArea);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
      textArea.setSelectionRange(0, 999999);
    }

    const successful = document.execCommand("copy");
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error("Fallback copy failed:", err);
    return false;
  }
}

(function initTheme() {
  const saved = localStorage.getItem("axon-theme");
  if (saved) {
    applyTheme(saved);
  } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
    applyTheme("dark");
  }
})();

// ---------------------------------------------------------
// Sidebar drawer (mobile)
// ---------------------------------------------------------
let sidebarOpen = window.innerWidth >= 768;
let currentSidebarWidth = 260; // Default width
const SNAP_THRESHOLD = 150;
const MAX_WIDTH = 500;
const MIN_WIDTH = 200;

function openSidebar() {
  sidebarOpen = true;
  const drawer = document.getElementById("sidebar-drawer");
  const overlay = document.getElementById("sidebar-overlay");
  const toggleBtn = document.getElementById("sidebar-toggle-btn");
  const resizer = document.getElementById("sidebar-resizer");
  
  // Mobile
  drawer.classList.remove("-translate-x-full");
  if(overlay) overlay.classList.remove("hidden");
  
  // Desktop
  if (currentSidebarWidth < MIN_WIDTH) currentSidebarWidth = 260;
  drawer.classList.remove("!p-0");
  drawer.style.setProperty("--sidebar-w", currentSidebarWidth + "px");
  if(resizer) resizer.style.display = "";
  
  if(toggleBtn) {
    toggleBtn.innerHTML = '<span class="material-symbols-outlined text-[24px]">left_panel_close</span>';
  }
}

function closeSidebar() {
  sidebarOpen = false;
  const drawer = document.getElementById("sidebar-drawer");
  const overlay = document.getElementById("sidebar-overlay");
  const toggleBtn = document.getElementById("sidebar-toggle-btn");
  const resizer = document.getElementById("sidebar-resizer");
  
  // Mobile
  drawer.classList.add("-translate-x-full");
  if(overlay) overlay.classList.add("hidden");
  
  // Desktop
  drawer.classList.add("!p-0");
  drawer.style.setProperty("--sidebar-w", "0px");
  if(resizer) resizer.style.display = "none";
  
  if(toggleBtn) {
    toggleBtn.innerHTML = '<span class="material-symbols-outlined text-[24px]">menu</span>';
  }
}

function toggleSidebar() {
  if (sidebarOpen) {
    closeSidebar();
  } else {
    openSidebar();
  }
}

// Resizer logic
document.addEventListener("DOMContentLoaded", () => {
  const resizer = document.getElementById("sidebar-resizer");
  const drawer = document.getElementById("sidebar-drawer");
  let isResizing = false;

  if (resizer) {
    resizer.addEventListener("mousedown", (e) => {
      isResizing = true;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      // Temporarily disable transition during drag for responsiveness
      drawer.style.transition = "none";
    });

    document.addEventListener("mousemove", (e) => {
      if (!isResizing) return;
      
      let newWidth = e.clientX;
      if (newWidth > MAX_WIDTH) newWidth = MAX_WIDTH;
      
      if (newWidth < SNAP_THRESHOLD) {
        // Snap closed visually during drag
        drawer.classList.add("!p-0");
        drawer.style.setProperty("--sidebar-w", "0px");
      } else {
        drawer.classList.remove("!p-0");
        if (newWidth < MIN_WIDTH) newWidth = MIN_WIDTH;
        drawer.style.setProperty("--sidebar-w", newWidth + "px");
      }
    });

    document.addEventListener("mouseup", (e) => {
      if (!isResizing) return;
      isResizing = false;
      document.body.style.cursor = "default";
      document.body.style.userSelect = "auto";
      drawer.style.transition = ""; // Restore CSS transition
      
      let finalWidth = e.clientX;
      if (finalWidth < SNAP_THRESHOLD) {
        closeSidebar();
      } else {
        currentSidebarWidth = Math.min(Math.max(finalWidth, MIN_WIDTH), MAX_WIDTH);
        sidebarOpen = true;
        openSidebar(); 
      }
    });
  }
});

// ---------------------------------------------------------
// Textarea auto-expand + Enter-to-send
// ---------------------------------------------------------
function autoExpand(el) {
  el.style.height = "auto";
  el.style.height = el.scrollHeight + "px";
}

function handleKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function useSuggestion(text) {
  document.getElementById("user-input").value = text;
  sendMessage();
}

// ---------------------------------------------------------
// Message rendering
// ---------------------------------------------------------
function stripMemoryTags(text) {
  if (!text) return "";
  let clean = String(text);
  clean = clean.replace(/<(auto_memory|save_memory|delete_memory|clear_memory)[\s\S]*?(?:<\/\1>|$)/gi, "");
  clean = clean.replace(/<(auto_memory|save_memory|delete_memory|clear_memory)[^>]*$/gi, "");
  return clean.trim();
}

function showThread() {
  document.getElementById("empty-state").classList.add("hidden");
  document.getElementById("message-thread").classList.remove("hidden");
}

function updateBotBubble(wrapper, text, isHistory = false) {
  wrapper.dataset.fullText = text;
  const bubble = wrapper.querySelector('.msg-content');
  if (!bubble) return;
  
  let processedText = text;
  let memoryBadgesHtml = '';

  if (typeof extractAutoMemory === 'function') {
    const memoryResult = extractAutoMemory(text, isHistory);
    processedText = memoryResult.processedText || text;
    
    if (memoryResult.memoryActions && memoryResult.memoryActions.length > 0) {
      let actionsToRender = memoryResult.memoryActions;
      if (actionsToRender.includes('saved') && actionsToRender.includes('deleted')) {
        actionsToRender = ['updated']; 
      }

      actionsToRender.forEach(action => {
        let icon = 'psychology';
        let label = 'Memory Updated';
        let colorClass = 'text-primary bg-primary/10 border-primary/20';
        
        if (action === 'deleted') {
          icon = 'delete';
          label = 'Memory Deleted';
          colorClass = 'text-orange-500 bg-orange-500/10 border-orange-500/20 dark:text-orange-400';
        } else if (action === 'cleared') {
          icon = 'mop';
          label = 'Memory Cleared';
          colorClass = 'text-red-500 bg-red-500/10 border-red-500/20 dark:text-red-400';
        }
        
        memoryBadgesHtml += `
          <div class="inline-flex items-center gap-1 px-2 py-1 mb-2 mr-2 rounded border text-xs font-medium ${colorClass}">
            <span class="material-symbols-outlined text-[14px]">${icon}</span> ${label}
          </div>
        `;
      });
      memoryBadgesHtml = `<div class="flex flex-wrap">${memoryBadgesHtml}</div>`;
    }
  }

  let thinkingHtml = '';
  const thinkStart = processedText.indexOf('<think>');
  if (thinkStart !== -1) {
    const thinkEnd = processedText.indexOf('</think>', thinkStart);
    let thinkingText = '';
    if (thinkEnd !== -1) {
      thinkingText = processedText.substring(thinkStart + 7, thinkEnd).trim();
      processedText = processedText.substring(0, thinkStart) + processedText.substring(thinkEnd + 8).trim();
    } else {
      thinkingText = processedText.substring(thinkStart + 7).trim();
      processedText = processedText.substring(0, thinkStart).trim();
    }
    
    if (thinkingText || thinkEnd === -1) {
      const isOpen = thinkEnd === -1 ? 'open' : '';
      thinkingHtml = `
        <details ${isOpen} class="mb-sm border border-outline-variant/30 dark-border rounded-lg bg-surface-container-lowest dark-surface overflow-hidden">
          <summary class="cursor-pointer px-sm py-xs text-xs font-medium text-on-surface-variant/70 hover:text-on-surface-variant dark-text-muted hover:text-on-surface dark-hover select-none flex items-center gap-1 transition-colors">
            <span class="material-symbols-outlined text-[16px]">psychology</span> Thought Process
          </summary>
          <div class="px-sm pb-sm pt-xs text-xs text-on-surface-variant/80 dark-text-muted border-t border-outline-variant/30 dark-border whitespace-pre-wrap font-mono thought-content">
            ${window.marked ? marked.parse(thinkingText) : thinkingText}
          </div>
        </details>
      `;
    }
  }

  const mainHtml = window.marked ? marked.parse(processedText) : processedText;
  bubble.innerHTML = memoryBadgesHtml + thinkingHtml + mainHtml;
  
  wrapCodeBlocks(bubble);
  document.getElementById("chat-main").scrollTop = document.getElementById("chat-main").scrollHeight;
}

function addBubble(role, text, imageUrl = null, isHistory = false) {
  const thread = document.getElementById("message-thread");
  const wrapper = document.createElement("div");
  wrapper.className = "flex items-start gap-sm bubble-in w-full min-w-0 " + (role === "user" ? "flex-row-reverse self-end" : "self-start");

  const avatar = document.createElement("div");
  avatar.className = "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 " +
    (role === "user" ? "bg-surface-variant dark-surface text-on-surface-variant dark-text" : "bg-surface-container-highest dark-surface text-primary");
  avatar.innerHTML = role === "user"
    ? '<span class="material-symbols-outlined text-[20px]">account_circle</span>'
    : '<span class="material-symbols-outlined text-[18px]">smart_toy</span>';

  const column = document.createElement("div");
  column.className = "flex flex-col gap-2 min-w-0 " + (role === "user" ? "items-end max-w-[75%]" : "items-start max-w-[85%]");


  if (role === "user") {
    if (imageUrl) {
      const img = document.createElement("img");
      img.src = imageUrl;
      img.className = "w-28 h-28 md:w-36 md:h-36 object-cover rounded-xl shadow-sm border border-outline-variant/30 cursor-pointer hover:opacity-95 transition-opacity mb-1";
      img.title = "Click to view full image";
      img.onclick = () => {
        const win = window.open();
        if (win) win.document.write(`<img src="${imageUrl}" style="max-width:100%;height:auto;margin:auto;display:block;">`);
      };
      column.appendChild(img);
    }
    if (text) {
      const textBubble = document.createElement("div");
      textBubble.className = "px-md py-sm rounded-lg text-sm bg-primary text-on-primary rounded-tr-sm whitespace-pre-wrap";
      textBubble.textContent = text;
      column.appendChild(textBubble);
    }
  } else {
    wrapper.dataset.fullText = text;
    const bubble = document.createElement("div");
    bubble.className = "text-sm dark-text msg-content w-full";
    column.appendChild(bubble);
  }

  if (role === "bot") {
    // Remove regenerate button from any previous bot message (only the latest should have it)
    document.querySelectorAll(".regenerate-btn").forEach(btn => btn.remove());

    const actionRow = document.createElement("div");
    actionRow.className = "flex items-center gap-1 mt-xs";

    const ttsBtn = document.createElement("button");
    ttsBtn.className = "flex items-center justify-center p-1 rounded hover:bg-surface-variant dark:hover:bg-surface-container-high text-on-surface-variant dark-text-muted hover:text-primary transition-colors";
    ttsBtn.title = "Read aloud";
    ttsBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">volume_up</span>';
    ttsBtn.onclick = () => {
      const currentText = wrapper.dataset.fullText || text;
      if (typeof toggleReadAloud === 'function') {
        toggleReadAloud(currentText, ttsBtn);
      }
    };
    actionRow.appendChild(ttsBtn);

    const copyMsgBtn = document.createElement("button");
    copyMsgBtn.className = "flex items-center justify-center p-1 rounded hover:bg-surface-variant dark:hover:bg-surface-container-high text-on-surface-variant dark-text-muted hover:text-primary transition-colors";
    copyMsgBtn.title = "Copy response";
    copyMsgBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">content_copy</span>';
    copyMsgBtn.onclick = async () => {
      const currentText = wrapper.dataset.fullText || text;
      const ok = await copyToClipboard(currentText);
      if (ok) {
        copyMsgBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">check</span>';
        setTimeout(() => {
          copyMsgBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">content_copy</span>';
        }, 1500);
      }
    };
    actionRow.appendChild(copyMsgBtn);

    const regenBtn = document.createElement("button");
    regenBtn.className = "regenerate-btn flex items-center justify-center p-1 rounded hover:bg-surface-variant dark:hover:bg-surface-container-high text-on-surface-variant dark-text-muted hover:text-primary transition-colors";
    regenBtn.title = "Regenerate response";
    regenBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">refresh</span>';
    regenBtn.onclick = regenerateLastResponse;
    actionRow.appendChild(regenBtn);

    column.appendChild(actionRow);
  }

  wrapper.appendChild(avatar);
  wrapper.appendChild(column);
  thread.appendChild(wrapper);

  if (role === "bot") {
    updateBotBubble(wrapper, text, isHistory);
  }

  document.getElementById("chat-main").scrollTop = document.getElementById("chat-main").scrollHeight;
  return wrapper;
}

// Wrap each <pre><code> in a header (language label) + floating sticky copy button track
function wrapCodeBlocks(container) {
  container.querySelectorAll("pre").forEach(pre => {
    // Avoid double wrapping if already wrapped
    if (pre.parentNode && pre.parentNode.classList.contains("code-block-wrapper")) {
      return;
    }

    const codeEl = pre.querySelector("code");
    if (codeEl && window.hljs) {
      hljs.highlightElement(codeEl);
    }

    // Detect language from the <code class="language-xxx"> that marked.js adds
    let lang = "code";
    if (codeEl && codeEl.className) {
      const match = codeEl.className.match(/language-(\w+)/);
      if (match) lang = match[1];
    }

    const wrapperDiv = document.createElement("div");
    wrapperDiv.className = "code-block-wrapper";
    pre.parentNode.insertBefore(wrapperDiv, pre);

    const header = document.createElement("div");
    header.className = "code-block-header";

    const langSpan = document.createElement("span");
    langSpan.className = "code-lang-label";
    langSpan.innerHTML = `<span class="material-symbols-outlined text-[15px] align-middle mr-1">code</span>${lang}`;
    header.appendChild(langSpan);

    const copyBtn = document.createElement("button");
    copyBtn.className = "code-copy-btn";
    copyBtn.title = "Copy code";
    copyBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">content_copy</span>';

    copyBtn.onclick = async (e) => {
      e.stopPropagation();
      const codeText = codeEl ? codeEl.innerText : pre.innerText;
      const ok = await copyToClipboard(codeText);
      if (ok) {
        copyBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">check</span>';
        copyBtn.classList.add("copied");
        setTimeout(() => {
          copyBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">content_copy</span>';
          copyBtn.classList.remove("copied");
        }, 2000);
      }
    };

    const stickyTrack = document.createElement("div");
    stickyTrack.className = "code-sticky-track";
    stickyTrack.appendChild(copyBtn);

    wrapperDiv.appendChild(header);
    wrapperDiv.appendChild(stickyTrack);
    wrapperDiv.appendChild(pre);
  });
}

function addTypingIndicator() {
  const thread = document.getElementById("message-thread");
  const wrapper = document.createElement("div");
  wrapper.id = "typing-indicator";
  wrapper.className = "flex items-start gap-sm self-start bubble-in";
  wrapper.innerHTML = `
    <div class="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-surface-container-highest dark-surface text-primary">
      <span class="material-symbols-outlined text-[18px]">smart_toy</span>
    </div>
    <div class="px-md py-sm rounded-lg bg-surface-container-highest dark-surface rounded-tl-sm flex gap-1 items-center">
      <span class="typing-dot w-1.5 h-1.5 bg-on-surface-variant rounded-full"></span>
      <span class="typing-dot w-1.5 h-1.5 bg-on-surface-variant rounded-full"></span>
      <span class="typing-dot w-1.5 h-1.5 bg-on-surface-variant rounded-full"></span>
    </div>`;
  thread.appendChild(wrapper);
  document.getElementById("chat-main").scrollTop = document.getElementById("chat-main").scrollHeight;
}

function removeTypingIndicator() {
  const el = document.getElementById("typing-indicator");
  if (el) el.remove();
}

function showError(message) {
  const thread = document.getElementById("message-thread");
  const el = document.createElement("div");
  el.className = "self-center text-xs text-red-500 bg-red-50 dark:bg-red-950/40 px-md py-sm rounded-lg bubble-in";
  el.textContent = "⚠️ " + message;
  thread.appendChild(el);
  document.getElementById("chat-main").scrollTop = document.getElementById("chat-main").scrollHeight;
}

function toggleAttachMenu(e) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  const menu = document.getElementById("attach-menu");
  if (menu) menu.classList.toggle("hidden");
}

function toggleModelMenu(e) {
  if (e) {
    e.stopPropagation();
    e.preventDefault();
  }
  const menu = document.getElementById("model-menu");
  if (menu) menu.classList.toggle("hidden");
}

function selectModel(modelId, modelName) {
  currentModel = modelId;
  document.getElementById("current-model-label").textContent = modelName;
  localStorage.setItem("axon-model-id", modelId);
  localStorage.setItem("axon-model-name", modelName);
  const menu = document.getElementById("model-menu");
  if (menu) menu.classList.add("hidden");
}

// Close dropdowns on outside click
document.addEventListener("click", (e) => {
  const attachMenu = document.getElementById("attach-menu");
  const attachBtn = document.querySelector('button[onclick*="toggleAttachMenu"]');
  if (attachMenu && !attachMenu.classList.contains("hidden") && !attachMenu.contains(e.target) && (!attachBtn || !attachBtn.contains(e.target))) {
    attachMenu.classList.add("hidden");
  }

  const modelMenu = document.getElementById("model-menu");
  const modelBtn = document.getElementById("model-selector-btn");
  if (modelMenu && !modelMenu.classList.contains("hidden") && !modelMenu.contains(e.target) && (!modelBtn || !modelBtn.contains(e.target))) {
    modelMenu.classList.add("hidden");
  }
  
  // Close any open history dropdowns
  document.querySelectorAll(".history-dropdown-menu").forEach(menu => {
    if (!menu.classList.contains("hidden")) {
      const btn = menu.previousElementSibling;
      if (!menu.contains(e.target) && btn && !btn.contains(e.target)) {
        menu.classList.add("hidden");
      }
    }
  });
});

// ---------------------------------------------------------
// Sending messages to the Flask backend
// ---------------------------------------------------------
let currentImageBase64 = null;
let currentModel = localStorage.getItem("axon-model-id") || 'qwen/qwen3.6-27b';

// Auto-sanitize legacy deprecated model IDs (e.g. llama-3.3-70b-versatile) from user's localStorage
if (currentModel.includes('llama')) {
  currentModel = 'qwen/qwen3.6-27b';
  localStorage.setItem("axon-model-id", 'qwen/qwen3.6-27b');
  localStorage.setItem("axon-model-name", 'Qwen 3.6 27B');
}

document.addEventListener("DOMContentLoaded", () => {
  let savedModelName = localStorage.getItem("axon-model-name") || 'Qwen 3.6 27B';
  if (savedModelName.includes('Llama')) {
    savedModelName = 'Qwen 3.6 27B';
    localStorage.setItem("axon-model-name", 'Qwen 3.6 27B');
  }
  const label = document.getElementById("current-model-label");
  if (label) label.textContent = savedModelName;
});

/**
 * Fast Golden HD Image Engine:
 * Optimizes image dimensions to 1400px with 0.90 HD quality.
 * Reduces payload to ~180KB for lightning-fast network transfer (<0.1s)
 * and ultra-fast Groq API vision analysis while maintaining 100% sharp text & details.
 */
function compressImageIfNeeded(file, maxDimension = 1400, quality = 0.90) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, width, height);

        // Always export as clean standard JPEG for 100% AI Vision API compliance
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.onerror = (err) => reject(err);
      img.src = event.target.result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

async function handleImageSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    currentImageBase64 = await compressImageIfNeeded(file);
    document.getElementById("image-preview-img").src = currentImageBase64;
    document.getElementById("image-preview-container").classList.remove("hidden");
    
    const menu = document.getElementById("attach-menu");
    if (menu) menu.classList.add("hidden");
  } catch (err) {
    console.error("Failed to process image", err);
    showError("Could not process selected image file.");
  }
}

function removeImage() {
  currentImageBase64 = null;
  document.getElementById("image-upload").value = "";
  document.getElementById("image-preview-container").classList.add("hidden");
}

// ---------------------------------------------------------
// Voice Input Logic
// ---------------------------------------------------------
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

async function toggleRecording() {
  const micBtn = document.getElementById("mic-btn");
  const micIcon = document.getElementById("mic-icon");
  const inputWrapper = document.getElementById("input-wrapper");
  const recordingWave = document.getElementById("recording-wave");

  if (isRecording) {
    // Stop recording
    mediaRecorder.stop();
    micBtn.classList.remove("recording-pulse");
    micIcon.innerText = "mic";
    inputWrapper.classList.remove("recording-glow");
    recordingWave.classList.add("hidden");
    isRecording = false;
  } else {
    // Start recording
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      audioChunks = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        
        // Show loading state
        micIcon.innerText = "hourglass_empty";
        micIcon.classList.add("animate-spin");
        
        const formData = new FormData();
        formData.append('audio', audioBlob, 'recording.webm');

        try {
          const res = await fetch("/transcribe", {
            method: "POST",
            body: formData
          });
          const data = await res.json();
          if (data.text) {
            const input = document.getElementById("user-input");
            input.value = (input.value + " " + data.text).trim();
            autoExpand(input);
          } else if (data.error) {
            alert("Transcription Error: " + data.error);
          }
        } catch (err) {
          console.error("Transcription failed", err);
        } finally {
          // BUG 8 FIX: Always reset UI and release mic tracks,
          // even if transcription fetch threw an exception.
          micIcon.innerText = "mic";
          micIcon.classList.remove("animate-spin");
          stream.getTracks().forEach(track => track.stop());
        }
      };

      mediaRecorder.start();
      micBtn.classList.add("recording-pulse");
      micIcon.innerText = "stop";
      inputWrapper.classList.add("recording-glow");
      recordingWave.classList.remove("hidden");
      isRecording = true;
    } catch (err) {
      console.error("Mic permission denied", err);
      alert("Please allow microphone access to use voice input.");
    }
  }
}

// ---------------------------------------------------------
// Follow-up Suggestions Generator
// ---------------------------------------------------------
function sendSuggestionMessage(text) {
  const input = document.getElementById("user-input");
  input.value = text;
  autoExpand(input);
  sendMessage();
}

function renderFollowUpSuggestions(wrapper, suggestions) {
  if (!suggestions || suggestions.length === 0) return;

  // Remove any previous suggestions container inside this wrapper
  const existing = wrapper.querySelector(".followup-suggestions-container");
  if (existing) existing.remove();

  const container = document.createElement("div");
  container.className = "followup-suggestions-container flex flex-wrap gap-2 mt-3 bubble-in";

  suggestions.forEach(text => {
    const chip = document.createElement("button");
    chip.className = "suggestion-pill flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer";
    chip.innerHTML = `<span class="material-symbols-outlined text-[14px]">subdirectory_arrow_right</span><span>${text}</span>`;
    chip.onclick = () => {
      sendSuggestionMessage(text);
    };
    container.appendChild(chip);
  });

  const column = wrapper.querySelector(".flex.flex-col");
  if (column) {
    column.appendChild(container);
  }
  const chatMain = document.getElementById("chat-main");
  if (chatMain) chatMain.scrollTop = chatMain.scrollHeight;
}

async function fetchAndDisplaySuggestions(wrapper, botMessageText) {
  if (!botMessageText || botMessageText.trim().length < 10) return;
  try {
    const res = await fetch("/generate-suggestions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ last_message: botMessageText })
    });
    const data = await res.json();
    if (data.suggestions && data.suggestions.length > 0) {
      renderFollowUpSuggestions(wrapper, data.suggestions);
    }
  } catch (err) {
    console.warn("Could not fetch suggestions:", err);
  }
}

async function sendMessage() {
  const input = document.getElementById("user-input");
  const text = input.value.trim();
  const base64Img = currentImageBase64;
  
  if (!text && !base64Img) return;

  // Remove old suggestion chips from previous turns
  document.querySelectorAll(".followup-suggestions-container").forEach(el => el.remove());

  showThread();
  addBubble("user", text, base64Img);
  currentMessages.push({ role: "user", content: text, image: base64Img });

  input.value = "";
  input.style.height = "auto";
  removeImage(); // Clear image after sending

  if (!currentChatId) {
    startNewHistoryEntry(text || "Image Upload");
  }

  addTypingIndicator();
  setSendButtonToStop();

  activeController = new AbortController();

  try {
    const doWebSearch = typeof isWebSearchActive === 'function' ? isWebSearchActive() : false;
    const res = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, image: base64Img, model: currentModel, web_search: doWebSearch }),
      signal: activeController.signal
    });
    removeTypingIndicator();

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(data.error || "Server error");
      return;
    }

    const wrapper = addBubble("bot", "");
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let fullReply = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      fullReply += decoder.decode(value, { stream: true });
      updateBotBubble(wrapper, fullReply);
    }

    let thinkStart = fullReply.indexOf('<think>');
    let thinkEnd = fullReply.indexOf('</think>', thinkStart);

    // FIX FOR STUCK QWEN THOUGHTS: If model started <think> but didn't output </think>, auto-close it!
    if (thinkStart !== -1 && thinkEnd === -1) {
      fullReply += "\n</think>\n";
      thinkEnd = fullReply.indexOf('</think>', thinkStart);
      updateBotBubble(wrapper, fullReply);
    }

    if (thinkStart !== -1 && thinkEnd !== -1) {
      const thinkingText = fullReply.substring(thinkStart + 7, thinkEnd).trim();
      if (thinkingText) {
        const details = wrapper.querySelector('details');
        if (details) {
            const contentDiv = details.querySelector('.thought-content');
            if (contentDiv) contentDiv.innerHTML = '<span class="animate-pulse">Summarizing thought process...</span>';
        }
        
        try {
          const sumRes = await fetch("/summarize-thought", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ thought: thinkingText })
          });
          const sumData = await sumRes.json();
          if (sumData.summary) {
            const newThinking = "\nThought process is summarized:\n\n" + sumData.summary + "\n";
            fullReply = fullReply.substring(0, thinkStart + 7) + newThinking + fullReply.substring(thinkEnd);
            updateBotBubble(wrapper, fullReply);
          }
        } catch (e) {
          console.error("Failed to summarize thought", e);
        }
      }
    }

    const cleanReply = typeof stripMemoryTags === 'function' ? stripMemoryTags(fullReply) : fullReply;

    await fetch("/save-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "assistant", content: cleanReply })
    });
    
    currentMessages.push({ role: "assistant", content: cleanReply });
    saveCurrentChat();
    fetchAndDisplaySuggestions(wrapper, cleanReply);
  } catch (err) {
    removeTypingIndicator();
    if (err.name === "AbortError") {
      showError("Generation stopped.");
    } else {
      showError("Network error: " + err.message);
    }
  } finally {
    setSendButtonToSend();
    activeController = null;
  }
}

function stopGenerating() {
  if (activeController) activeController.abort();
}

function setSendButtonToStop() {
  const btn = document.getElementById("send-btn");
  btn.onclick = stopGenerating;
  btn.innerHTML = '<span class="material-symbols-outlined text-[20px]">stop</span>';
}

function setSendButtonToSend() {
  const btn = document.getElementById("send-btn");
  btn.onclick = sendMessage;
  btn.innerHTML = '<span class="material-symbols-outlined text-[20px]" style="font-variation-settings: \'FILL\' 1;">arrow_upward</span>';
}

// ---------------------------------------------------------
// Regenerate last response
// ---------------------------------------------------------
async function regenerateLastResponse() {
  if (currentMessages.length === 0 || currentMessages[currentMessages.length - 1].role !== "assistant") return;

  // Remove the last bot bubble from the DOM and from state
  const thread = document.getElementById("message-thread");
  const bubbles = thread.querySelectorAll(":scope > div");
  if (bubbles.length) bubbles[bubbles.length - 1].remove();
  currentMessages.pop();

  addTypingIndicator();
  setSendButtonToStop();
  activeController = new AbortController();

  try {
    const doWebSearch = typeof isWebSearchActive === 'function' ? isWebSearchActive() : false;
    const res = await fetch("/regenerate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: currentModel, web_search: doWebSearch }),
      signal: activeController.signal
    });
    removeTypingIndicator();

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      showError(data.error || "Server error");
      return;
    }

    const wrapper = addBubble("bot", "");
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let fullReply = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      fullReply += decoder.decode(value, { stream: true });
      updateBotBubble(wrapper, fullReply);
    }

    let thinkStart = fullReply.indexOf('<think>');
    let thinkEnd = fullReply.indexOf('</think>', thinkStart);

    // FIX FOR STUCK QWEN THOUGHTS: If model started <think> but didn't output </think>, auto-close it!
    if (thinkStart !== -1 && thinkEnd === -1) {
      fullReply += "\n</think>\n";
      thinkEnd = fullReply.indexOf('</think>', thinkStart);
      updateBotBubble(wrapper, fullReply);
    }

    if (thinkStart !== -1 && thinkEnd !== -1) {
      const thinkingText = fullReply.substring(thinkStart + 7, thinkEnd).trim();
      if (thinkingText) {
        const details = wrapper.querySelector('details');
        if (details) {
            const contentDiv = details.querySelector('.thought-content');
            if (contentDiv) contentDiv.innerHTML = '<span class="animate-pulse">Summarizing thought process...</span>';
        }
        
        try {
          const sumRes = await fetch("/summarize-thought", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ thought: thinkingText })
          });
          const sumData = await sumRes.json();
          if (sumData.summary) {
            const newThinking = "\nThought process is summarized:\n\n" + sumData.summary + "\n";
            fullReply = fullReply.substring(0, thinkStart + 7) + newThinking + fullReply.substring(thinkEnd);
            updateBotBubble(wrapper, fullReply);
          }
        } catch (e) {
          console.error("Failed to summarize thought", e);
        }
      }
    }

    const cleanReply = typeof stripMemoryTags === 'function' ? stripMemoryTags(fullReply) : fullReply;

    await fetch("/save-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "assistant", content: cleanReply })
    });
    
    currentMessages.push({ role: "assistant", content: cleanReply });
    saveCurrentChat();
    fetchAndDisplaySuggestions(wrapper, cleanReply);
  } catch (err) {
    removeTypingIndicator();
    if (err.name === "AbortError") {
      showError("Generation stopped.");
    } else {
      showError("Network error: " + err.message);
    }
  } finally {
    setSendButtonToSend();
    activeController = null;
  }
}

function updateChatTitle(firstMessage) {
  const title = firstMessage.length > 30 ? firstMessage.slice(0, 30) + "…" : firstMessage;
  document.getElementById("chat-title").textContent = title;
}

// ---------------------------------------------------------
// New chat
// ---------------------------------------------------------
async function newChat() {
  if (typeof stopReadAloud === 'function') stopReadAloud();
  await fetch("/clear", { method: "POST" });
  await syncPromptToServer(); // Re-apply combined memory & system prompt to fresh session
  currentMessages = [];
  currentChatId = null;



  document.getElementById("message-thread").innerHTML = "";
  document.getElementById("message-thread").classList.add("hidden");
  document.getElementById("empty-state").classList.remove("hidden");
  document.getElementById("chat-title").textContent = "New Chat";
  if (window.innerWidth < 768) {
    closeSidebar();
  }
}

// ---------------------------------------------------------
// Chat history (sidebar) — stored in IndexedDB (see db.js)
// Handles text AND images with a much higher storage ceiling
// than localStorage.
// ---------------------------------------------------------
async function getHistory() {
  return await dbGetAllChats();
}

async function startNewHistoryEntry(firstMessage) {
  currentChatId = "chat-" + Date.now();
  const initialTitle = firstMessage.length > 30 ? firstMessage.slice(0, 30) + "…" : firstMessage;
  await dbSaveChat({
    id: currentChatId,
    title: initialTitle,
    messages: [],
    pinned: false
  });
  updateChatTitle(initialTitle);
  await renderHistory();
}

async function saveCurrentChat() {
  if (!currentChatId) return;
  const chat = await dbGetChat(currentChatId);
  if (chat) {
    chat.messages = currentMessages;
    await dbSaveChat(chat);
    await renderHistory();
  }
}

async function renderHistory() {
  const list = document.getElementById("history-list");
  const history = await getHistory();
  const emptyMsg = document.getElementById("history-empty");

  list.querySelectorAll(".history-item").forEach(el => el.remove());

  if (history.length === 0) {
    emptyMsg.classList.remove("hidden");
    return;
  }
  emptyMsg.classList.add("hidden");

  // dbGetAllChats() already returns pinned-first, most-recent-first
  history.forEach(chat => {
    const itemContainer = document.createElement("div");
    itemContainer.className = "history-item relative group flex items-center w-full rounded transition-colors " +
      (chat.id === currentChatId ? "bg-surface-container-high dark-surface" : "text-on-surface-variant dark-text-muted hover:bg-surface-container-low dark-hover");

    const chatBtn = document.createElement("button");
    chatBtn.className = "flex-1 flex items-center gap-sm p-sm text-sm text-left truncate rounded";
    chatBtn.innerHTML = `<span class="material-symbols-outlined text-[18px] flex-shrink-0">${chat.pinned ? 'keep' : 'chat_bubble'}</span><span class="truncate">${chat.title}</span>`;
    chatBtn.onclick = () => loadChat(chat.id);

    const optionsDiv = document.createElement("div");
    optionsDiv.className = "relative flex-shrink-0 px-xs";
    
    const moreBtn = document.createElement("button");
    moreBtn.className = "p-xs rounded-full hover:bg-surface-container-highest transition-colors flex items-center justify-center text-on-surface-variant dark-text-muted opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100";
    if (chat.id === currentChatId) moreBtn.classList.remove("md:opacity-0");

    moreBtn.innerHTML = '<span class="material-symbols-outlined text-[18px]">more_vert</span>';
    moreBtn.onclick = (e) => {
      e.stopPropagation();
      const menu = optionsDiv.querySelector('.history-dropdown-menu');
      // Hide others
      document.querySelectorAll(".history-dropdown-menu").forEach(m => {
        if (m !== menu) m.classList.add("hidden");
      });
      menu.classList.toggle("hidden");
    };

    const dropdownMenu = document.createElement("div");
    dropdownMenu.className = "history-dropdown-menu hidden absolute top-full right-0 mt-1 w-36 bg-surface dark-surface-highest rounded-xl shadow-lg border border-outline-variant dark-border py-xs z-50";
    dropdownMenu.innerHTML = `
      <button onclick="pinChat('${chat.id}')" class="w-full flex items-center gap-sm px-md py-sm hover:bg-surface-container-high dark-hover text-sm text-on-surface dark-text transition-colors">
        <span class="material-symbols-outlined text-[16px]">${chat.pinned ? 'keep_off' : 'keep'}</span> ${chat.pinned ? 'Unpin' : 'Pin'} Chat
      </button>
      <button onclick="renameChat('${chat.id}')" class="w-full flex items-center gap-sm px-md py-sm hover:bg-surface-container-high dark-hover text-sm text-on-surface dark-text transition-colors">
        <span class="material-symbols-outlined text-[16px]">edit</span> Rename
      </button>
      <button onclick="deleteChat('${chat.id}')" class="w-full flex items-center gap-sm px-md py-sm hover:bg-red-50 dark:hover:bg-red-950/40 text-sm text-red-500 transition-colors">
        <span class="material-symbols-outlined text-[16px]">delete</span> Delete
      </button>
    `;
    
    optionsDiv.appendChild(moreBtn);
    optionsDiv.appendChild(dropdownMenu);

    itemContainer.appendChild(chatBtn);
    itemContainer.appendChild(optionsDiv);
    list.appendChild(itemContainer);
  });
}

async function pinChat(id) {
  const chat = await dbGetChat(id);
  if (chat) {
    chat.pinned = !chat.pinned;
    await dbSaveChat(chat);
    await renderHistory();
  }
}

async function renameChat(id) {
  const chat = await dbGetChat(id);
  if (!chat) return;
  
  const newTitle = prompt("Enter new title for this chat:", chat.title);
  if (newTitle !== null && newTitle.trim() !== "") {
    chat.title = newTitle.trim();
    await dbSaveChat(chat);
    if (currentChatId === id) {
      updateChatTitle(chat.title);
    }
    await renderHistory();
  }
}

async function deleteChat(id) {
  await dbDeleteChat(id);
  await renderHistory();
  if (currentChatId === id) {
    newChat();
  }
}

async function loadChat(id) {

  if (typeof stopReadAloud === 'function') stopReadAloud();
  const chat = await dbGetChat(id);
  if (!chat) return;

  currentChatId = id;

  // Clean all stored messages from old memory tags & sanitize history
  let historyChanged = false;
  currentMessages = (chat.messages || []).map(m => {
    if (m.role === "bot" || m.role === "assistant") {
      const clean = stripMemoryTags(m.content);
      if (clean !== m.content) historyChanged = true;
      return { ...m, content: clean };
    }
    return m;
  });

  if (historyChanged) {
    chat.messages = currentMessages;
    await dbSaveChat(chat);
  }

  // Restore Flask backend session with updated clean memory prompt
  try {
    const sessionMessages = [
      { role: "system", content: buildCombinedPrompt() },
      ...currentMessages.map(m => ({
        role: (m.role === "bot" || m.role === "assistant") ? "assistant" : "user",
        content: m.content || ""
      }))
    ];
    await fetch("/restore-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: sessionMessages })
    });
  } catch (err) {
    console.error("Failed to restore Flask session for loaded chat", err);
  }

  const thread = document.getElementById("message-thread");
  thread.innerHTML = "";
  document.getElementById("empty-state").classList.add("hidden");
  thread.classList.remove("hidden");

  // PASS isHistory = true SO RENDERING PAST CHATS NEVER RE-TRIGGERS MEMORY SAVES!
  currentMessages.forEach(m => addBubble(m.role === "user" ? "user" : "bot", m.content, m.image, true));
  document.getElementById("chat-title").textContent = chat.title;

  if (window.innerWidth < 768) {
    closeSidebar();
  }
}


// ---------------------------------------------------------
// Settings (system prompt customizer)
// ---------------------------------------------------------
const DEFAULT_SYSTEM_PROMPT = "You are a helpful, friendly assistant.";

function openSettings() {
  const saved = localStorage.getItem("axon-system-prompt") || DEFAULT_SYSTEM_PROMPT;
  document.getElementById("system-prompt-input").value = saved;
  document.getElementById("settings-overlay").classList.remove("hidden");
}

function closeSettings(e) {
  if (e && e.target.id !== "settings-overlay") return;
  document.getElementById("settings-overlay").classList.add("hidden");
}

async function saveSystemPrompt() {
  const value = document.getElementById("system-prompt-input").value.trim() || DEFAULT_SYSTEM_PROMPT;
  localStorage.setItem("axon-system-prompt", value);

  // BUG 5 FIX: Use syncPromptToServer() from memory.js so that memory facts
  // are always included in the combined prompt sent to Flask.
  // Direct fetch("/set-system-prompt") would overwrite memory facts.
  await syncPromptToServer();

  document.getElementById("settings-overlay").classList.add("hidden");
}

async function resetSystemPrompt() {
  document.getElementById("system-prompt-input").value = DEFAULT_SYSTEM_PROMPT;
  localStorage.setItem("axon-system-prompt", DEFAULT_SYSTEM_PROMPT);
  if (typeof syncPromptToServer === 'function') {
    await syncPromptToServer();
  }
}


// ---------------------------------------------------------
// Settings Tabs (System Prompt / Memory)
// MEMORY TAB FIX: This function was missing, causing the Memory tab
// to not open when clicked.
// ---------------------------------------------------------
function switchSettingsTab(tab) {
  const tabs = ['prompt', 'memory'];
  tabs.forEach(t => {
    const tabBtn = document.getElementById(`tab-${t}`);
    const tabContent = document.getElementById(`content-${t}`);
    if (t === tab) {
      tabBtn.classList.add('border-primary', 'text-primary');
      tabBtn.classList.remove('border-transparent', 'text-on-surface-variant', 'dark-text-muted');
      tabContent.classList.remove('hidden');
      tabContent.classList.add('block');
    } else {
      tabBtn.classList.remove('border-primary', 'text-primary');
      tabBtn.classList.add('border-transparent', 'text-on-surface-variant', 'dark-text-muted');
      tabContent.classList.add('hidden');
      tabContent.classList.remove('block');
    }
  });
  // Refresh memory list whenever the memory tab is opened
  if (tab === 'memory') renderMemoryList();
}

// ---------------------------------------------------------
// Scroll-to-bottom button
// ---------------------------------------------------------
function scrollToBottom() {
  const chatMain = document.getElementById("chat-main");
  chatMain.scrollTop = chatMain.scrollHeight;
}

document.addEventListener("DOMContentLoaded", () => {
  const chatMain = document.getElementById("chat-main");
  const btn = document.getElementById("scroll-bottom-btn");
  if (!chatMain || !btn) return;

  chatMain.addEventListener("scroll", () => {
    const distanceFromBottom = chatMain.scrollHeight - chatMain.scrollTop - chatMain.clientHeight;
    if (distanceFromBottom > 150) {
      btn.classList.remove("hidden");
    } else {
      btn.classList.add("hidden");
    }
  });
});

// ---------------------------------------------------------
// Init
// ---------------------------------------------------------
(async function initHistory() {
  await migrateLocalStorageHistoryIfNeeded();
  await renderHistory();
})();

// On every page load, re-apply the combined prompt (system prompt + memory
// facts) to the fresh Flask session. BUG 5 FIX: use syncPromptToServer()
// so memory facts are always included, not just the base system prompt.
(async function applySavedSystemPrompt() {
  await syncPromptToServer();
})();