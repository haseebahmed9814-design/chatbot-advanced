import os
import tempfile
from flask import Flask, render_template, request, jsonify, session, Response
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "dev-secret-change-me")


GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")

client = OpenAI(
    base_url="https://api.groq.com/openai/v1",
    api_key=GROQ_API_KEY
)

MODEL_NAME = "qwen/qwen3.8-27b"
SYSTEM_PROMPT = {
    "role": "system",
    "content": "You are a helpful, friendly assistant operating within Axon AI, an advanced AI chatbot platform designed and engineered by Muhammad Haseeb Ahmad."
}


import urllib.parse
import urllib.request
import re
from datetime import datetime


def search_web_ddg(query, max_results=4):
    if not query:
        return ""
    try:
        url = "https://html.duckduckgo.com/html/?q=" + urllib.parse.quote(query)
        req = urllib.request.Request(
            url, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}
        )
        with urllib.request.urlopen(req, timeout=5) as response:
            html = response.read().decode('utf-8', errors='ignore')
        
        snippets = re.findall(r'<a class="result__snippet[^>]*>(.*?)</a>', html, re.DOTALL)
        titles = re.findall(r'<a class="result__title[^>]*>(.*?)</a>', html, re.DOTALL)

        results = []
        for i in range(min(len(snippets), max_results)):
            clean_title = re.sub(r'<[^>]+>', '', titles[i]).strip() if i < len(titles) else "Result"
            clean_snippet = re.sub(r'<[^>]+>', '', snippets[i]).strip()
            results.append(f"- **{clean_title}**: {clean_snippet}")
        
        return "\n".join(results)
    except Exception as e:
        print("Web search error:", e)
        return ""


def sanitize_messages_for_model(messages, model):
    """Sanitize past history messages for models:
    1. For text-only models, convert image lists to text '[User attached an image]'.
    2. For vision models (Qwen 3.8 27B), retain image_url payload ONLY for the latest user message,
       and replace older past base64 images with '[Previously attached image]' to avoid 413 Payload Too Large."""
    is_vision = "qwen" in model.lower() or "vision" in model.lower()
    sanitized = []
    total_msgs = len(messages)
    
    for i, msg in enumerate(messages):
        is_latest_user_msg = (i == total_msgs - 1)
        role = msg.get("role")
        content = msg.get("content")
        
        if isinstance(content, list):
            if is_vision and is_latest_user_msg:
                # Latest message with Vision model -> keep full image payload
                sanitized.append({"role": role, "content": content})
            else:
                # Past message or text model -> extract text and replace image with label
                text_parts = []
                for part in content:
                    if part.get("type") == "text":
                        text_parts.append(part.get("text", ""))
                    elif part.get("type") == "image_url":
                        text_parts.append("[User attached an image]")
                sanitized.append({"role": role, "content": " ".join(text_parts).strip()})
        elif isinstance(content, dict):
            sanitized.append(dict(msg))
        else:
            sanitized.append({"role": role, "content": content})
            
    return sanitized


