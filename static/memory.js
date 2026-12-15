// ---------------------------------------------------------
// Memory Management System
// ---------------------------------------------------------

const MEMORY_STORAGE_KEY = "axon-memory";

// Initialize memory facts from localStorage & filter out any accidentally saved thought artifacts
let memoryFacts = JSON.parse(localStorage.getItem(MEMORY_STORAGE_KEY) || "[]")
  .filter(fact => {
    if (!fact) return false;
    const lower = String(fact).toLowerCase();
    return !lower.includes('__think_block') && !lower.includes('thought process');
  });

function getMemoryFacts() {
  return memoryFacts;
}

function saveMemoryFacts() {
  localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memoryFacts));
  syncPromptToServer(); // Sync whenever memory changes
  renderMemoryList();
}

function addMemoryFact(fact) {
  const trimmed = fact.trim();
  if (trimmed && !memoryFacts.includes(trimmed)) {
    memoryFacts.push(trimmed);
    saveMemoryFacts();
  }
}

function removeMemoryFact(index) {
  if (index >= 0 && index < memoryFacts.length) {
    memoryFacts.splice(index, 1);
    saveMemoryFacts();
  }
}

// ---------------------------------------------------------
// Prompt Construction
// ---------------------------------------------------------

// Builds the master prompt combining System Prompt + Memory
function buildCombinedPrompt() {
  const DEFAULT_SYSTEM_PROMPT = "You are a helpful, friendly assistant.";
  const basePrompt = localStorage.getItem("axon-system-prompt") || DEFAULT_SYSTEM_PROMPT;
  
  const instruction = `IMPORTANT INSTRUCTION REGARDING MEMORY: 
You have a persistent memory system. You MUST use the following plain text tags to manage it. 
CRITICAL RULE 1: NEVER verbally tell the user that you are saving, updating, or deleting memory. Do NOT say "I have saved this". Just output the tags silently and reply naturally.
CRITICAL RULE 2: DO NOT attempt to use function calling or output JSON tool calls. Write these tags directly in your normal plain text response.
CRITICAL RULE 3: NEVER spontaneously recite, list, or repeat saved memory facts in greetings or normal conversations (e.g. NEVER say "I remember your name is...", "I recall that you..."). ONLY reference memory if the user explicitly asks a direct question that requires it (e.g. "Who am I?" or "What do you remember about me?").
CRITICAL RULE 4: NEVER include your internal thoughts, thinking process, reasoning, or <think> blocks inside <save_memory> or <auto_memory>. ONLY put the clean, concise user fact inside the memory tags (e.g. <auto_memory>User's name is Haseeb</auto_memory>).
CRITICAL RULE 5: When the user updates or clarifies existing info (e.g. full name, location, age), output <save_memory>upgraded_fact</save_memory> to automatically update the memory.

- If the user casually mentions a personal fact (implicit), save it silently: <auto_memory>fact to save</auto_memory>
- If the user EXPLICITLY asks you to remember something, save it visibly: <save_memory>fact to save</save_memory>
- To DELETE an existing fact, output exactly: <delete_memory>fact to delete</delete_memory>
- To UPDATE an existing fact: first use <delete_memory> to remove the old fact, then use <save_memory> for the new fact. ONLY use <delete_memory> if the old fact actually exists in your memory.
- To CLEAR ALL facts: <clear_memory></clear_memory>`;
  
  const accuracyInstruction = `GREETING RULE (VERY IMPORTANT):
When the user sends a simple greeting (e.g., "hi", "hello", "hey", "salam", "assalamualaikum", "how are you", "good morning"), reply ONLY with a short, warm 1-sentence greeting (e.g., "Hi! How can I help you today?"). NEVER give a long self-introduction, NEVER mention Axon AI or your creator, and NEVER list capabilities on a simple greeting.

ACCURACY & ANTI-HALLUCINATION RULE:
Be strictly factual, accurate, and grounded. NEVER fabricate or guess facts, code, URLs, numbers, or visual details you cannot observe. If you are uncertain or an image is unclear, state clearly what you cannot verify.

IMAGE & MEDIA CAPABILITIES:
Axon AI has built-in image generation and image analysis in this chat. If asked whether you can create or analyze images, answer briefly yes.
CRITICAL RULE FOR IMAGE CREATION:
- NEVER claim "I have created an image" or "I created an image for..." in plain text! You cannot display images using plain text.
- NEVER output fake JSON tool calls such as {"action": "dalle.text2im"}.
- If the user asks you to generate, re-generate, or modify an image (e.g. "create it again", "make another one", "draw a cat") and this chat turn reached you as text, output ONLY this exact tag on its own line:
  [[GENERATE_IMAGE: <detailed self-contained visual prompt>]]
  (or for multiple images up to 7: [[GENERATE_IMAGES: ["prompt 1", "prompt 2"]]])
- Video and music generation are currently unavailable from the server side—if asked, state that politely without naming external providers.`;

  const identityInstruction = `IDENTITY & CREATOR INSTRUCTION (ONLY WHEN EXPLICITLY ASKED):
ONLY when the user explicitly asks "who created you?", "who made you?", or "introduce yourself":
1. State the truth about your underlying AI model architecture/creator (e.g. Google for Gemini/Gemma, OpenAI for GPT-OSS, Alibaba Cloud for Qwen, King Abdulaziz City for Science and Technology for ALLaM, etc.).
2. Explain clearly that you are integrated into "Axon AI", designed and engineered by Muhammad Haseeb Ahmad.`;

  const currentTime = new Date().toLocaleString();
  const timeContext = `CURRENT SYSTEM INFO: The user's current local date and time is: ${currentTime}. STRICT RULE: NEVER mention the time or date unless the user explicitly asks for it. Do NOT use it in greetings.`;
  
  if (memoryFacts.length === 0) {
    return `${basePrompt}\n\n${accuracyInstruction}\n\n${identityInstruction}\n\n${timeContext}\n\n${instruction}`;
  }

  const memoryBlock = memoryFacts.map(fact => `- ${fact}`).join("\n");
  
  return `${basePrompt}\n\n${accuracyInstruction}\n\n${identityInstruction}\n\n${timeContext}\n\nUSER MEMORY (Remember these facts about the user):\n${memoryBlock}\n\n${instruction}`;
}

