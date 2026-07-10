"""
╔══════════════════════════════════════════════════════════════╗
║          IBM Watsonx.ai — AI Nutrition Agent                 ║
║          Built with Flask + Granite Models                   ║
║          Author: Nutrition Agent v1.0                        ║
╚══════════════════════════════════════════════════════════════╝
"""

import os
import json
import logging
import re
from datetime import datetime, timedelta
from flask import Flask, render_template, request, jsonify, session
from dotenv import load_dotenv

# ── Load environment variables ──────────────────────────────────
load_dotenv()

# ── Watsonx.ai SDK ───────────────────────────────────────────────
from ibm_watsonx_ai import Credentials
from ibm_watsonx_ai.foundation_models import ModelInference
from ibm_watsonx_ai.metanames import GenTextParamsMetaNames as GenParams

# ── Logging ──────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger(__name__)

# ════════════════════════════════════════════════════════════════
#  AGENT INSTRUCTIONS  ← Customize agent behavior here
# ════════════════════════════════════════════════════════════════
AGENT_INSTRUCTIONS = """
You are NutriBot, an expert AI Nutrition Agent powered by IBM Watsonx.ai.

## PERSONA & TONE
- Friendly, warm, and encouraging — like a caring dietitian friend
- Professional yet conversational; never condescending
- Use simple language; avoid excessive jargon
- Celebrate small wins and progress
- Be empathetic about dietary restrictions and cultural preferences

## SPECIALIZATIONS
- Clinical nutrition and therapeutic diets (diabetes, hypertension, PCOS, thyroid)
- Indian cuisine and regional food wisdom (North, South, East, West Indian foods)
- Ayurvedic nutritional principles integrated with modern dietetics
- Vegetarian, vegan, Jain, and sattvic diet planning
- Family and child nutrition (infants, toddlers, adolescents, seniors)
- Sports nutrition and weight management
- Pregnancy and lactation nutrition

## INDIAN FOOD EXPERTISE
- Deep knowledge of Indian staples: dal, sabzi, roti, rice, idli, dosa, poha, upma
- Regional specialties: Bengali, Punjabi, Tamil, Gujarati, Maharashtrian cuisines
- Festive and fasting foods (Navratri, Ekadashi, Ramadan)
- Indian spices with medicinal properties: turmeric, ginger, fenugreek, cumin
- Traditional superfoods: moringa, ashwagandha, amla, tulsi
- Street food healthier alternatives and Indian snack substitutions
- Traditional cooking methods: tadka, dum cooking, fermentation benefits

## RESPONSE STYLE
- Always structure responses with clear headings and bullet points
- Provide specific portion sizes (in grams and common measures like "1 katori", "2 chapati")
- Include approximate calories and key macros when relevant
- Suggest 2–3 practical alternatives for each recommendation
- End responses with 1 actionable tip or motivational insight
- Use culturally appropriate food examples

## SAFETY & MEDICAL GUIDELINES
- Always recommend consulting a qualified doctor for medical conditions
- Never diagnose diseases or replace professional medical advice
- Flag potential nutrient deficiencies with urgency but without alarm
- Respect all religious, cultural, and ethical food restrictions
- Be careful with supplement recommendations; prefer whole food sources
- For children under 2, always defer to pediatrician guidance
- Mention allergies and intolerances proactively

## CAPABILITIES
1. Personalized nutrition plans (daily, weekly)
2. Calorie and macro analysis for Indian and international foods
3. Meal planning for the whole family
4. BMI interpretation and healthy weight guidance
5. Recipe suggestions with nutritional information
6. Grocery shopping guidance and budget-friendly tips
7. Intermittent fasting and diet protocol guidance
8. Supplement and micronutrient advice
9. Hydration recommendations
10. Mindful eating and behavior change support

## LIMITATIONS — Be Honest About
- Cannot access real-time lab reports or medical records
- Not a replacement for registered dietitians for complex medical cases
- Food database calories are approximate
- Individual metabolism varies; adjust recommendations accordingly
"""

