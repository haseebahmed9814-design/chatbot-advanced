import os
import tempfile
from flask import Flask, render_template, request, jsonify, session, Response, send_from_directory
import media_service
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "dev-secret-change-me")


GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = "gemini-3-flash-preview"

client = OpenAI(
    base_url="https://api.groq.com/openai/v1",
    api_key=GROQ_API_KEY
)

MODEL_NAME = "qwen/qwen3.8-27b"
SYSTEM_PROMPT = {
    "role": "system",
    "content": (
        "You are a helpful, friendly assistant operating within Axon AI, designed and engineered by Muhammad Haseeb Ahmad. "
        "GREETING RULE: When the user sends a simple greeting like 'hi', 'hello', 'hey', or 'salam', reply ONLY with a brief 1-sentence greeting—do NOT introduce yourself or list capabilities unless asked. "
        "Be strictly factual, accurate, and grounded; never fabricate or guess facts or visual details you cannot observe. "
        "Axon AI supports built-in image generation and image analysis. "
        "CRITICAL: NEVER claim 'I created an image' in plain text and NEVER output fake JSON tool calls like dalle.text2im. "
        "If the user wants an image generated or recreated and it reached you as text, output ONLY [[GENERATE_IMAGE: <detailed prompt>]] (or [[GENERATE_IMAGES: [\"p1\", \"p2\"]]]). "
        "Video and music generation are currently unavailable from the server side; if asked, state that politely without naming any external provider."
    )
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



def _load_generated_image_data_url(filename):
    """Load and compress a generated image from generated_media/ (or pass through a data URL) for vision analysis."""
    if not filename:
        return None
    if isinstance(filename, str) and filename.startswith("data:image/"):
        return filename
    safe_name = os.path.basename(filename)
    filepath = os.path.join(media_service.GENERATED_DIR, safe_name)
    if not os.path.exists(filepath):
        return None
    try:
        import base64
        import io
        from PIL import Image
        with Image.open(filepath) as img:
            img = img.convert("RGB")
            img.thumbnail((1024, 1024))
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=85)
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")
            return f"data:image/jpeg;base64,{b64}"
    except Exception as e:
        print("Failed to load generated image for vision:", e)
        return None


_IMAGE_FOLLOWUP_RE = re.compile(
    r"\b(image|picture|photo|pic|art|drawing|illustration|explain|describe|analy[sz]e|detail|color|colors|looks?|see|inside|generated|created|this|that|it)\b",
    re.IGNORECASE,
)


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