// Syncs the combined prompt to the backend Python server
async function syncPromptToServer() {
  const combinedPrompt = buildCombinedPrompt();
  
  try {
    await fetch("/set-system-prompt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system_prompt: combinedPrompt })
    });
  } catch (err) {
    console.error("Failed to sync combined prompt to server", err);
  }
}

// ---------------------------------------------------------
// Auto-Detection Logic
// ---------------------------------------------------------

function cleanFactText(fact) {
  if (!fact) return "";
  let clean = String(fact);
  clean = clean.replace(/<think>[\s\S]*?<\/think>/gi, "");
  clean = clean.replace(/__THINK_BLOCK_\d+__/gi, "");
  clean = clean.replace(/thought process[^\n]*/gi, "");
  clean = clean.replace(/`|\*|#/g, "");
  return clean.trim();
}

/**
 * Extracts key topic subject (name, age, location, job, preference, etc.)
 */
function extractSubjectKey(fact) {
  const lower = String(fact).toLowerCase();
  if (lower.includes("name")) return "name";
  if (lower.includes("age") || lower.includes("years old")) return "age";
  if (lower.includes("live") || lower.includes("location") || lower.includes("from") || lower.includes("city") || lower.includes("country")) return "location";
  if (lower.includes("work") || lower.includes("job") || lower.includes("profession") || lower.includes("developer") || lower.includes("engineer")) return "profession";
  if (lower.includes("like") || lower.includes("favorite") || lower.includes("love") || lower.includes("prefer")) return "preference";
  return null;
}

/**
 * Adds a new fact or modifies/upgrades an existing memory entry if topic matches.
 */
function addOrUpdateMemoryFact(newFact) {
  if (!newFact) return false;
  if (memoryFacts.includes(newFact)) return false;

  const newKey = extractSubjectKey(newFact);

  if (newKey) {
    // Find existing memory entry with the same subject key
    const existingIndex = memoryFacts.findIndex(existing => {
      const existingKey = extractSubjectKey(existing);
      return existingKey === newKey;
    });

    if (existingIndex !== -1) {
      // Overwrite / upgrade old memory fact with the updated version!
      memoryFacts[existingIndex] = newFact;
      return true;
    }
  }

  // Check fuzzy containment match (e.g. "User's name is Haseeb" vs "User's name is Muhammad Haseeb Ahmad")
  const existingIndex = memoryFacts.findIndex(existing => {
    const eLower = existing.toLowerCase();
    const nLower = newFact.toLowerCase();
    return (eLower.includes(nLower) || nLower.includes(eLower));
  });

  if (existingIndex !== -1) {
    memoryFacts[existingIndex] = newFact;
    return true;
  }

  // Push as brand new fact
  memoryFacts.push(newFact);
  return true;
}

// Scans text for memory tags, performs actions, and removes the tags from the UI text
// isHistory flag prevents modifying localStorage when simply rendering old chats
function extractAutoMemory(text, isHistory = false) {
  let processedText = text;
  let memoryChanged = false;
  let actions = [];

  // Qwen and other reasoning models often output their thoughts in <think> tags.
  // We MUST mask these out before scanning for memory tags, or else the memory
  // tag might accidentally get matched inside the thinking block if the model is just planning.
  let thinkBlocks = [];
  const thinkRegex = /<think>([\s\S]*?)<\/think>/gi;
  processedText = processedText.replace(thinkRegex, (match) => {
    thinkBlocks.push(match);
    return `__THINK_BLOCK_${thinkBlocks.length - 1}__`;
  });

  // 1. Check for <clear_memory>
  const clearRegex = /<clear_memory>[\s\S]*?<\/clear_memory>|<clear_memory\s*\/>/gi;
  if (clearRegex.test(processedText)) {
    if (!isHistory) {
      memoryFacts = [];
      memoryChanged = true;
    }
    actions.push('cleared');
    processedText = processedText.replace(clearRegex, '');
  }

  // 2a. Check for explicit <save_memory> (Shows UI Badge)
  const saveRegex = /<save_memory>([\s\S]*?)<\/save_memory>/gi;
  let saveMatch;
  while ((saveMatch = saveRegex.exec(processedText)) !== null) {
    const fact = cleanFactText(saveMatch[1]);
    if (fact && !isHistory) {
      const changed = addOrUpdateMemoryFact(fact);
      if (changed) memoryChanged = true;
    }
    if (fact && !actions.includes('saved')) actions.push('saved');
  }
  processedText = processedText.replace(saveRegex, '');

  // 2b. Check for implicit <auto_memory> (Silent save, NO UI Badge)
  const autoRegex = /<auto_memory>([\s\S]*?)<\/auto_memory>/gi;
  let autoMatch;
  while ((autoMatch = autoRegex.exec(processedText)) !== null) {
    const fact = cleanFactText(autoMatch[1]);
    if (fact && !isHistory) {
      const changed = addOrUpdateMemoryFact(fact);
      if (changed) memoryChanged = true;
    }
  }
  processedText = processedText.replace(autoRegex, '');

  // 3. Check for <delete_memory>
  const deleteRegex = /<delete_memory>([\s\S]*?)<\/delete_memory>/gi;
  let deleteMatch;
  while ((deleteMatch = deleteRegex.exec(processedText)) !== null) {
    const fact = deleteMatch[1].trim();
    if (!isHistory) {
      const idx = memoryFacts.findIndex(f => f.toLowerCase() === fact.toLowerCase());
      if (idx !== -1) {
        memoryFacts.splice(idx, 1);
        memoryChanged = true;
      }
    }
    if (!actions.includes('deleted')) actions.push('deleted');
  }
  processedText = processedText.replace(deleteRegex, '');

  if (memoryChanged && !isHistory) {
    saveMemoryFacts();
  }

  // Hide incomplete/unclosed memory tags while streaming
  processedText = processedText.replace(/<(auto_memory|save_memory|delete_memory|clear_memory)[\s\S]*$/gi, '');


  // Restore masked think blocks
  thinkBlocks.forEach((block, idx) => {
    processedText = processedText.replace(`__THINK_BLOCK_${idx}__`, block);
  });

  return {
    processedText: processedText.trim(),
    memoryActions: actions
  };
}

// ---------------------------------------------------------
// UI Rendering for Memory Tab
// ---------------------------------------------------------

function renderMemoryList() {
  const listEl = document.getElementById("memory-list");
  if (!listEl) return;
  
  listEl.innerHTML = "";
  
  if (memoryFacts.length === 0) {
    listEl.innerHTML = '<p class="text-sm text-on-surface-variant dark-text-muted italic">No facts remembered yet.</p>';
    return;
  }

  memoryFacts.forEach((fact, index) => {
    const item = document.createElement("div");
    item.className = "flex justify-between items-center bg-surface-container-low dark-surface p-2 rounded-lg border border-outline-variant/30 dark-border mb-2";
    
    const textSpan = document.createElement("span");
    textSpan.className = "text-sm text-on-surface dark-text break-words flex-1 pr-2";
    textSpan.textContent = fact;

    const delBtn = document.createElement("button");
    delBtn.className = "text-on-surface-variant dark-text-muted hover:text-red-500 transition-colors p-1";
    delBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">delete</span>';
    delBtn.onclick = () => removeMemoryFact(index);

    item.appendChild(textSpan);
    item.appendChild(delBtn);
    listEl.appendChild(item);
  });
}

function handleManualMemoryAdd() {
  const input = document.getElementById("memory-input");
  if (!input) return;
  
  const fact = input.value;
  if (fact.trim()) {
    addMemoryFact(fact);
    input.value = "";
  }
}