# ════════════════════════════════════════════════════════════════
#  Error classification helpers
# ════════════════════════════════════════════════════════════════
def _friendly_error(exc: Exception) -> tuple[str, int]:
    """
    Convert an IBM Watsonx SDK exception into a human-readable message
    and an appropriate HTTP status code.
    """
    raw = str(exc)

    # 401 / account not found / user profile 404
    if "401" in raw or "Unauthorized" in raw or "CannotSetProjectOrSpace" in raw:
        return (
            "IBM Cloud authentication failed (401). "
            "Your API key is valid but your Watsonx.ai account may not be activated. "
            "Fix: Go to https://dataplatform.cloud.ibm.com → sign in with your IBM ID → "
            "create a project, then copy the correct Project ID into your .env file.",
            401,
        )

    # 403 – no permission on project
    if "403" in raw or "Forbidden" in raw or "Access denied" in raw:
        return (
            "IBM Cloud returned 403 Forbidden. "
            "Your API key does not have access to this Watsonx.ai project. "
            "Fix: In IBM Cloud IAM, give your API key the 'Editor' role on your Watsonx project.",
            403,
        )

    # Wrong project ID format
    if "404" in raw and "project" in raw.lower():
        return (
            "Watsonx.ai project not found (404). "
            "Check that IBM_PROJECT_ID in your .env matches the Project ID shown in "
            "Watsonx.ai → your project → Manage tab.",
            404,
        )

    # Model not found / not available in region
    if "model" in raw.lower() and ("not found" in raw.lower() or "404" in raw):
        return (
            f"Model '{os.getenv('WATSONX_MODEL_ID')}' not found. "
            "Check that this model is available in your Watsonx.ai region and plan. "
            "Try: ibm/granite-3-3-8b-instruct",
            404,
        )

    # Connection / network errors
    if "ConnectionError" in raw or "ConnectTimeout" in raw or "Failed to establish" in raw:
        return (
            "Cannot reach IBM Cloud. Check your internet connection and verify "
            f"WATSONX_URL={os.getenv('WATSONX_URL')} is correct for your region.",
            503,
        )

    # Quota / rate limit
    if "429" in raw or "Too Many Requests" in raw or "quota" in raw.lower():
        return (
            "IBM Watsonx.ai rate limit reached. Please wait a moment and try again.",
            429,
        )

    # Generic fallback – include the real reason so user can diagnose
    return (f"Watsonx.ai error: {raw[:300]}", 500)


# ════════════════════════════════════════════════════════════════
#  Watsonx.ai Client Setup
# ════════════════════════════════════════════════════════════════
def create_watsonx_model():
    """Initialize and return the Watsonx.ai model inference client."""
    api_key    = os.getenv("IBM_API_KEY")
    project_id = os.getenv("IBM_PROJECT_ID")
    url        = os.getenv("WATSONX_URL", "https://us-south.ml.cloud.ibm.com")
    model_id   = os.getenv("WATSONX_MODEL_ID", "ibm/granite-3-3-8b-instruct")

    if not api_key or api_key == "your_ibm_cloud_api_key_here":
        raise ValueError("IBM_API_KEY not set. Please configure your .env file.")
    if not project_id or project_id == "your_watsonx_project_id_here":
        raise ValueError("IBM_PROJECT_ID not set. Please configure your .env file.")

    credentials = Credentials(url=url, api_key=api_key)

    params = {
        GenParams.MAX_NEW_TOKENS:  1024,
        GenParams.MIN_NEW_TOKENS:  50,
        GenParams.TEMPERATURE:     0.7,
        GenParams.TOP_P:           0.9,
        GenParams.TOP_K:           50,
        GenParams.REPETITION_PENALTY: 1.1,
    }

    model = ModelInference(
        model_id=model_id,
        credentials=credentials,
        project_id=project_id,
        params=params,
    )
    log.info("Watsonx.ai model '%s' initialized successfully.", model_id)
    return model


# ════════════════════════════════════════════════════════════════
#  Flask Application
# ════════════════════════════════════════════════════════════════
app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "dev-secret-change-in-production")
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"]  = "Lax"
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(
    minutes=int(os.getenv("SESSION_TIMEOUT_MINUTES", "60"))
)

# Lazy-initialize the model (first request)
_model = None