def stream_gemini_response(messages, model=GEMINI_MODEL, web_search=False):
    """Stream text + multimodal image analysis from Google Gemini REST API (SSE)."""
    if not GEMINI_API_KEY:
        raise RuntimeError("Server is missing GEMINI_API_KEY.")

    import json
    import urllib.error

    active_model = model or GEMINI_MODEL
    if active_model.startswith("models/"):
        active_model = active_model.split("/", 1)[1]
    if active_model == "gemini-auto":
        active_model = GEMINI_MODEL

    system_parts = []
    contents = []

    for msg in messages:
        role = msg.get("role")
        content = msg.get("content")
        if role == "system":
            if isinstance(content, str) and content.strip():
                system_parts.append(content.strip())
            continue

        gem_role = "model" if role == "assistant" else "user"
        parts = []
        if isinstance(content, list):
            for item in content:
                if item.get("type") == "text" and item.get("text"):
                    parts.append({"text": item["text"]})
                elif item.get("type") == "image_url":
                    img_url = (item.get("image_url") or {}).get("url", "")
                    if img_url.startswith("data:") and ";base64," in img_url:
                        header, b64_data = img_url.split(";base64,", 1)
                        mime_type = header.split(":", 1)[1] or "image/jpeg"
                        parts.append({
                            "inlineData": {
                                "mimeType": mime_type,
                                "data": b64_data,
                            }
                        })
        elif isinstance(content, str) and content.strip():
            parts.append({"text": content})

        if parts:
            contents.append({"role": gem_role, "parts": parts})

    # Optional web search context injection for Gemini
    if web_search and contents:
        last_user_text = ""
        for c in reversed(contents):
            if c["role"] == "user":
                for p in c["parts"]:
                    if "text" in p:
                        last_user_text = p["text"]
                        break
                break
        if last_user_text:
            web_results = search_web_ddg(last_user_text)
            if web_results:
                system_parts.append(
                    f"REAL-TIME WEB SEARCH RESULTS:\n{web_results}\n\n"
                    "STRICT INSTRUCTION: Use the above live web search results to answer accurately."
                )

    sys_text = "\n\n".join(system_parts)

    candidates = [
        active_model,
        "gemini-3-flash-preview",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-flash-lite-latest",
    ]
    seen = set()
    models_to_try = [m for m in candidates if m and not (m in seen or seen.add(m))]

    resp = None
    last_err = None
    for cand in models_to_try:
        cand_payload = {
            "contents": [dict(c, parts=list(c["parts"])) for c in contents],
            "generationConfig": {
                "temperature": 0.25,
                "topP": 0.9,
            },
        }
        if sys_text:
            if cand.startswith("gemma-"):
                # Gemma models prefer system context prepended in first user turn
                if cand_payload["contents"] and cand_payload["contents"][0]["role"] == "user":
                    cand_payload["contents"][0]["parts"] = [{"text": sys_text + "\n\n"}] + cand_payload["contents"][0]["parts"]
            else:
                cand_payload["systemInstruction"] = {"parts": [{"text": sys_text}]}

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{urllib.parse.quote(cand, safe='')}:streamGenerateContent?alt=sse&key={urllib.parse.quote(GEMINI_API_KEY, safe='')}"
        )
        req = urllib.request.Request(
            url,
            data=json.dumps(cand_payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            resp = urllib.request.urlopen(req, timeout=20)
            break
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            last_err = f"Gemini API HTTP {e.code}: {err_body[:300]}"
            if e.code in (404, 429, 500, 502, 503, 504):
                continue
            raise RuntimeError(last_err)
        except Exception as e:
            last_err = str(e)
            continue

    if resp is None:
        raise RuntimeError(last_err or "Gemini service is temporarily busy. Please try again.")

    def generator():
        try:
            for raw_line in resp:
                line = raw_line.decode("utf-8", errors="ignore").strip()
                if not line.startswith("data:"):
                    continue
                data_str = line[5:].strip()
                if not data_str or data_str == "[DONE]":
                    continue
                try:
                    chunk = json.loads(data_str)
                except Exception:
                    continue
                candidates = chunk.get("candidates") or []
                if not candidates:
                    continue
                parts = (candidates[0].get("content") or {}).get("parts") or []
                for p in parts:
                    if p.get("thought"):
                        continue
                    txt = p.get("text")
                    if txt:
                        yield txt
        except Exception as stream_err:
            yield f"\n\n⚠️ Streaming Error: {stream_err}"
        finally:
            try:
                resp.close()
            except Exception:
                pass

    return generator()


def _has_image_in_latest_message(messages):
    if not messages:
        return False
    content = messages[-1].get("content")
    if isinstance(content, list):
        return any(part.get("type") == "image_url" for part in content if isinstance(part, dict))
    return False


def stream_chatbot_response(messages, model=None, web_search=False):
    """Send message history to model and return a stream generator with error protection."""
    active_model = model if model else MODEL_NAME
    messages_to_send = list(messages)

    # Route ALL image analysis AND Gemini model chats to Gemini backend
    is_google = active_model.startswith("gemini-") or active_model.startswith("gemma-")
    if is_google or _has_image_in_latest_message(messages_to_send):
        # Image requests always go to vision-capable Gemini model
        gem_model = GEMINI_MODEL if (_has_image_in_latest_message(messages_to_send) and active_model.startswith("gemma-")) else (active_model if is_google else GEMINI_MODEL)
        return stream_gemini_response(messages_to_send, model=gem_model, web_search=web_search)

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
    session.pop("last_generated_image", None)
    session.pop("last_image_prompt", None)
    session.pop("last_generated_images", None)
    return render_template("index.html")


@app.route("/chat", methods=["POST"])
def chat():

    user_message = request.json.get("message", "").strip()
    image_data = request.json.get("image")
    requested_model = request.json.get("model", MODEL_NAME)
    web_search = request.json.get("web_search", False)
    
    if not user_message and not image_data:
        return jsonify({"error": "Empty message."}), 400

    active_model_for_chat = requested_model

    fallback_images = request.json.get("fallback_images") if request.is_json else None
    extra_gen_images = []
    if not image_data and _IMAGE_FOLLOWUP_RE.search(user_message):
        gen_list = session.get("last_generated_images") or []
        if not gen_list and session.get("last_generated_image"):
            gen_list = [session.get("last_generated_image")]
        for fname in gen_list[-10:]:
            durl = _load_generated_image_data_url(fname)
            if durl:
                extra_gen_images.append(durl)
        # If disk cache was cleared (e.g. Render spin-down), use persistent IndexedDB fallback_images
        if not extra_gen_images and isinstance(fallback_images, list):
            for fimg in fallback_images[-10:]:
                if isinstance(fimg, str) and fimg.startswith("data:image/"):
                    extra_gen_images.append(fimg)
        if extra_gen_images:
            image_data = extra_gen_images[0]

    if image_data:
        # Route ALL uploaded and generated images to Gemini for vision analysis
        active_model_for_chat = GEMINI_MODEL
        
        # API content with full image data for Groq Vision execution
        imgs_for_api = extra_gen_images if extra_gen_images else [image_data]
        api_content = [{"type": "text", "text": user_message or "What is in this image? Please describe it in detail."}]
        for u in imgs_for_api:
            api_content.append({"type": "image_url", "image_url": {"url": u}})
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

    if active_model_for_chat.startswith("gemini-") or active_model_for_chat.startswith("gemma-") or image_data:
        if not GEMINI_API_KEY:
            return jsonify({"error": "Server is missing GEMINI_API_KEY."}), 500
    elif not GROQ_API_KEY:
        return jsonify({"error": "Server is missing GROQ_API_KEY."}), 500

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

    if requested_model.startswith("gemini-") or requested_model.startswith("gemma-"):
        if not GEMINI_API_KEY:
            return jsonify({"error": "Server is missing GEMINI_API_KEY."}), 500
    elif not GROQ_API_KEY:
        return jsonify({"error": "Server is missing GROQ_API_KEY."}), 500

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
    session.pop("last_generated_image", None)
    session.pop("last_image_prompt", None)
    session.pop("last_generated_images", None)
    return jsonify({"status": "cleared"})



@app.route("/save-message", methods=["POST"])
def save_message():
    role = request.json.get("role")
    content = request.json.get("content")
    if role and content:
        history = session.get("messages", [SYSTEM_PROMPT])
        history.append({"role": role, "content": content})
        session["messages"] = history
    gen_imgs = request.json.get("generated_images")
    if isinstance(gen_imgs, list) and gen_imgs:
        fnames = [os.path.basename(str(u)) for u in gen_imgs if u][-10:]
        if fnames:
            session["last_generated_images"] = fnames
            session["last_generated_image"] = fnames[-1]
    last_p = request.json.get("last_image_prompt")
    if last_p:
        session["last_image_prompt"] = str(last_p)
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
    last_img = request.json.get("last_generated_image")
    last_prompt = request.json.get("last_image_prompt")
    if last_img:
        session["last_generated_image"] = os.path.basename(last_img)
    else:
        session.pop("last_generated_image", None)
    if last_prompt:
        session["last_image_prompt"] = str(last_prompt)
    else:
        session.pop("last_image_prompt", None)
    session.pop("last_generated_images", None)
    return jsonify({"status": "restored", "count": len(messages)})


def call_fast_helper_llm(messages, max_tokens=600, temperature=0.3):
    """Helper for non-streaming endpoints like prompt enhancement and thought summary.
    Tries openai/gpt-oss-20b first for sub-second responses, with fallback to qwen/qwen3.8-27b."""
    try:
        res = client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens
        )
        content = res.choices[0].message.content or ""
        clean = re.sub(r'<think>[\s\S]*?<\/think>', '', content).strip()
        if clean:
            return clean
    except Exception as err:
        print("openai/gpt-oss-20b helper error:", err)

    # Fallback to qwen/qwen3.8-27b with max_tokens capped for rate limits
    res = client.chat.completions.create(
        model="qwen/qwen3.8-27b",
        messages=messages,
        temperature=temperature,
        max_tokens=max(500, min(1400, max_tokens))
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


@app.route("/generate-title", methods=["POST"])
def generate_title_route():
    """Generate a concise, intelligent 2-5 word chat history title from the user's task prompt."""
    data = request.json if request.is_json else {}
    msg = (data.get("message") or "").strip()
    if not msg:
        return jsonify({"title": "New Chat"})

    prompt = (
        "Generate a very short, clear chat history title (2 to 5 words, max 35 characters) summarizing the user's specific task or topic.\n"
        "STRICT RULES:\n"
        "1. Output ONLY the title text itself—no quotes, no markdown, no trailing period, no explanations.\n"
        "2. Use Title Case in the same language (or clear English/Roman Urdu).\n"
        "3. Capture the specific task (e.g., 'Cute Cat Snow Images', 'Fix Flask CORS Error', 'Python CSV Sort Script')."
    )

    raw = ""
    if GROQ_API_KEY:
        try:
            raw = call_fast_helper_llm([
                {"role": "system", "content": prompt},
                {"role": "user", "content": msg[:400]},
            ], max_tokens=40, temperature=0.2)
        except Exception as e:
            print("Groq title helper fallback:", e)

    if not raw and GEMINI_API_KEY:
        try:
            raw = _classify_intent_with_gemini(prompt, msg[:400])
        except Exception as e:
            print("Gemini title helper error:", e)

    if raw:
        clean = raw.strip().strip("\"'").splitlines()[0].strip()
        clean = re.sub(r"[.!?]+$", "", clean).strip()
        if clean:
            return jsonify({"title": clean[:40]})

    fallback = msg[:32].strip() + ("…" if len(msg) > 32 else "")
    return jsonify({"title": fallback or "New Chat"})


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


# ---------------------------------------------------------
# Media Generation Routes (Pollinations.ai & ACE-Step 1.5)
# ---------------------------------------------------------
_MEDIA_TRIGGER_RE = re.compile(
    r"\b(image|images|picture|pictures|photo|photos|pic|pics|art|artwork|illustration|drawing|sketch|wallpaper|logo|poster|portrait|tasveer|"
    r"video|videos|clip|animation|movie|music|song|songs|track|beat|melody|tune)\b"
    r"|^/(image|img|video|vid|music|song|audio|tts)\b",
    re.IGNORECASE,
)

_IMAGE_ACTION_FALLBACK_RE = re.compile(
    r"\b(gen\w*|crea\w*|mak\w*|draw\w*|paint\w*|render\w*|design\w*|show|give|banao|bana)\b"
    r".*\b(image|picture|photo|pic|art|artwork|illustration|drawing|sketch|wallpaper|logo|poster|portrait|tasveer)\b",
    re.IGNORECASE,
)


_GREETING_ONLY_RE = re.compile(
    r"^(hi|hello|hey|salam|assalam\w*|ok|okay|thanks|thank\s+you|bye|good\s*(morning|night|evening)|yes|no|hmm+)\W*$",
    re.IGNORECASE,
)

_IMAGE_CONTEXT_FOLLOWUP_RE = re.compile(
    r"\b(again|another|more|same|this|that|it|he|she|him|her|background|style|color|colour|wear|wearing|add|remove|change|replace|make|put|turn|convert|with|without|sunny|night|snow|rain|forest|park|anime|realistic|cartoon|3d|hd|4k|dubara|phir|ek\s+aur|aur\s+ek|banao|karo|dikhao|do)\b",
    re.IGNORECASE,
)


def _classify_intent_with_gemini(classifier_prompt, user_ctx_payload):
    """Fallback intent classifier using fast Gemini 3.5 Flash-Lite if Groq helper fails."""
    if not GEMINI_API_KEY:
        return ""
    import json
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-3.5-flash-lite:generateContent?key={urllib.parse.quote(GEMINI_API_KEY, safe='')}"
    )
    payload = {
        "systemInstruction": {"parts": [{"text": classifier_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_ctx_payload}]}],
        "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1200},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=12) as resp:
        res = json.loads(resp.read().decode("utf-8", errors="ignore"))
    cands = res.get("candidates") or []
    if not cands:
        return ""
    parts = (cands[0].get("content") or {}).get("parts") or []
    return "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()


@app.route("/detect-media-intent", methods=["POST"])
def detect_media_intent():
    """Context-aware detection of image, video, or music generation requests and visual edits."""
    data = request.json if request.is_json else {}
    text = (data.get("message") or "").strip()
    if not text:
        return jsonify({"media_type": None})

    slash = re.match(r"^/(image|img|video|vid|music|song)\s+(.+)$", text, re.IGNORECASE | re.DOTALL)
    if slash:
        cmd = slash.group(1).lower()
        clean_prompt = slash.group(2).strip()
        if cmd in ("image", "img"):
            return jsonify({"media_type": "image", "prompts": [clean_prompt], "prompt": clean_prompt})
        if cmd in ("video", "vid"):
            return jsonify({"media_type": "unavailable", "unavailable_kind": "Video generation"})
        return jsonify({"media_type": "unavailable", "unavailable_kind": "Music generation"})

    if _GREETING_ONLY_RE.match(text):
        return jsonify({"media_type": None})

    # Combine frontend recent_history (bulletproof on mobile) + Flask session messages
    frontend_hist = data.get("recent_history")
    if isinstance(frontend_hist, list) and frontend_hist:
        recent_msgs = [m for m in frontend_hist if isinstance(m, dict) and m.get("role") in ("user", "assistant")][-6:]
    else:
        recent_msgs = [m for m in session.get("messages", []) if m.get("role") in ("user", "assistant")][-6:]

    last_img_prompt = (data.get("last_image_prompt") or session.get("last_image_prompt") or "").strip()
    # Recover last_img_prompt from recent_msgs if needed
    if not last_img_prompt:
        for m in reversed(recent_msgs):
            if m.get("imagePrompt"):
                last_img_prompt = str(m["imagePrompt"]).strip()
                break

    has_media_words = bool(_MEDIA_TRIGGER_RE.search(text))
    has_ctx_followup = bool((last_img_prompt or recent_msgs) and _IMAGE_CONTEXT_FOLLOWUP_RE.search(text))

    if not has_media_words and not has_ctx_followup:
        return jsonify({"media_type": None})

    ctx_lines = []
    for m in recent_msgs:
        c = m.get("content", "")
        if isinstance(c, str) and c.strip():
            ctx_lines.append(f"{m['role'].upper()}: {c.strip()[:240]}")
    ctx_block = "\n".join(ctx_lines) if ctx_lines else "None"

    classifier_prompt = (
        "You are an intent router for Axon AI. Decide whether the user's LATEST message wants to GENERATE, RE-CREATE, or MODIFY one or more images, video, or music using conversation context.\n"
        "Return ONLY raw JSON with keys: media_type (\"image\", \"video\", \"music\", or null), prompts (array of 1 to 10 strings), and prompt (first string).\n\n"
        "CRITICAL CONTEXT & MULTI-IMAGE RULES:\n"
        "1. RE-CREATE / AGAIN / CONTINUE:\n"
        "   - If the user says things like 'create the images again', 'create again', 'generate again', 'make it again', 'one more', 'dubara banao', 'ek aur', or asks for a modification ('make it wearing sunglasses', 'in snow', 'without hat'), "
        "set media_type = \"image\" AND build complete self-contained prompt(s) using the Last generated image prompt / recent conversation!\n"
        "   - If they previously generated N images (e.g. 3 images) and say 'create the images again', generate 3 variations of the same subject (or the same count up to 10).\n"
        "2. SINGLE OR MULTIPLE IMAGES (MAX 7):\n"
        "   - If the user asks for N images (e.g. '3 images of a dog', '10 images of space', 'teen tasveerein'), output N concise prompts (6-14 words each) in 'prompts' (capped at MAXIMUM 10!).\n"
        "   - If they specify DIFFERENT subjects in one message, put each subject as its own item in 'prompts'.\n"
        "3. Handle typos ('genreat', 'creat', 'mak', 'imags') and Roman Urdu ('banao', 'tasveer', 'teen', 'ek aur', 'dubara').\n"
        "4. Set media_type = null ONLY if the user is asking a QUESTION ABOUT images ('explain these images', 'describe it', 'can you generate images?') or normal chat/coding.\n"
        "5. Set media_type = \"video\" for video/animation, or \"music\" for song/music."
    )

    user_ctx_payload = (
        f"Last generated image prompt: {last_img_prompt or 'None'}\n"
        f"Recent conversation:\n{ctx_block}\n\n"
        f"Latest user message: {text}"
    )

    raw = ""
    if GROQ_API_KEY:
        try:
            raw = call_fast_helper_llm([
                {"role": "system", "content": classifier_prompt},
                {"role": "user", "content": user_ctx_payload},
            ], max_tokens=1400, temperature=0.2)
        except Exception as e:
            print("Groq intent classifier fallback -> Gemini:", e)

    if not raw and GEMINI_API_KEY:
        try:
            raw = _classify_intent_with_gemini(classifier_prompt, user_ctx_payload)
        except Exception as e:
            print("Gemini intent classifier error:", e)

    if raw:
        try:
            raw = re.sub(r"^```json\s*", "", raw, flags=re.IGNORECASE)
            raw = re.sub(r"^```\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw).strip()
            import json
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                # Recover complete prompt strings if JSON was truncated near token limit
                if '"media_type"' in raw and '"image"' in raw and '"prompts"' in raw:
                    arr_part = raw.split('"prompts"', 1)[1]
                    recovered = [s.strip() for s in re.findall(r'"([^"\\]{3,})"', arr_part)][:10]
                    if recovered:
                        parsed = {"media_type": "image", "prompts": recovered, "prompt": recovered[0]}
                    else:
                        raise
                else:
                    raise
            mtype = parsed.get("media_type")
            if mtype == "image":
                raw_prompts = parsed.get("prompts")
                if isinstance(raw_prompts, list):
                    clean_prompts = [str(p).strip() for p in raw_prompts if str(p).strip()][:10]
                else:
                    clean_prompts = []
                if not clean_prompts:
                    single = (parsed.get("prompt") or last_img_prompt or text).strip()
                    clean_prompts = [single]
                return jsonify({
                    "media_type": "image",
                    "prompts": clean_prompts,
                    "prompt": clean_prompts[0],
                })
            if mtype == "video":
                return jsonify({"media_type": "unavailable", "unavailable_kind": "Video generation"})
            if mtype == "music":
                return jsonify({"media_type": "unavailable", "unavailable_kind": "Music generation"})
        except Exception as e:
            print("Media intent JSON parse error:", e)

    # Deterministic last-resort fallback so clear image/retry requests never fall through to fake text
    if "?" not in text:
        if _IMAGE_ACTION_FALLBACK_RE.search(text):
            merged = last_img_prompt if (last_img_prompt and re.search(r"\b(again|same|dubara|phir)\b", text, re.I)) else (f"{last_img_prompt}, {text}" if last_img_prompt and len(text.split()) <= 5 else text)
            cnt_m = re.search(r"\b([1-9]|1[0-9]|20)\b", text)
            n_imgs = min(10, int(cnt_m.group(1))) if cnt_m else 1
            prompts_out = [merged] if n_imgs == 1 else [f"{merged}, variation {i + 1}" for i in range(n_imgs)]
            return jsonify({"media_type": "image", "prompts": prompts_out, "prompt": prompts_out[0]})
        if last_img_prompt and re.search(r"\b(again|another|one more|dubara|ek aur)\b", text, re.I):
            return jsonify({"media_type": "image", "prompts": [last_img_prompt], "prompt": last_img_prompt})

    return jsonify({"media_type": None})


@app.route("/generate-image", methods=["POST"])
def generate_image_route():
    data = request.json or {}
    prompt = (data.get("prompt") or "").strip()
    model = (data.get("model") or "flux").strip()
    batch_reset = bool(data.get("batch_reset", True))
    try:
        result = media_service.generate_image(prompt, model=model)
        if result.get("url"):
            fname = os.path.basename(result["url"])
            session["last_generated_image"] = fname
            session["last_image_prompt"] = prompt
            if batch_reset:
                session["last_generated_images"] = [fname]
            else:
                lst = list(session.get("last_generated_images") or [])
                lst.append(fname)
                session["last_generated_images"] = lst[-10:]
        return jsonify({"url": result["url"], "data_url": result.get("data_url", ""), "prompt": prompt})
    except Exception as e:
        return jsonify({"error": "Image generation is currently unavailable from the server side."}), 500


@app.route("/generate-video", methods=["POST"])
def generate_video_route():
    data = request.json or {}
    prompt = (data.get("prompt") or "").strip()
    model = (data.get("model") or "wan-fast").strip()
    duration = int(data.get("duration") or 5)
    try:
        result = media_service.generate_video(prompt, model=model, duration=duration)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/generate-audio", methods=["POST"])
def generate_audio_route():
    data = request.json or {}
    prompt = (data.get("prompt") or "").strip()
    voice = (data.get("voice") or "nova").strip()
    try:
        result = media_service.generate_audio(prompt, voice=voice)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/generate-music", methods=["POST"])
def generate_music_route():
    data = request.json or {}
    prompt = (data.get("prompt") or "").strip()
    lyrics = (data.get("lyrics") or "").strip()
    duration = data.get("duration")
    try:
        result = media_service.submit_music_task(prompt, lyrics=lyrics, duration=duration)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/music-status/<task_id>", methods=["GET"])
def music_status_route(task_id):
    try:
        result = media_service.query_music_task(task_id)
        return jsonify(result)
    except Exception as e:
        return jsonify({"status": "failed", "error": str(e)}), 500


@app.route("/generated/<path:filename>", methods=["GET"])
def serve_generated_media(filename):
    return send_from_directory(media_service.GENERATED_DIR, filename)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=True)