def stream_chatbot_response(messages, model=None, web_search=False):
    """Send message history to model and return a stream generator with error protection."""
    active_model = model if model else MODEL_NAME
    
    # For models with smaller context limits (e.g. groq/compound), cap history to recent messages
    if "compound" in active_model.lower() and len(messages) > 7:
        messages_to_send = [messages[0]] + messages[-6:]
    else:
        messages_to_send = list(messages)

    api_messages = sanitize_messages_for_model(messages_to_send, active_model)
    current_time_str = datetime.now().strftime("%A, %B %d, %Y %I:%M %p")
    time_context = f"\n\nSystem info: The current local date and time is {current_time_str}."
    
    # Append web search results if web search is enabled
    if web_search:
        last_user_msg = ""
        for m in reversed(api_messages):
            if m.get("role") == "user":
                content = m.get("content")
                if isinstance(content, str):
                    last_user_msg = content
                elif isinstance(content, list):
                    for part in content:
                        if part.get("type") == "text":
                            last_user_msg = part.get("text", "")
                            break
                break
        if last_user_msg:
            web_results = search_web_ddg(last_user_msg)
            if web_results:
                search_context = f"\n\nREAL-TIME WEB SEARCH RESULTS:\n{web_results}\n\nSTRICT INSTRUCTION: Use the above live web search results to answer the user accurately with up-to-date real-time information."
                if api_messages and api_messages[0].get("role") == "system":
                    sys_msg = dict(api_messages[0])
                    sys_msg["content"] += search_context
                    api_messages[0] = sys_msg
                else:
                    api_messages.insert(0, {
                        "role": "system",
                        "content": f"You are a helpful, friendly assistant.{search_context}"
                    })

    extra_args = {}
    if "qwen" in active_model.lower():
        # Groq free tier enforces 1000 Output Tokens Per Minute (OTPM) on qwen3.8-27b.
        extra_args["max_tokens"] = 800
        extra_args["temperature"] = 0.6
    else:
        extra_args["temperature"] = 0.7

    try:
        response = client.chat.completions.create(
            model=active_model,
            messages=api_messages,
            stream=True,
            **extra_args
        )
    except Exception as api_err:
        err_str = str(api_err)
        print("Chat Completions API error:", err_str)
        raise api_err
    
    def generator():
        try:
            for chunk in response:
                delta = chunk.choices[0].delta.content
                if delta:
                    yield delta
        except Exception as stream_err:
            err_str = str(stream_err)
            print("Streaming chunk error:", err_str)
            if "429" in err_str or "rate_limit" in err_str or "limit" in err_str:
                yield "\n\n⚠️ Groq Rate Limit Exceeded (429): Token limit reached. Please wait a few seconds or switch to GPT-OSS 120B / 20B."
            elif "413" in err_str or "too_large" in err_str:
                yield "\n\n⚠️ Context Limit Exceeded (413): The query or web search context was too large for this model. Try asking a shorter question or starting a new chat."
            else:
                yield f"\n\n⚠️ Streaming Error: {err_str}"
                
    return generator()



@app.route("/")
def home():
    # Start a fresh conversation each time the page loads
    session["messages"] = [SYSTEM_PROMPT]
    return render_template("index.html")


@app.route("/chat", methods=["POST"])
def chat():
    if not GROQ_API_KEY:
        return jsonify({"error": "Server is missing GROQ_API_KEY."}), 500

    user_message = request.json.get("message", "").strip()
    image_data = request.json.get("image")
    requested_model = request.json.get("model", MODEL_NAME)
    web_search = request.json.get("web_search", False)
    
    if not user_message and not image_data:
        return jsonify({"error": "Empty message."}), 400

    active_model_for_chat = requested_model

    if image_data:
        # qwen/qwen3.8-27b is the vision model on Groq API
        active_model_for_chat = "qwen/qwen3.8-27b"
        
        # API content with full image data for Groq Vision execution
        api_content = [
            {"type": "text", "text": user_message or "What is in this image? Please describe it in detail."},
            {
                "type": "image_url",
                "image_url": {"url": image_data}
            }
        ]
        # Session storage content (lightweight text ONLY, keeping Flask cookie < 1KB)
        session_content = user_message or "[User attached an image]"
    else:
        api_content = user_message or "Attached an image."
        session_content = user_message or "Attached an image."

    # Load session history
    history = session.get("messages", [SYSTEM_PROMPT])
    
    # Build history for Groq API request (includes heavy image for current request)
    api_history = list(history) + [{"role": "user", "content": api_content}]
    
    # Update Flask session with lightweight text content (NO heavy base64 strings)
    history.append({"role": "user", "content": session_content})
    session["messages"] = history

    try:
        stream = stream_chatbot_response(api_history, model=active_model_for_chat, web_search=web_search)
        return Response(stream, mimetype='text/plain')
    except Exception as e:
        error_str = str(e).lower()
        session["messages"] = history[:-1]
        print("Chat API Error:", e)
        if "429" in error_str or "rate_limit" in error_str or "limit" in error_str:
            return jsonify({"error": "Groq Rate Limit Exceeded (429): Token limit reached. Please wait a few seconds or switch to GPT-OSS 120B / 20B."}), 429
        elif "413" in error_str or "too_large" in error_str:
            return jsonify({"error": "Request Entity Too Large (413): The query or web search context was too large for this model."}), 413
        return jsonify({"error": f"API error: {str(e)}"}), 500