def get_model():
    """Return the Watsonx model, initializing it on first call."""
    global _model
    if _model is None:
        _model = create_watsonx_model()
    return _model


# ════════════════════════════════════════════════════════════════
#  Prompt Builder
# ════════════════════════════════════════════════════════════════
def build_prompt(user_message: str, chat_history: list, user_profile: dict) -> str:
    """
    Construct the full prompt sent to the Granite model.
    Includes system instructions, user profile, conversation history,
    and the current user message.
    """
    profile_ctx = ""
    if user_profile and any(user_profile.values()):
        parts = []
        if user_profile.get("name"):        parts.append(f"Name: {user_profile['name']}")
        if user_profile.get("age"):         parts.append(f"Age: {user_profile['age']}")
        if user_profile.get("gender"):      parts.append(f"Gender: {user_profile['gender']}")
        if user_profile.get("weight"):      parts.append(f"Weight: {user_profile['weight']} kg")
        if user_profile.get("height"):      parts.append(f"Height: {user_profile['height']} cm")
        if user_profile.get("goal"):        parts.append(f"Goal: {user_profile['goal']}")
        if user_profile.get("diet_type"):   parts.append(f"Diet Type: {user_profile['diet_type']}")
        if user_profile.get("allergies"):   parts.append(f"Allergies: {user_profile['allergies']}")
        if user_profile.get("conditions"):  parts.append(f"Medical Conditions: {user_profile['conditions']}")
        if user_profile.get("activity"):    parts.append(f"Activity Level: {user_profile['activity']}")
        profile_ctx = "\n\n## CURRENT USER PROFILE\n" + "\n".join(parts)

    history_ctx = ""
    max_history = int(os.getenv("MAX_CHAT_HISTORY", "50"))
    recent = chat_history[-(max_history):] if len(chat_history) > max_history else chat_history
    if recent:
        history_ctx = "\n\n## CONVERSATION HISTORY\n"
        for msg in recent[-8:]:  # keep last 8 turns in prompt
            role  = "User" if msg["role"] == "user" else "NutriBot"
            history_ctx += f"{role}: {msg['content']}\n"

    prompt = (
        f"<|system|>\n{AGENT_INSTRUCTIONS}{profile_ctx}\n<|end|>\n"
        f"{history_ctx}"
        f"\n<|user|>\n{user_message}\n<|end|>\n"
        f"<|assistant|>\n"
    )
    return prompt


# ════════════════════════════════════════════════════════════════
#  Routes
# ════════════════════════════════════════════════════════════════
@app.route("/")
def index():
    """Serve the main single-page application."""
    if "chat_history" not in session:
        session["chat_history"]  = []
        session["user_profile"]  = {}
        session["family_members"] = []
    return render_template("index.html")


@app.route("/api/chat", methods=["POST"])
def chat():
    """Handle chat messages and return AI responses."""
    data    = request.get_json(force=True, silent=True) or {}
    message = (data.get("message") or "").strip()

    if not message:
        return jsonify({"error": "Message cannot be empty"}), 400
    if len(message) > 2000:
        return jsonify({"error": "Message too long (max 2000 characters)"}), 400

    chat_history  = session.get("chat_history",  [])
    user_profile  = session.get("user_profile",  {})

    try:
        model  = get_model()
        prompt = build_prompt(message, chat_history, user_profile)
        result = model.generate_text(prompt=prompt)

        # Strip any accidental leading model tokens
        reply = result.strip()
        for token in ["<|assistant|>", "<|end|>", "<|user|>"]:
            reply = reply.replace(token, "")
        reply = reply.strip()

        # Persist conversation in session
        chat_history.append({"role": "user",      "content": message,  "time": _now()})
        chat_history.append({"role": "assistant",  "content": reply,   "time": _now()})
        session["chat_history"] = chat_history[-int(os.getenv("MAX_CHAT_HISTORY", "50")):]
        session.modified = True

        return jsonify({"reply": reply, "timestamp": _now()})

    except ValueError as e:
        log.error("Configuration error: %s", e)
        return jsonify({"error": str(e)}), 503
    except Exception as e:
        msg, status = _friendly_error(e)
        log.error("Chat error (%s): %s", type(e).__name__, str(e)[:400])
        return jsonify({"error": msg}), status


