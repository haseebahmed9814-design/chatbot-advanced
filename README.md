# ⚡ Axon AI Chatbot

> **Next-Generation Multi-Modal Conversational AI Platform**  
> *Engineered & Designed by **Muhammad Haseeb Ahmad***

---

## 🌟 Overview

**Axon AI** is an enterprise-grade, high-performance conversational AI web application powered by **Flask**, **Groq LPU Hardware Acceleration**, and modern **Vanilla JavaScript**. It delivers near-instantaneous token streaming, multi-modal vision analysis, real-time live web search integration, voice transcription, AI prompt optimization, and client-side memory persistence.

Designed with modern glassmorphic aesthetics, adaptive dark/light themes, and mobile-first responsiveness, Axon AI delivers a state-of-the-art user experience comparable to top commercial AI platforms.

---

## 🔥 Key Features

### 1. ⚡ High-Speed Multi-Model AI Engine
Powered by **Groq LPU Acceleration** for lightning-fast token generation and real-time streaming:
- 👁️ **Qwen 3.8 27B** (`qwen/qwen3.8-27b`): Multi-modal computer vision and advanced text reasoning for detailed image analysis and deep knowledge queries.
- 🧠 **GPT-OSS 120B** (`openai/gpt-oss-120b`): High-intelligence reasoning and complex problem-solving open model.
- ⚡ **GPT-OSS 20B** (`openai/gpt-oss-20b`): Ultra-fast token generation and low-latency responses.
- 🌍 **ALLaM 2 7B** (`allam-2-7b`): Multilingual and specialized language comprehension model.
- 🎙️ **Whisper Large v3 Turbo**: High-accuracy speech-to-text audio transcription.

---

### 2. 🖼️ Fast HD Image Engine & Automatic Payload Sanitization
- **Client-Side Compression**: Automatically resizes 4K/8K images down to 1400px with 0.90 HD quality (~180KB JPEG) for sub-0.1s network transfer and instant Groq vision analysis.
- **Server-Side History Sanitization**: Retains full image payloads only for the active query while automatically stripping heavy base64 strings from past conversation history. This prevents `413 Request Entity Too Large` and `Failed to fetch` errors forever.

---

### 3. 🌐 Real-Time Live Web Search
- **DuckDuckGo Live Search**: Integrated live web query engine that fetches up-to-the-minute news, live data, and current events.
- **Context Injection**: Live search snippets are dynamically injected into the system prompt to give accurate, real-time answers with source attribution.

---

### 4. 🎤 Voice Input (Speech-To-Text)
- **Interactive Audio Recording**: One-touch microphone input with visual animated sound waves and pulse ring effects.
- **Whisper Integration**: Server-side WebM audio transcription via `whisper-large-v3-turbo`.

---

### 5. 🧠 Client-Side Memory & Identity Customization
- **Automatic Fact Extraction**: Scans conversation turns to detect and remember personal preferences, names, and facts (`memory.js`).
- **IndexedDB Local Storage**: Client-side database (`DB.js`) preserving full chat history locally on your device.
- **Creator Attribution**: Custom system instructions recognizing **Muhammad Haseeb Ahmad** as the creator and engineer of the Axon AI platform.

---

### 6. ✨ AI Prompt Enhancer & Thought Summarizer
- **One-Click Prompt Optimization**: Automatically expands short user inputs into rich, detailed, high-yield prompts while preserving the original language.
- **Reasoning Extraction**: Automatically parses `<think>` tags emitted by reasoning models and displays them in a clean expandable UI accordion.
- **Follow-Up Suggestions**: Generates 3 intelligent, contextual follow-up prompt chips after every response for 1-click continuation.

---

### 7. 💻 ChatGPT-Style Code Blocks & Dark Mode
- **Syntax Highlighting**: Powered by Highlight.js with theme-matching syntax colors for all major programming languages.
- **Floating Copy Button**: Icon-only copy button floats stickily along the code block header.
- **Glassmorphism Theme**: Fully responsive dark and light mode UI with smooth transitions and sidebar drawer navigation.

---

## 🛠️ Tech Stack

### **Backend**
- **Framework**: Python 3.10+, Flask
- **LLM Engine**: Groq SDK (OpenAI-compatible client)
- **Production Server**: Gunicorn WSGI (`gthread` multithreaded worker execution)

