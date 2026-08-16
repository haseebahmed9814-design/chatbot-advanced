// ---------------------------------------------------------
// Prompt Enhancer Module
// Takes the raw user prompt, sends it to the LLM backend to rewrite
// and optimize it (preserving language e.g. English, Urdu, Roman Urdu),
// and replaces the textarea input with the enhanced prompt smoothly.
// ---------------------------------------------------------

let isEnhancing = false;

/**
 * Display a sleek floating error toast above the input box (No browser IP alerts!)
 */
function showEnhanceToast(message) {
  const existing = document.getElementById("enhance-toast-msg");
  if (existing) existing.remove();

  const wrapper = document.getElementById("input-wrapper");
  if (!wrapper) return;

  const toast = document.createElement("div");
  toast.id = "enhance-toast-msg";
  toast.className = "absolute -top-11 left-3 z-50 bg-primary text-on-primary text-xs font-medium px-3 py-1.5 rounded-lg shadow-md flex items-center gap-1.5 transition-all duration-300 bubble-in";
  toast.innerHTML = `<span class="material-symbols-outlined text-[15px]">info</span> ${message}`;

  wrapper.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 2800);
}

async function enhanceCurrentPrompt() {
  if (isEnhancing) return;

  const inputEl = document.getElementById("user-input");
  if (!inputEl) return;

  const text = inputEl.value.trim();
  if (!text) {
    showEnhanceToast("Please write a prompt first to enhance.");
    return;
  }

  const btn = document.getElementById("enhance-btn");
  const iconSpan = document.getElementById("enhance-icon");

  // Show loading state on the button & input box
  isEnhancing = true;
  if (btn) btn.disabled = true;
  if (iconSpan) {
    iconSpan.textContent = "auto_awesome";
    iconSpan.classList.add("animate-spin", "text-primary");
  }

  const originalPlaceholder = inputEl.placeholder;
  inputEl.placeholder = "Enhancing your prompt with AI...";

  try {
    const res = await fetch("/enhance-prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: text })
    });

    const data = await res.json();

    if (data.enhanced) {
      inputEl.value = data.enhanced;
      if (typeof autoExpand === "function") {
        autoExpand(inputEl);
      }
    } else if (data.error) {
      showEnhanceToast("Enhancement Error: " + data.error);
    }
  } catch (err) {
    console.error("Enhance prompt failed", err);
    showEnhanceToast("Network error. Could not enhance prompt.");
  } finally {
    isEnhancing = false;
    if (btn) btn.disabled = false;
    if (iconSpan) {
      iconSpan.classList.remove("animate-spin", "text-primary");
    }
    inputEl.placeholder = originalPlaceholder;
  }
}
