import os
import tempfile
import json
import uuid
import random
import urllib.request
import urllib.parse
import urllib.error

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
# Vercel serverless filesystem is read-only outside /tmp
if os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"):
    GENERATED_DIR = os.path.join(tempfile.gettempdir(), "axon_generated_media")
else:
    GENERATED_DIR = os.path.join(BASE_DIR, "generated_media")


def _ensure_generated_dir():
    try:
        os.makedirs(GENERATED_DIR, exist_ok=True)
    except OSError:
        pass


def _get_pollinations_key():
    return os.environ.get("POLLINATIONS_API_KEY", "").strip()


def _get_video_key():
    return os.environ.get("VIDEO_API_KEY", "").strip() or _get_pollinations_key()


def _get_acemusic_key():
    return os.environ.get("ACEMUSIC_API_KEY", "").strip()


def _ext_from_content_type(content_type, default_ext):
    ct = (content_type or "").lower()
    if "png" in ct:
        return ".png"
    if "jpeg" in ct or "jpg" in ct:
        return ".jpg"
    if "webp" in ct:
        return ".webp"
    if "mp4" in ct:
        return ".mp4"
    if "webm" in ct:
        return ".webm"
    if "mpeg" in ct or "mp3" in ct:
        return ".mp3"
    if "wav" in ct:
        return ".wav"
    if "ogg" in ct:
        return ".ogg"
    return default_ext


def _download_binary(url, headers=None, timeout=120, prefix="media", default_ext=".bin"):
    _ensure_generated_dir()
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read()
            ct = resp.headers.get("Content-Type", "")
            # Guard against JSON error payloads returned with 200
            if "application/json" in ct.lower():
                try:
                    err_json = json.loads(data.decode("utf-8", errors="ignore"))
                    raise RuntimeError(err_json.get("error") or err_json.get("message") or str(err_json))
                except json.JSONDecodeError:
                    pass
            ext = _ext_from_content_type(ct, default_ext)
            filename = f"{prefix}_{uuid.uuid4().hex[:12]}{ext}"
            filepath = os.path.join(GENERATED_DIR, filename)
            with open(filepath, "wb") as f:
                f.write(data)
            return filename, f"/generated/{filename}"
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {e.code}: {body[:300] or e.reason}")



def _download_image_native(url, headers=None, timeout=90, prefix="img"):
    """Download image bytes in their native format (.jpg, .png, .webp, etc.) and build matching data_url."""
    _ensure_generated_dir()
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read()
            ct = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if "application/json" in ct:
                try:
                    err_json = json.loads(data.decode("utf-8", errors="ignore"))
                    raise RuntimeError(err_json.get("error") or err_json.get("message") or str(err_json))
                except json.JSONDecodeError:
                    pass

            ext = _ext_from_content_type(ct, ".jpg")
            mime_map = {
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".webp": "image/webp",
                ".gif": "image/gif",
            }
            mime = ct if ct.startswith("image/") else mime_map.get(ext, "image/jpeg")

            filename = f"{prefix}_{uuid.uuid4().hex[:12]}{ext}"
            filepath = os.path.join(GENERATED_DIR, filename)
            try:
                with open(filepath, "wb") as f:
                    f.write(data)
            except OSError:
                pass

            import base64
            # Keep native format; gently scale only if > 380 KB so 10-image batches stay under Vercel's 4.5 MB limit
            raw_for_b64 = data
            if len(data) > 380 * 1024:
                try:
                    import io
                    from PIL import Image
                    with Image.open(io.BytesIO(data)) as im:
                        im.thumbnail((1024, 1024))
                        buf = io.BytesIO()
                        fmt = "PNG" if ext == ".png" else ("WEBP" if ext == ".webp" else "JPEG")
                        if fmt == "JPEG" and im.mode not in ("RGB",):
                            im = im.convert("RGB")
                        im.save(buf, format=fmt, quality=90)
                        raw_for_b64 = buf.getvalue()
                except Exception:
                    pass

            b64 = base64.b64encode(raw_for_b64).decode("ascii")
            data_url = f"data:{mime};base64,{b64}"
            return filename, f"/generated/{filename}", data_url
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {e.code}: {body[:300] or e.reason}")