### **Frontend**
- **Structure & Styling**: HTML5, Tailwind CSS, Custom Glassmorphic Vanilla CSS
- **Logic**: Vanilla JavaScript (ES6+)
- **Markdown & Syntax**: Marked.js, Highlight.js
- **Persistence**: IndexedDB API, Web Storage API

---

## 📁 Repository Structure

```
axon-ai-chatbot/
├── app.py                  # Main Flask application server & API routes
├── requirements.txt        # Production Python dependencies
├── Procfile                # WSGI Gunicorn web server start command
├── render.yaml             # Render blueprint deployment specification
├── .env                    # Local environment variables (Git ignored)
├── .env.example            # Environment variable template for deployment
├── .gitignore              # Security and Git exclusion rules
├── static/
│   ├── script.js           # Core chat UI, streaming engine & code block logic
│   ├── memory.js           # Auto-memory extraction & storage manager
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
- A free **Groq API Key** from [console.groq.com/keys](https://console.groq.com/keys)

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
Create a `.env` file in the root directory:
```env
GROQ_API_KEY=gsk_your_groq_api_key_here
FLASK_SECRET_KEY=your_random_flask_secret_key
PORT=5000
```

### **5. Run Locally**
```bash
python app.py
```
Open [http://localhost:5000](http://localhost:5000) in your browser.

---

## 🚀 Production Deployment (Render)

This repository is pre-configured for automated deployment on **Render.com**.

1. Commit and push changes to the `master` branch on GitHub:
   ```bash
   git add .
   git commit -m "Update Axon AI with latest active Groq models & payload optimizations"
   git push origin master
   ```
2. Render will automatically detect the push and trigger a build via the included `render.yaml` blueprint.
3. Ensure your **Environment Variables** are set in your Render Service Dashboard:
   - `GROQ_API_KEY`: `gsk_...`
   - `FLASK_SECRET_KEY`: `your_custom_secret_key`

---

## 📈 Development Evolution & Architecture Journey

Axon AI has undergone continuous active development, testing, and real-world optimization. Here is the engineering journey from initial prototype to production deployment:

### 1. 🐣 Initial Foundation & Core Prototype
- Built core Flask backend server and responsive HTML/CSS/JS single-page interface.
- Integrated basic chat session management and streaming token delivery.

### 2. ⚡ Groq LPU Acceleration & Multi-Model Architecture
- Integrated **Groq API Acceleration** for near-instantaneous token streaming speeds.
- Built a dynamic multi-model selection engine supporting diverse model architectures:
  - **Qwen 3.8 27B** (Computer Vision & Deep Reasoning)
  - **GPT-OSS 120B** & **GPT-OSS 20B** (High Intelligence & Low Latency)
  - **ALLaM 2 7B** (Multilingual Arabic/English)
  - **Whisper Large v3 Turbo** (Speech-To-Text Transcription)

### 3. 🖼️ Multi-Modal Vision & Payload Optimization Engine
- Engineered a high-speed client-side image compression engine (1400px HD, ~180KB JPEG) for sub-0.1s network transfers.
- Created server-side history sanitization to automatically strip heavy base64 strings from past conversation turns, eliminating `413 Payload Too Large` errors forever.

### 4. 🌐 Real-Time Live Web Search & Voice Input
- Built a real-time web search engine using live DuckDuckGo web scraping and system prompt context injection.
- Added interactive audio recording with animated soundwaves and server-side Whisper transcription.

### 5. 🧠 Client-Side Memory & Modern ChatGPT-Style UI
- Designed an automatic memory extraction system (`memory.js`) and IndexedDB local storage engine (`DB.js`).
- Implemented expandable `<think>` reasoning accordions, AI prompt enhancement, and context-aware follow-up suggestion chips.
- Added glassmorphic dark/light UI, Highlight.js code highlighting, and floating copy controls.

### 6. 🛠️ Active Model Maintenance & Production Pruning
- **Model Portfolio Refinement**: Continuously pruned decommissioned/sunset models (such as `groq/compound` and `groq/compound-mini`) to ensure 100% active API uptime.
- **Client Auto-Sanitization**: Added automatic fallback in client-side storage so existing users seamlessly transition to active production models (`qwen/qwen3.8-27b` and `openai/gpt-oss-20b`).

---

## 👨‍💻 Author & Credits

Designed and engineered with ❤️ by **Muhammad Haseeb Ahmad**.

- **Application Name**: Axon AI
- **LLM Hardware Acceleration**: [Groq Cloud](https://groq.com)
- **License**: MIT License
