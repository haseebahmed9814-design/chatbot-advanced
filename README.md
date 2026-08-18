# ⚡ Axon AI Chatbot

> **Next-Generation Multi-Modal Conversational AI Platform**  
> *Developed by **Muhammad Haseeb Ahmed***

---

## 🌟 Overview

**Axon AI** is an enterprise-grade, high-performance conversational AI web application engineered with **Flask**, **Groq LPU Acceleration**, and modern **Vanilla JavaScript**. It delivers lightning-fast token streaming, multi-modal vision analysis, real-time web search integration, voice transcription, prompt optimization, and client-side memory persistence.

Designed with modern glassmorphic aesthetics, adaptive dark/light themes, and mobile-first responsiveness, Axon AI delivers a premium user experience comparable to ChatGPT and Claude.

---

## 🔥 Key Features

### 1. ⚡ High-Speed Token Streaming
- **Groq LPU Acceleration**: Powered by Groq's high-speed inference engine for near-instantaneous streaming responses.
- **Multi-Model Selector**:
  - `Qwen 3.6 27B`: Multi-modal computer vision and advanced text reasoning for detailed image analysis and deep knowledge queries.
  - `GPT-OSS 120B`: High-intelligence reasoning and complex problem solving.
  - `GPT-OSS 20B`: High-speed token generation and low-latency responses.
  - `Groq Compound`: Groq's high-performance compound inference engine.
  - `Groq Compound Mini`: Dedicated sub-second micro-model helper for prompt optimization, thought summarization, and follow-up suggestion generation.
  - `Whisper Large v3 Turbo`: High-accuracy speech-to-text audio transcription.

### 2. 🌐 Real-Time Live Web Search
- **DuckDuckGo Live Search Engine**: Integrated web search fetcher that retrieves up-to-the-minute news, live data, and current events.
- **Context Injection**: Live search snippets are dynamically injected into the system context to provide accurate, real-time responses.

### 3. 🎤 Voice Input (Speech-To-Text)
- **Interactive Audio Recording**: One-touch microphone input with visual animated sound waves and pulse ring effects.
- **Whisper Integration**: Server-side WebM audio transcription via `whisper-large-v3-turbo`.

### 4. ✨ AI Prompt Enhancer
- **One-Click Optimization**: Automatically expands short user inputs into rich, detailed, high-yield prompts.
- **Language Preservation**: Retains the user's exact input language (English, Urdu, Roman Urdu, etc.).

### 5. 💡 AI Thought Process Summarizer
- **Reasoning Extraction**: Automatically parses `<think>` tags emitted by reasoning models (like Qwen).
- **Concise Summaries**: Summarizes lengthy AI internal reasoning chains into readable bullet points.

### 6. 🎯 Interactive Follow-Up Suggestions
- **Contextual Next Steps**: Generates 3 intelligent, user-perspective follow-up prompt chips after every response.
- **Click-to-Continue**: Clicking any suggestion chip automatically populates and submits the follow-up prompt.

### 7. 💻 ChatGPT-Style Sticky Code Blocks
- **Syntax Highlighting**: Powered by Highlight.js with theme-matching syntax colors for all major languages.
- **Floating Copy Button**: Icon-only copy button floats stickily along the right edge of long code blocks while scrolling.

### 8. 🧠 Client-Side Memory & Persistent Storage
- **Automatic Fact Extraction**: Scans user inputs to detect and remember personal preferences, names, and facts (`memory.js`).
- **IndexedDB Session Management**: Client-side storage (`DB.js`) preserving full chat history locally.
- **Custom System Personas**: Editable assistant personality and system prompt configuration.

---

## 🛠️ Tech Stack

### **Backend**
- **Framework**: Python 3.11+, Flask
- **LLM Engine**: Groq SDK (OpenAI-compatible client)
- **Production Server**: Gunicorn WSGI (`gthread` multithreaded worker execution)

### **Frontend**
- **Structure & Styling**: HTML5, Tailwind CSS, Custom Glassmorphic CSS
- **Logic**: Vanilla JavaScript (ES6+)
- **Markdown & Code**: Marked.js, Highlight.js
- **Persistence**: IndexedDB, Web Storage API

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

## ⚙️ Installation & Setup

### **Prerequisites**
- Python 3.10 or higher
- A free **Groq API Key** from [console.groq.com/keys](https://console.groq.com/keys)

### **1. Clone & Set Up Project**
```bash
git clone https://github.com/YOUR_USERNAME/axon-ai-chatbot.git
cd axon-ai-chatbot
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

### **1-Click Render Deployment Blueprint**
This repository includes a pre-configured `render.yaml` blueprint and `Procfile`.

1. Push your repository to **GitHub**.
2. Log in to [Render.com](https://render.com) and click **New +** -> **Web Service**.
3. Connect your GitHub repository.
4. Set the Environment Variables in the Render Dashboard:
   - `GROQ_API_KEY`: `gsk_...`
   - `FLASK_SECRET_KEY`: `your_custom_secret_key`
5. Click **Deploy Web Service**!

---

## 👨‍💻 Author & Credits

Developed with ❤️ by **Muhammad Haseeb Ahmed**.

- **Application Name**: Axon AI
- **LLM Provider**: [Groq Cloud](https://groq.com)
- **License**: MIT License