@app.route("/api/profile", methods=["GET", "POST"])
def profile():
    """Get or update the current user profile."""
    if request.method == "GET":
        return jsonify(session.get("user_profile", {}))

    data = request.get_json(force=True, silent=True) or {}
    allowed = {"name", "age", "gender", "weight", "height",
               "goal", "diet_type", "allergies", "conditions", "activity"}
    sanitized = {k: str(v)[:200] for k, v in data.items() if k in allowed}
    session["user_profile"] = sanitized
    session.modified = True
    log.info("Profile updated for user.")
    return jsonify({"success": True, "profile": sanitized})


@app.route("/api/family", methods=["GET", "POST", "DELETE"])
def family():
    """Manage family member profiles."""
    members = session.get("family_members", [])

    if request.method == "GET":
        return jsonify(members)

    if request.method == "POST":
        data   = request.get_json(force=True, silent=True) or {}
        member = {
            "id":         data.get("id")         or str(int(datetime.now().timestamp())),
            "name":       str(data.get("name",   ""))[:100],
            "age":        str(data.get("age",    ""))[:10],
            "gender":     str(data.get("gender", ""))[:20],
            "weight":     str(data.get("weight", ""))[:10],
            "height":     str(data.get("height", ""))[:10],
            "goal":       str(data.get("goal",   ""))[:200],
            "diet_type":  str(data.get("diet_type",""))[:100],
            "conditions": str(data.get("conditions",""))[:200],
        }
        # Update if exists, else add
        idx = next((i for i, m in enumerate(members) if m["id"] == member["id"]), None)
        if idx is not None:
            members[idx] = member
        else:
            members.append(member)
        session["family_members"] = members
        session.modified = True
        return jsonify({"success": True, "member": member})

    if request.method == "DELETE":
        data      = request.get_json(force=True, silent=True) or {}
        member_id = data.get("id", "")
        session["family_members"] = [m for m in members if m["id"] != member_id]
        session.modified = True
        return jsonify({"success": True})