@app.route("/regenerate", methods=["POST"])
def regenerate():
    if not GROQ_API_KEY:
        return jsonify({"error": "Server is missing GROQ_API_KEY."}), 500

    history = session.get("messages", [SYSTEM_PROMPT])

    # Remove the last assistant reply so we can generate a fresh one
    # for the same last user message.
    if history and history[-1]["role"] == "assistant":
        history.pop()
        session["messages"] = history

    if not history or history[-1]["role"] != "user":
        return jsonify({"error": "Nothing to regenerate."}), 400

    requested_model = request.json.get("model", MODEL_NAME) if request.is_json else MODEL_NAME
    web_search = request.json.get("web_search", False) if request.is_json else False

    try:
        stream = stream_chatbot_response(history, model=requested_model, web_search=web_search)
        return Response(stream, mimetype='text/plain')
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/set-system-prompt", methods=["POST"])
def set_system_prompt():
    new_prompt = request.json.get("system_prompt", "").strip()
    if not new_prompt:
        return jsonify({"error": "System prompt cannot be empty."}), 400
    
    SYSTEM_PROMPT["content"] = new_prompt
    history = session.get("messages", [])
    if history and history[0].get("role") == "system":
        history[0]["content"] = new_prompt
    else:
        history.insert(0, {"role": "system", "content": new_prompt})
    session["messages"] = history
    return jsonify({"status": "updated", "system_prompt": new_prompt})


@app.route("/clear", methods=["POST"])
def clear():
    history = session.get("messages", [SYSTEM_PROMPT])
    current_system_prompt = history[0] if (history and history[0].get("role") == "system") else SYSTEM_PROMPT
    session["messages"] = [current_system_prompt]
    return jsonify({"status": "cleared"})



@app.route("/save-message", methods=["POST"])
def save_message():
    role = request.json.get("role")
    content = request.json.get("content")
    if role and content:
        history = session.get("messages", [SYSTEM_PROMPT])
        history.append({"role": role, "content": content})
        session["messages"] = history
    return jsonify({"status": "saved"})


@app.route("/restore-session", methods=["POST"])
def restore_session():
    """Restore a full conversation history into the Flask session.
    Called by the frontend when a user re-opens a past chat from the sidebar."""
    messages = request.json.get("messages", [])
    if not isinstance(messages, list):
        return jsonify({"error": "Invalid messages format."}), 400
    # Ensure there is always a system message at position 0
    if not messages or messages[0].get("role") != "system":
        messages.insert(0, SYSTEM_PROMPT)
    session["messages"] = messages
    return jsonify({"status": "restored", "count": len(messages)})


def call_fast_helper_llm(messages, max_tokens=600, temperature=0.3):
    """Helper for non-streaming endpoints like prompt enhancement and thought summary.
    Tries groq/compound-mini first for sub-second responses, with fallback to qwen/qwen3.8-27b."""
    try:
        res = client.chat.completions.create(
            model="groq/compound-mini",
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens
        )
        content = res.choices[0].message.content or ""
        clean = re.sub(r'<think>[\s\S]*?<\/think>', '', content).strip()
        if clean:
            return clean
    except Exception as err:
        print("groq/compound-mini helper error:", err)

    # Fallback to qwen/qwen3.8-27b with max_tokens capped for rate limits
    res = client.chat.completions.create(
        model="qwen/qwen3.8-27b",
        messages=messages,
        temperature=temperature,
        max_tokens=500
    )
    content = res.choices[0].message.content or ""
    clean = re.sub(r'<think>[\s\S]*?<\/think>', '', content).strip()
    return clean


@app.route("/summarize-thought", methods=["POST"])
def summarize_thought():
    thought_text = request.json.get("thought", "").strip()
    if not thought_text:
        return jsonify({"summary": ""})
    
    # Truncate giant thoughts to last 1500 chars where conclusion is made
    if len(thought_text) > 1500:
        thought_text = "..." + thought_text[-1500:]

    prompt = (
        "Summarize the following AI thought process into concise bullet points.\n"
        "STRICT RULES:\n"
        "1. Scale points according to thought length: For short thoughts, output ONLY 1 to 2 bullet points. For long thoughts, output 3 to max 4 bullet points. NEVER output 6 points for short thoughts.\n"
        "2. Each bullet point MUST be short and fit on a single line (max 8 to 12 words per line).\n"
        "3. Do NOT include any introductory text, titles, or explanations. Output ONLY the bullet points directly.\n\n"
        f"Thought process:\n{thought_text}"
    )
    try:
        summary = call_fast_helper_llm([{"role": "user", "content": prompt}], max_tokens=300, temperature=0.3)
        return jsonify({"summary": summary})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/enhance-prompt", methods=["POST"])
