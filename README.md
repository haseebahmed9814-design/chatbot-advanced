# ⚡ Axon AI Chatbot `v2.0`

> **Next-Generation Multi-Modal Conversational AI Platform**  
> *Engineered & Designed by **Muhammad Haseeb Ahmad***

---

## 🌟 Overview

**Axon AI v2.0** is a high-performance, multi-modal conversational AI web application powered by **Flask**, **Google Gemini**, **Groq LPU Hardware Acceleration**, and modern **Vanilla JavaScript**. It delivers near-instantaneous token streaming, intelligent Google Gemini & Groq model switching, context-aware image generation (single or parallel batches up to 10 images), backend Gemini Vision analysis, real-time live web search, Antigravity-style inline live voice dictation, client-side memory persistence, and a mobile-first glassmorphic UI.

---

## 🔥 Key Features

### 1. ⚡ Multi-Provider AI Engine & Google Model Sub-Menu
Switch seamlessly between high-speed Groq LPU models and Google Gemini / Gemma models from the responsive nested model selector:
- 👁️ **Qwen 3.8 27B** (`qwen/qwen3.8-27b`): Deep reasoning and multilingual comprehension.
- ✨ **Google Gemini Suite** *(nested sub-dropdown)*:
  - ⚡ **Auto (Best Available)** (`gemini-auto`): Automatically selects the highest-performing healthy Gemini model with instant fallback.
  - ✨ **Gemini 3 Flash** (`gemini-3-flash-preview`) — `Vision & Text`
  - ⚡ **Gemini 3.5 Flash-Lite**, **Gemini 3.1 Flash-Lite**, **Gemini Flash-Lite Latest** — `Vision & Text`
  - 💬 **Gemma 4 31B** & **Gemma 4 26B** — `Text Only`
- 🧠 **GPT-OSS 120B** (`openai/gpt-oss-120b`): Complex reasoning and problem-solving open model.
- ⚡ **GPT-OSS 20B** (`openai/gpt-oss-20b`): Ultra-fast token generation and low-latency helper tasks.
- 🌍 **ALLaM 2 7B** (`allam-2-7b`): Multilingual and Arabic/English language comprehension.

---

### 2. 🎨 Context-Aware Batch Image Generation & Shimmer UI
- **Natural Intent Routing**: Ask any chat model to create an image (including natural follow-ups like *"now make it wearing sunglasses"* or *"create 3 variations"*)—the context-aware router preserves your previous subject and triggers image generation automatically without switching models manually.
- **Parallel Multi-Image Strip (Up to 10 Images)**: Request multiple variations or distinct scenes in a single prompt and Axon AI displays simultaneous purple light-flash shimmer boxes in a clean, horizontally scrollable row with zero layout jumping and a **Download All** action at the end.
- **Backend Gemini Vision Routing**: Every uploaded image and follow-up question about generated images (even multi-image batches) is automatically routed to **Gemini Vision** on the backend so the assistant accurately sees and explains every visual detail.

---

### 3. 🎤 Inline Live Voice Typing & Dynamic Pitch Button
- **Antigravity-Style Red Recording Button**: Clicking the microphone turns it into a crisp red circular button with **3 live dynamic vertical waveform bars** powered by the Web Audio `AnalyserNode`.
- **Inline Editable Dictation**: Clears the placeholder immediately and streams live spoken words inline in light gray directly at your blinking cursor position—letting you edit anywhere while speaking and converting everything to normal text on stop.
- **One-Click Direct Send & Whisper Fallback**: Pressing **Send** (or `Enter`) while still recording finalizes and submits immediately, with server-side **Whisper Large v3 Turbo** (`/transcribe`) fallback when needed.

---

### 4. 🌐 Real-Time Live Web Search
- **DuckDuckGo Live Search**: Integrated live web query engine that fetches up-to-the-minute news and current events, injecting real-time context directly into the active model's system prompt.

---

### 5. 🧠 Grounded Client-Side Memory & Identity
- **Persistent Auto-Memory (`memory.js`)**: Automatically detects and stores user preferences and personal facts via silent `<auto_memory>` / `<save_memory>` tags across both Groq and Google Gemini models, with strict anti-hallucination grounding.
- **IndexedDB Chat Persistence (`DB.js`)**: Saves full conversations—including generated multi-image rows—locally in the browser and restores backend context cleanly on reload.

---

### 6. ✨ AI Prompt Enhancer, Thought Accordion & Code Blocks
- **One-Click Prompt Optimization**: Expands short inputs into detailed prompts while preserving English, Urdu, or Roman Urdu (`enhancer.js`).
- **Reasoning Extraction & Follow-Up Chips**: Parses `<think>` blocks into clean accordions and generates 3 contextual follow-up suggestions after text and image replies.
- **Syntax Highlighting & Mobile-First UI**: Highlight.js code blocks with sticky copy buttons, dark/light themes, and viewport-safe mobile dropdowns.

---

## 🛠️ Tech Stack

### **Backend**
- **Framework**: Python 3.10+, Flask
- **AI Engines**: Google Gemini REST SSE (`generativelanguage.googleapis.com`), Groq SDK (`api.groq.com`), Built-in Image Generation Service (`media_service.py`), Pillow image compression
- **Production Server**: Gunicorn WSGI (`gthread` multithreaded worker execution)

### **Frontend**
- **Structure & Styling**: HTML5, Tailwind CSS, Custom Glassmorphic CSS
- **Logic**: Vanilla JavaScript (ES6+), Web Speech API, Web Audio API (`AnalyserNode`)
- **Markdown & Syntax**: Marked.js, Highlight.js
- **Persistence**: IndexedDB API, Web Storage API