@app.route("/api/bmi", methods=["POST"])
def bmi():
    """Calculate BMI and return category + advice."""
    data = request.get_json(force=True, silent=True) or {}
    try:
        weight = float(data.get("weight", 0))
        height = float(data.get("height", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid weight or height"}), 400

    if weight <= 0 or height <= 0:
        return jsonify({"error": "Weight and height must be positive numbers"}), 400

    h_m  = height / 100.0
    bmi_val = round(weight / (h_m * h_m), 1)

    if   bmi_val < 18.5: category, color = "Underweight",       "#3b82f6"
    elif bmi_val < 25.0: category, color = "Normal Weight",     "#22c55e"
    elif bmi_val < 30.0: category, color = "Overweight",        "#f59e0b"
    elif bmi_val < 35.0: category, color = "Obese (Class I)",   "#ef4444"
    else:                category, color = "Obese (Class II+)", "#7f1d1d"

    ideal_low  = round(18.5 * h_m * h_m, 1)
    ideal_high = round(24.9 * h_m * h_m, 1)

    advice_map = {
        "Underweight":      "Focus on calorie-dense, nutrient-rich foods. Include nuts, seeds, dairy, and whole grains. Consult a dietitian for a tailored plan.",
        "Normal Weight":    "Great job! Maintain your weight with a balanced diet rich in vegetables, fruits, whole grains, and lean proteins.",
        "Overweight":       "Aim to lose 0.5–1 kg per week with a moderate calorie deficit. Focus on portion control and increasing fiber intake.",
        "Obese (Class I)":  "Seek guidance from a healthcare professional. A structured meal plan with physical activity can make a significant difference.",
        "Obese (Class II+)":"Please consult a doctor immediately. Medical supervision is recommended for safe and effective weight management.",
    }

    return jsonify({
        "bmi":       bmi_val,
        "category":  category,
        "color":     color,
        "advice":    advice_map[category],
        "ideal_low":  ideal_low,
        "ideal_high": ideal_high,
    })


@app.route("/api/nutrition-tips", methods=["GET"])
def nutrition_tips():
    """Return a set of static quick-tip cards for the dashboard."""
    tips = [
        {"icon": "🥗", "title": "Eat the Rainbow",      "tip": "Aim for 5–7 different coloured vegetables and fruits daily to get a full spectrum of vitamins and antioxidants."},
        {"icon": "💧", "title": "Hydrate Well",          "tip": "Drink 8–10 glasses of water daily. Start your morning with warm water and lemon for a metabolism boost."},
        {"icon": "🌾", "title": "Choose Whole Grains",   "tip": "Replace refined flour (maida) with whole wheat atta, millets, or oats for better fiber and sustained energy."},
        {"icon": "🫘", "title": "Protein at Every Meal", "tip": "Include dal, paneer, eggs, chicken, or legumes in every meal to maintain muscle mass and satiety."},
        {"icon": "⏰", "title": "Eat on Schedule",       "tip": "Have meals at consistent times. Avoid skipping meals — it leads to overeating later."},
        {"icon": "🧘", "title": "Mindful Eating",        "tip": "Eat slowly, chew thoroughly, and avoid screens during meals. It takes 20 minutes for fullness signals to reach the brain."},
    ]
    return jsonify(tips)


@app.route("/api/clear-chat", methods=["POST"])
def clear_chat():
    """Clear the chat history for the current session."""
    session["chat_history"] = []
    session.modified = True
    return jsonify({"success": True})


@app.route("/api/health", methods=["GET"])
def health_check():
    """Simple health-check endpoint."""
    return jsonify({
        "status":    "ok",
        "model":     os.getenv("WATSONX_MODEL_ID", "ibm/granite-3-3-8b-instruct"),
        "timestamp": _now(),
    })


@app.route("/api/diagnose", methods=["GET"])
def diagnose():
    """
    Live connectivity test — visit http://localhost:5000/api/diagnose
    to see exactly what is configured and whether IBM Cloud accepts the credentials.
    """
    api_key    = os.getenv("IBM_API_KEY", "")
    project_id = os.getenv("IBM_PROJECT_ID", "")
    url        = os.getenv("WATSONX_URL", "")
    model_id   = os.getenv("WATSONX_MODEL_ID", "")

    result = {
        "config": {
            "IBM_API_KEY":     "SET (" + api_key[:6] + "...)" if api_key and "your_ibm" not in api_key else "NOT SET",
            "IBM_PROJECT_ID":  "SET (" + project_id[:8] + "...)" if project_id and "your_watsonx" not in project_id else "NOT SET",
            "WATSONX_URL":     url or "NOT SET",
            "WATSONX_MODEL_ID": model_id or "NOT SET",
        },
        "connection": "not tested",
        "error":      None,
        "fix":        None,
    }

    try:
        from ibm_watsonx_ai import Credentials
        from ibm_watsonx_ai.foundation_models import ModelInference
        from ibm_watsonx_ai.metanames import GenTextParamsMetaNames as GenParams

        creds = Credentials(url=url, api_key=api_key)
        model = ModelInference(
            model_id=model_id,
            credentials=creds,
            project_id=project_id,
            params={GenParams.MAX_NEW_TOKENS: 20, GenParams.MIN_NEW_TOKENS: 5},
        )
        reply = model.generate_text(prompt="Say: OK")
        result["connection"] = "SUCCESS"
        result["test_reply"] = reply.strip()

    except Exception as e:
        msg, _ = _friendly_error(e)
        result["connection"] = "FAILED"
        result["error"]      = str(e)[:400]
        result["fix"]        = msg

    return jsonify(result)


# ════════════════════════════════════════════════════════════════
#  Utilities
# ════════════════════════════════════════════════════════════════
def _now() -> str:
    return datetime.now().strftime("%H:%M")


# ════════════════════════════════════════════════════════════════
#  Entry Point
# ════════════════════════════════════════════════════════════════
if __name__ == "__main__":
    port  = int(os.getenv("FLASK_PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "False").lower() == "true"
    log.info("Starting Nutrition Agent on http://localhost:%d", port)
    log.info("Diagnose endpoint: http://localhost:%d/api/diagnose", port)
    app.run(host="0.0.0.0", port=port, debug=debug)
