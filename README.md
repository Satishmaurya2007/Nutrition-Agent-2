# NutriBot — AI-Powered Nutrition Agent
> Built with **Python Flask** + **IBM Watsonx.ai Granite Models**

[![Python 3.9+](https://img.shields.io/badge/Python-3.9+-blue.svg)](https://python.org)
[![Flask 3.0](https://img.shields.io/badge/Flask-3.0-green.svg)](https://flask.palletsprojects.com)
[![IBM Watsonx.ai](https://img.shields.io/badge/IBM-Watsonx.ai-0f62fe.svg)](https://www.ibm.com/watsonx)

---

## ✨ Features

| Feature | Details |
|---|---|
| 🤖 **AI Chat** | Real-time nutrition Q&A powered by IBM Granite models |
| 🍽️ **Meal Planner** | Personalized weekly/daily Indian & international meal plans |
| ⚖️ **BMI Calculator** | BMI calculation with category + personalized advice |
| 👨‍👩‍👧 **Family Profiles** | Per-member nutrition tracking for the whole family |
| 👤 **Personal Profile** | Context-aware AI responses based on your health data |
| 🌙 **Dark Mode** | Persistent light/dark theme toggle |
| 📱 **Mobile Responsive** | Full Bootstrap 5 responsive design |
| 🇮🇳 **Indian Food Expertise** | Deep knowledge of Indian cuisine, regional dishes, spices |

---

## 🗂️ Project Structure

```
Nutrition 1/
├── app.py                  ← Flask backend + Watsonx.ai integration
├── requirements.txt        ← Python dependencies
├── .env.example            ← Environment variable template
├── .env                    ← Your credentials (DO NOT commit)
├── README.md               ← This file
├── templates/
│   └── index.html          ← Single-page application template
└── static/
    ├── css/
    │   └── style.css       ← Custom styles, dark mode, animations
    └── js/
        └── app.js          ← Frontend logic (chat, BMI, meal plan, family)
```

---

## 🚀 Quick Start

### 1. Prerequisites

- Python 3.9 or higher
- An **IBM Cloud account** with Watsonx.ai access
- An active **IBM Watsonx.ai project**

### 2. Get IBM Credentials

1. Log in to [IBM Cloud](https://cloud.ibm.com)
2. Create an **API Key**: Manage → Access (IAM) → API Keys → Create
3. Go to [IBM Watsonx.ai](https://dataplatform.cloud.ibm.com/wx/home)
4. Create or open a project → Copy the **Project ID** from the project settings

### 3. Clone & Install

```bash
# Clone or download the project
cd "Nutrition 1"

# Create a virtual environment (recommended)
python -m venv venv

# Activate it
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt
```

### 4. Configure Environment

```bash
# Copy the example file
copy .env.example .env       # Windows
cp .env.example .env         # macOS/Linux

# Edit .env with your credentials
notepad .env                  # Windows
nano .env                     # macOS/Linux
```

Fill in:
```env
IBM_API_KEY=your_actual_ibm_api_key
IBM_PROJECT_ID=your_actual_project_id
WATSONX_URL=https://us-south.ml.cloud.ibm.com
WATSONX_MODEL_ID=ibm/granite-3-3-8b-instruct
FLASK_SECRET_KEY=some_long_random_string_here
```

### 5. Run the Application

```bash
python app.py
```
http://localhost:5000
Open your browser: ****

---

## 🧠 Customizing the AI Agent

The `AGENT_INSTRUCTIONS` block at the top of `app.py` controls the agent's personality and behavior. No Watsonx.ai dashboard changes needed — just edit the file:

```python
# In app.py — find AGENT_INSTRUCTIONS
AGENT_INSTRUCTIONS = """
You are NutriBot, an expert AI Nutrition Agent...

## PERSONA & TONE
- Friendly, warm, and encouraging...

## SPECIALIZATIONS
- Add or remove specializations here

## INDIAN FOOD EXPERTISE
- Customize regional preferences

## SAFETY & MEDICAL GUIDELINES
- Adjust safety rules here
...
"""
```

### Common Customizations

| What to change | Where in AGENT_INSTRUCTIONS |
|---|---|
| Agent name/tone | `## PERSONA & TONE` |
| Diet specialization | `## SPECIALIZATIONS` |
| Regional cuisine focus | `## INDIAN FOOD EXPERTISE` |
| Safety disclaimers | `## SAFETY & MEDICAL GUIDELINES` |
| Response format | `## RESPONSE STYLE` |
| Language (add Hindi) | `## PERSONA & TONE` → Add "respond in Hindi when asked" |

### Changing the AI Model

Edit `.env`:
```env
# Fast & accurate (recommended)
WATSONX_MODEL_ID=ibm/granite-3-3-8b-instruct

# Larger, more capable
WATSONX_MODEL_ID=ibm/granite-13b-instruct-v2

# Meta Llama (alternative)
WATSONX_MODEL_ID=meta-llama/llama-3-1-8b-instruct
```

### Tuning Response Quality

In `app.py`, find `create_watsonx_model()` and adjust:
```python
params = {
    GenParams.MAX_NEW_TOKENS:  1024,   # Longer responses: increase to 2048
    GenParams.TEMPERATURE:     0.7,    # More creative: 0.9 | More factual: 0.3
    GenParams.TOP_P:           0.9,
}
```

---

## 🌐 API Reference

All endpoints return JSON.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Serve the web app |
| `POST` | `/api/chat` | Send a message `{message: "..."}` |
| `GET/POST` | `/api/profile` | Get or update user profile |
| `GET/POST/DELETE` | `/api/family` | Manage family member profiles |
| `POST` | `/api/bmi` | Calculate BMI `{weight, height}` |
| `GET` | `/api/nutrition-tips` | Get dashboard tip cards |
| `POST` | `/api/clear-chat` | Clear session chat history |
| `GET` | `/api/health` | Health check |

---

## ☁️ Deployment

### Option A — Gunicorn (Linux/macOS Production)

```bash
pip install gunicorn
gunicorn -w 2 -b 0.0.0.0:5000 --timeout 120 app:app
```

### Option B — IBM Code Engine

```bash
# Install IBM Cloud CLI + Code Engine plugin
ibmcloud login --apikey $IBM_API_KEY
ibmcloud ce project select --name my-nutrition-project

# Create the app
ibmcloud ce application create \
  --name nutribot \
  --image icr.io/myns/nutribot:latest \
  --env-from-secret nutribot-secrets \
  --min-scale 1 --max-scale 3
```

### Option C — Docker

```dockerfile
# Dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 5000
CMD ["gunicorn", "-w", "2", "-b", "0.0.0.0:5000", "--timeout", "120", "app:app"]
```

```bash
docker build -t nutribot .
docker run -p 5000:5000 --env-file .env nutribot
```

### Option D — Railway / Render / Heroku

1. Push to GitHub (without `.env`!)
2. Set environment variables in the platform dashboard
3. Set start command: `gunicorn app:app`

---

## 🔐 Security Notes

- Never commit `.env` to Git — it is in `.gitignore`
- Use a strong random `FLASK_SECRET_KEY` in production
- Set `FLASK_DEBUG=False` in production
- Use HTTPS in production (reverse proxy with Nginx or platform-provided)
- Session data is server-side only; no credentials in the browser

---

## 🛠️ Troubleshooting

| Error | Fix |
|---|---|
| `IBM_API_KEY not set` | Check your `.env` file exists and has the correct key |
| `401 Unauthorized` | API key is wrong or expired — regenerate from IBM Cloud |
| `404 Not Found (project)` | Check `IBM_PROJECT_ID` in `.env` |
| `Model not found` | Ensure the model is available in your region and plan |
| `Connection refused` | Check `WATSONX_URL` matches your IBM Cloud region |
| Slow responses | Reduce `MAX_NEW_TOKENS` or switch to a smaller model |

---

## 📦 Dependencies

| Package | Purpose |
|---|---|
| `flask` | Web framework |
| `ibm-watsonx-ai` | IBM Watsonx.ai SDK |
| `python-dotenv` | `.env` file loader |
| `gunicorn` | Production WSGI server |

---

## 📄 License

MIT License — Free for personal and commercial use.

---

*Made with ❤️ using IBM Watsonx.ai + Flask*