---

## 📁 Repository Structure

```
axon-ai-chatbot/
├── app.py                  # Main Flask server, Gemini/Groq streaming & intent routing
├── media_service.py        # Backend media generation & local caching service
├── requirements.txt        # Production Python dependencies
├── Procfile                # WSGI Gunicorn web server start command
├── render.yaml             # Render blueprint deployment specification
├── .env                    # Local environment variables (Git ignored)
├── .env.example            # Environment variable template for deployment
├── .gitignore              # Security and Git exclusion rules
├── static/
│   ├── script.js           # Core chat UI, streaming, inline voice typing & history
│   ├── media.js            # Batch shimmering image strip & suggestion integration
│   ├── memory.js           # Auto-memory extraction, grounding & system prompt sync
│   ├── DB.js               # IndexedDB local conversation manager
│   ├── enhancer.js         # Prompt enhancement UI controller
│   ├── tts.js              # Web Speech API text-to-speech engine
│   └── websearch.js        # Real-time web search toggle manager
└── templates/
    └── index.html          # Responsive single-page application markup & styles
```

---

## ⚙️ Local Installation & Setup

### **Prerequisites**
- Python 3.10 or higher
- A **Groq API Key** from [console.groq.com/keys](https://console.groq.com/keys)
- A **Google Gemini API Key** from [aistudio.google.com](https://aistudio.google.com)

### **1. Clone Repository**
```bash
git clone https://github.com/haseebahmed9814-design/chatbot-advanced.git
cd chatbot-advanced
```

### **2. Create Virtual Environment**
```bash
# Windows
python -m venv venv
venv\Scripts\activate

# Linux / MacOS
python3 -m venv venv
source venv/bin/activate
```

### **3. Install Dependencies**
```bash
pip install -r requirements.txt
```

### **4. Configure Environment Variables**
Create a `.env` file in the root directory (see `.env.example`):
```env
GROQ_API_KEY=gsk_your_groq_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here
POLLINATIONS_API_KEY=your_image_api_key_here
FLASK_SECRET_KEY=your_random_flask_secret_key
PORT=5000
```

### **5. Run Locally**
```bash
python app.py
```
Open [http://localhost:5000](http://localhost:5000) in your browser.

---

## 🚀 Production Deployment (Vercel — Recommended)

This repository is pre-configured for serverless deployment on **Vercel** via `vercel.json` and `api/index.py` (with `/tmp` safe storage and automatic bundle tracing).

1. Go to [vercel.com](https://vercel.com) → **Add New → Project** and import this GitHub repository (`chatbot-advanced`).
2. Add your **Environment Variables** in **Project Settings → Environment Variables**:
   - `GROQ_API_KEY`
   - `GEMINI_API_KEY`
   - `POLLINATIONS_API_KEY`
   - `FLASK_SECRET_KEY` (any random secret string)
3. Click **Deploy** (future pushes to `master` will auto-deploy).

> **Alternative (Render):** `render.yaml` and `Procfile` are also preserved if you ever deploy to Render.com.

---

## 📈 Development Evolution & Architecture Journey

### 1. 🐣 Initial Foundation & Core Prototype
- Built core Flask backend server and responsive HTML/CSS/JS single-page interface.

### 2. ⚡ Groq LPU Acceleration & Multi-Model Architecture
- Integrated Groq streaming (`Qwen 3.8 27B`, `GPT-OSS 120B`, `GPT-OSS 20B`, `ALLaM 2 7B`) and Whisper transcription.

### 3. 🖼️ HD Image Upload & Payload Optimization Engine
- Engineered client-side image compression and server-side session payload sanitization.

### 4. 🌐 Real-Time Live Web Search & Voice Input
- Added DuckDuckGo live context injection and audio recording.

### 5. 🧠 Client-Side Memory & Modern Glassmorphic UI
- Designed `memory.js`, IndexedDB (`DB.js`), prompt enhancer, `<think>` accordions, and follow-up suggestion chips.

### 6. 🛠️ Active Model Maintenance & Production Pruning
- Pruned sunset models and optimized helper fallbacks.

### 7. 🚀 Axon AI v2.0 — Google Gemini Suite, Batch Image Grid & Live Inline Voice
- **Google Gemini Integration & Sub-Menu**: Added nested Google model selector (`Auto Pick`, `Gemini 3 Flash`, `Flash-Lite` variants, `Gemma 4`), anti-hallucination grounding, memory sync parity, and automatic Gemini Vision routing for all uploaded and generated images.
- **Context-Aware Multi-Image Generation**: Added typo-tolerant conversational intent detection, prompt continuation merging, and parallel shimmering generation strips (up to 10 images) with horizontal scroll and zero scroll-jumping.
- **Inline Live Voice Dictation**: Upgraded voice input with an Antigravity-style red circular button housing 3 live voice-pitch bars, inline light-gray live dictation editable in place, `"Finalizing..."` indicator, and one-click direct send.
- **Mobile UI Polish**: Fixed viewport-constrained dropdowns/sub-menus and horizontal media scrolling for small mobile screens.

---

## 👨‍💻 Author & Credits

Designed and engineered with ❤️ by **Muhammad Haseeb Ahmad**.

- **Application**: Axon AI `v2.0`
- **AI Backends**: [Google Gemini](https://ai.google.dev) & [Groq Cloud](https://groq.com)
- **License**: MIT License