def enhance_prompt():
    if not GROQ_API_KEY:
        return jsonify({"error": "Server is missing GROQ_API_KEY."}), 500

    raw_prompt = request.json.get("prompt", "").strip()
    if not raw_prompt:
        return jsonify({"error": "Prompt is empty."}), 400

    system_instruction = (
        "You are an expert AI Prompt Optimizer. Your task is to transform user input into a detailed, high-quality prompt for an AI assistant.\n"
        "1. PRESERVE THE EXACT INPUT LANGUAGE (English, Urdu, or Roman Urdu). Never translate languages.\n"
        "2. Output ONLY the raw optimized prompt text without any introductory text, quotes, or commentary."
    )

    try:
        enhanced_text = call_fast_helper_llm([
            {"role": "system", "content": system_instruction},
            {"role": "user", "content": f"Input: '{raw_prompt}'\nOutput:"}
        ], max_tokens=600, temperature=0.3)

        # Clean quotes if model wraps in quotes
        if (enhanced_text.startswith("'") and enhanced_text.endswith("'")) or (enhanced_text.startswith('"') and enhanced_text.endswith('"')):
            enhanced_text = enhanced_text[1:-1].strip()
        return jsonify({"enhanced": enhanced_text})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/generate-suggestions", methods=["POST"])
def generate_suggestions():
    if not GROQ_API_KEY:
        return jsonify({"suggestions": []})

    last_assistant_msg = request.json.get("last_message", "").strip()
    if not last_assistant_msg:
        return jsonify({"suggestions": []})

    # Truncate giant replies to last 1000 chars for fast generation
    if len(last_assistant_msg) > 1000:
        last_assistant_msg = last_assistant_msg[:1000]

    system_prompt = (
        "Generate 3 short follow-up prompts strictly from THE USER'S PERSPECTIVE (e.g. 'Can you show an example?', 'Explain step 2').\n"
        "1. Output ONLY a raw JSON array of 3 short strings (max 4-7 words each).\n"
        "2. Match the exact language of the assistant response (English, Urdu, Roman Urdu).\n"
        "3. Do NOT include markdown formatting or commentary."
    )

    try:
        content = call_fast_helper_llm([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Assistant Response:\n{last_assistant_msg}"}
        ], max_tokens=400, temperature=0.6)

        # Clean JSON if model wrapped in code fences
        content = re.sub(r'^```json\s*', '', content, flags=re.IGNORECASE)
        content = re.sub(r'^```\s*', '', content)
        content = re.sub(r'\s*```$', '', content).strip()
        
        import json
        suggestions = json.loads(content)
        if isinstance(suggestions, list):
            return jsonify({"suggestions": suggestions[:3]})
        return jsonify({"suggestions": []})
    except Exception as e:
        print("Suggestion generation error:", e)
        return jsonify({"suggestions": []})


@app.route("/transcribe", methods=["POST"])


def transcribe():
    if not GROQ_API_KEY:
        return jsonify({"error": "Server is missing GROQ_API_KEY."}), 500

    if 'audio' not in request.files:
        return jsonify({"error": "No audio file provided."}), 400

    audio_file = request.files['audio']
    if audio_file.filename == '':
        return jsonify({"error": "No selected file."}), 400

    temp_path = None
    try:
        # Create a temporary file to save the audio
        fd, temp_path = tempfile.mkstemp(suffix=".webm")
        os.close(fd)
        audio_file.save(temp_path)

        with open(temp_path, "rb") as file:
            transcription = client.audio.transcriptions.create(
                file=(temp_path, file.read()),
                model="whisper-large-v3-turbo",
                response_format="json"
            )
        
        # Clean up the temp file
        os.remove(temp_path)
        
        return jsonify({"text": transcription.text})
    except Exception as e:
        # Attempt to clean up if exists
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=True)