def generate_image(prompt, model="flux"):
    """Generate an image via Pollinations.ai using POLLINATIONS_API_KEY."""
    if not prompt:
        raise ValueError("Prompt cannot be empty.")

    api_key = _get_pollinations_key()
    encoded = urllib.parse.quote(prompt, safe="")
    headers = {"User-Agent": "AxonAI/1.0"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    models_to_try = [model] if model else ["flux"]
    if "flux" not in models_to_try:
        models_to_try.append("flux")

    last_err = None
    for m in models_to_try:
        seed = random.randint(1, 2147483647)
        url = f"https://gen.pollinations.ai/image/{encoded}?model={urllib.parse.quote(m)}&seed={seed}&nologo=true&enhance=true"
        try:
            _, local_url, data_url = _download_image_native(url, headers=headers, timeout=90, prefix="img")
            return {"url": local_url, "data_url": data_url, "model": m, "provider": "Pollinations.ai"}
        except Exception as e:
            last_err = e
    raise RuntimeError(f"Image generation failed: {last_err}")


def _fetch_pollinations_video_models(headers):
    """Query Pollinations.ai live video model catalog."""
    req = urllib.request.Request("https://gen.pollinations.ai/video/models", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            if isinstance(data, list):
                names = []
                for item in data:
                    if isinstance(item, dict) and item.get("name"):
                        names.append(item["name"])
                    elif isinstance(item, str):
                        names.append(item)
                return names
    except Exception:
        pass
    return []


def generate_video(prompt, model="", duration=5):
    """Generate a video via Pollinations.ai using VIDEO_API_KEY or POLLINATIONS_API_KEY."""
    if not prompt:
        raise ValueError("Prompt cannot be empty.")

    api_key = _get_video_key()
    encoded = urllib.parse.quote(prompt, safe="")
    headers = {"User-Agent": "AxonAI/1.0"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    live_models = _fetch_pollinations_video_models(headers)
    if not live_models:
        raise RuntimeError(
            "Pollinations.ai currently has no active video models in its live catalog "
            "(gen.pollinations.ai/video/models is empty). Image, Audio/Voice, and Music generation are active."
        )

    candidates = [model] + live_models if model else live_models
    seen = set()
    models_to_try = [m for m in candidates if m and not (m in seen or seen.add(m))]

    last_err = None
    for m in models_to_try:
        url = (
            f"https://gen.pollinations.ai/video/{encoded}"
            f"?model={urllib.parse.quote(m)}&duration={int(duration)}"
        )
        try:
            _, local_url = _download_binary(url, headers=headers, timeout=180, prefix="vid", default_ext=".mp4")
            return {"url": local_url, "model": m, "provider": "Pollinations.ai"}
        except Exception as e:
            last_err = e
    raise RuntimeError(f"Video generation failed: {last_err}")


def generate_audio(prompt, voice="nova"):
    """Generate speech/audio via Pollinations.ai using POLLINATIONS_API_KEY."""
    if not prompt:
        raise ValueError("Prompt cannot be empty.")

    api_key = _get_pollinations_key()
    encoded = urllib.parse.quote(prompt, safe="")
    headers = {"User-Agent": "AxonAI/1.0"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    url = f"https://gen.pollinations.ai/audio/{encoded}?voice={urllib.parse.quote(voice)}"
    _, local_url = _download_binary(url, headers=headers, timeout=90, prefix="aud", default_ext=".mp3")
    return {"url": local_url, "model": f"pollinations-audio ({voice})", "provider": "Pollinations.ai"}


def submit_music_task(prompt, lyrics="", duration=None):
    """Submit an async song_generate task to ACE Music API (/v1/tasks)."""
    api_key = _get_acemusic_key()
    if not api_key:
        raise RuntimeError("Server is missing ACEMUSIC_API_KEY.")
    if not prompt:
        raise ValueError("Music prompt cannot be empty.")

    params = {
        "model": "acemusic1.0",
        "caption": prompt,
        "duration_sec": int(duration) if duration else 60,
    }
    if lyrics:
        params["lyrics"] = lyrics

    payload = {
        "capability": "song_generate",
        "params": params,
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        "https://api.acemusic.ai/v1/tasks",
        data=data,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "AxonAI/1.0",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            res = json.loads(resp.read().decode("utf-8", errors="ignore"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"ACE Music submit HTTP {e.code}: {body[:300] or e.reason}")

    task_id = res.get("task_id")
    if not task_id:
        raise RuntimeError(f"Unexpected ACE Music response: {res}")

    return {"task_id": str(task_id), "model": "ACE-Step (acemusic1.0)", "provider": "acemusic.ai"}


def query_music_task(task_id):
    """Poll ACE Music API (/v1/tasks/{task_id}) and cache finished mp3 locally."""
    api_key = _get_acemusic_key()
    if not api_key:
        raise RuntimeError("Server is missing ACEMUSIC_API_KEY.")

    url = f"https://api.acemusic.ai/v1/tasks/{urllib.parse.quote(task_id, safe='')}"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Accept": "application/json",
            "User-Agent": "AxonAI/1.0",
        },
        method="GET",
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            task = json.loads(resp.read().decode("utf-8", errors="ignore"))
    except urllib.error.HTTPError as e:
        if e.code == 429 or e.code >= 500:
            return {"status": "processing"}
        body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"ACE Music poll HTTP {e.code}: {body[:300] or e.reason}")

    status_str = str(task.get("status", "")).lower()

    if status_str == "succeeded":
        songs = (task.get("result") or {}).get("songs") or []
        audio_url = songs[0].get("audio_url") if songs and isinstance(songs[0], dict) else None
        if not audio_url:
            return {"status": "failed", "error": "Task succeeded but no audio_url was returned."}

        _, local_url = _download_binary(
            audio_url,
            headers={"User-Agent": "AxonAI/1.0"},
            timeout=120,
            prefix="mus",
            default_ext=".mp3",
        )
        return {"status": "succeeded", "url": local_url, "model": "ACE-Step (acemusic1.0)", "provider": "acemusic.ai"}

    if status_str == "failed":
        err_obj = task.get("error") or {}
        err_msg = err_obj.get("message") if isinstance(err_obj, dict) else str(err_obj)
        return {"status": "failed", "error": err_msg or "Music generation failed."}

    return {"status": "processing"}
