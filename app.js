/**
 * NutriBot — Main Application JavaScript
 * Handles: Navigation, Chat, BMI, Meal Planner, Family Profiles, Profile
 * Powered by IBM Watsonx.ai
 */

"use strict";

/* ════════════════════════════════════════════════════════════
   STATE
════════════════════════════════════════════════════════════ */
const State = {
  currentSection:  "dashboard",
  chatHistory:     [],
  familyMembers:   [],
  userProfile:     {},
  mealPlansCount:  0,
  isSending:       false,
  darkMode:        localStorage.getItem("nutribot-theme") === "dark",
};

/* ════════════════════════════════════════════════════════════
   INIT
════════════════════════════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", () => {
  applyTheme(State.darkMode);
  initNavigation();
  initChat();
  initBMI();
  initMealPlanner();
  initFamilyProfiles();
  initProfile();
  loadNutritionTips();
  loadProfile();
  loadFamilyMembers();
  updateStats();
});

/* ════════════════════════════════════════════════════════════
   THEME (DARK / LIGHT MODE)
════════════════════════════════════════════════════════════ */
function applyTheme(dark) {
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  const icon = document.getElementById("darkModeIcon");
  if (icon) {
    icon.className = dark ? "bi bi-sun-fill" : "bi bi-moon-fill";
  }
  State.darkMode = dark;
  localStorage.setItem("nutribot-theme", dark ? "dark" : "light");
}

document.getElementById("darkModeToggle")?.addEventListener("click", () => {
  applyTheme(!State.darkMode);
});

/* ════════════════════════════════════════════════════════════
   NAVIGATION
════════════════════════════════════════════════════════════ */
function initNavigation() {
  document.querySelectorAll("[data-section]").forEach(link => {
    link.addEventListener("click", e => {
      e.preventDefault();
      showSection(link.dataset.section);
    });
  });
}

function showSection(name) {
  // Hide all sections
  document.querySelectorAll(".content-section").forEach(s => s.classList.remove("active"));
  // Show target
  const target = document.getElementById(`section-${name}`);
  if (target) target.classList.add("active");
  State.currentSection = name;

  // Update nav links (desktop + mobile)
  document.querySelectorAll("[data-section]").forEach(link => {
    link.classList.toggle("active", link.dataset.section === name);
  });

  // Scroll to top smoothly
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Expose globally (used by HTML onclick)
window.showSection = showSection;

/* ════════════════════════════════════════════════════════════
   NUTRITION TIPS (Dashboard)
════════════════════════════════════════════════════════════ */
async function loadNutritionTips() {
  const container = document.getElementById("tipCards");
  if (!container) return;
  try {
    const res  = await fetch("/api/nutrition-tips");
    const tips = await res.json();
    container.innerHTML = tips.map(tip => `
      <div class="col-md-6 col-lg-4">
        <div class="tip-card">
          <div class="tip-icon">${tip.icon}</div>
          <div class="tip-title">${escapeHtml(tip.title)}</div>
          <div class="tip-text">${escapeHtml(tip.tip)}</div>
        </div>
      </div>
    `).join("");
  } catch {
    container.innerHTML = `<div class="col-12 text-center text-muted py-3">
      <i class="bi bi-wifi-off me-2"></i>Could not load tips. Please refresh.
    </div>`;
  }
}

/* ════════════════════════════════════════════════════════════
   STATS UPDATE
════════════════════════════════════════════════════════════ */
function updateStats() {
  animateCount("statMessages", State.chatHistory.length);
  animateCount("statFamily",   State.familyMembers.length);
  animateCount("statMeals",    State.mealPlansCount);
  const bmiEl = document.getElementById("statBMI");
  if (bmiEl) {
    const w = parseFloat(State.userProfile.weight || 0);
    const h = parseFloat(State.userProfile.height || 0);
    if (w > 0 && h > 0) {
      const bmi = (w / ((h / 100) ** 2)).toFixed(1);
      bmiEl.textContent = bmi;
    }
  }
}

function animateCount(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  const start = parseInt(el.textContent) || 0;
  const steps = 20;
  const inc   = (target - start) / steps;
  let current = start;
  const timer = setInterval(() => {
    current += inc;
    el.textContent = Math.round(current);
    if (Math.abs(current - target) < 1) {
      el.textContent = target;
      clearInterval(timer);
    }
  }, 20);
}

/* ════════════════════════════════════════════════════════════
   CHAT
════════════════════════════════════════════════════════════ */
function initChat() {
  const input   = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");
  const clearBtn= document.getElementById("clearChatBtn");

  // Auto-resize textarea
  input?.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 150) + "px";
    document.getElementById("charCount").textContent = `${input.value.length}/2000`;
  });

  // Send on Enter (Shift+Enter = newline)
  input?.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  sendBtn?.addEventListener("click", sendMessage);
  clearBtn?.addEventListener("click", clearChat);
}

async function sendMessage() {
  if (State.isSending) return;
  const input = document.getElementById("chatInput");
  const msg   = input?.value.trim();
  if (!msg) return;

  State.isSending = true;
  toggleSendBtn(false);

  // Append user message
  appendMessage("user", msg);
  input.value = "";
  input.style.height = "auto";
  document.getElementById("charCount").textContent = "0/2000";

  // Hide suggestion chips after first message
  const chips = document.getElementById("chatSuggestions");
  if (chips) chips.style.display = "none";

  // Show typing indicator
  const typingId = appendTypingIndicator();
  scrollChatToBottom();

  try {
    const res  = await fetch("/api/chat", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ message: msg }),
    });
    const data = await res.json();

    removeTypingIndicator(typingId);

    if (data.error) {
      appendMessage("bot", `⚠️ **Error:** ${data.error}`, true);
    } else {
      appendMessage("bot", data.reply, false, data.timestamp);
      State.chatHistory.push({ role: "user", content: msg });
      State.chatHistory.push({ role: "assistant", content: data.reply });
      updateStats();
    }
  } catch (err) {
    removeTypingIndicator(typingId);
    appendMessage("bot", "⚠️ Network error. Please check your connection and try again.");
  }

  State.isSending = false;
  toggleSendBtn(true);
  scrollChatToBottom();
}

function appendMessage(role, content, isError = false, time = null) {
  const container = document.getElementById("chatMessages");
  const isBot     = role !== "user";
  const timeStr   = time || new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  const wrapper = document.createElement("div");
  wrapper.className = `message-wrapper ${isBot ? "bot-wrapper" : "user-wrapper"}`;

  const avatarIcon = isBot ? "bi-robot" : "bi-person-fill";
  const msgClass   = isBot ? "bot-message" : "user-message";

  wrapper.innerHTML = `
    <div class="message-avatar ${isBot ? "bot-avatar" : "user-avatar"}">
      <i class="bi ${avatarIcon}"></i>
    </div>
    <div class="message ${msgClass}">
      ${isBot ? markdownToHtml(content) : `<p class="mb-0">${escapeHtml(content)}</p>`}
      <div class="message-time">${timeStr}</div>
    </div>
  `;

  container.appendChild(wrapper);
  scrollChatToBottom();
}

function appendTypingIndicator() {
  const container = document.getElementById("chatMessages");
  const id        = "typing-" + Date.now();
  const wrapper   = document.createElement("div");
  wrapper.id        = id;
  wrapper.className = "message-wrapper bot-wrapper";
  wrapper.innerHTML = `
    <div class="message-avatar bot-avatar"><i class="bi bi-robot"></i></div>
    <div class="typing-indicator">
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
      <div class="typing-dot"></div>
    </div>
  `;
  container.appendChild(wrapper);
  return id;
}

function removeTypingIndicator(id) {
  document.getElementById(id)?.remove();
}

function scrollChatToBottom() {
  const container = document.getElementById("chatMessages");
  if (container) container.scrollTop = container.scrollHeight;
}

function toggleSendBtn(enabled) {
  const btn = document.getElementById("sendBtn");
  if (btn) btn.disabled = !enabled;
}

async function clearChat() {
  try {
    await fetch("/api/clear-chat", { method: "POST" });
  } catch { /* ignore */ }

  const container = document.getElementById("chatMessages");
  if (container) {
    container.innerHTML = `
      <div class="message-wrapper bot-wrapper">
        <div class="message-avatar bot-avatar"><i class="bi bi-robot"></i></div>
        <div class="message bot-message">
          <p class="mb-0">Chat cleared! 👋 How can I help you with your nutrition today?</p>
          <div class="message-time">Just now</div>
        </div>
      </div>`;
  }

  // Show suggestion chips again
  const chips = document.getElementById("chatSuggestions");
  if (chips) chips.style.display = "flex";

  State.chatHistory = [];
  updateStats();
  showToast("Chat cleared", "success");
}

// Fill the input without sending (for suggestion chips in dashboard)
function fillChat(text) {
  showSection("chat");
  setTimeout(() => {
    const input = document.getElementById("chatInput");
    if (input) {
      input.value = text;
      input.dispatchEvent(new Event("input"));
      input.focus();
    }
  }, 200);
}
window.fillChat = fillChat;

// Send a prompt immediately (for quick action buttons)
function sendQuickPrompt(text) {
  showSection("chat");
  setTimeout(() => {
    const input = document.getElementById("chatInput");
    if (input) {
      input.value = text;
      input.dispatchEvent(new Event("input"));
      sendMessage();
    }
  }, 300);
}
window.sendQuickPrompt = sendQuickPrompt;

/* ════════════════════════════════════════════════════════════
   BMI CALCULATOR
════════════════════════════════════════════════════════════ */
function initBMI() {
  document.getElementById("calculateBmiBtn")?.addEventListener("click", calculateBMI);
  buildBMIChart();
}

async function calculateBMI() {
  const weight = parseFloat(document.getElementById("bmiWeight")?.value || 0);
  const height = parseFloat(document.getElementById("bmiHeight")?.value || 0);
  const name   = document.getElementById("bmiName")?.value.trim();
  const age    = document.getElementById("bmiAge")?.value;
  const gender = document.getElementById("bmiGender")?.value;

  if (!weight || !height || weight <= 0 || height <= 0) {
    showToast("Please enter valid weight and height.", "error");
    return;
  }

  const btn = document.getElementById("calculateBmiBtn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Calculating...';

  try {
    const res  = await fetch("/api/bmi", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ weight, height }),
    });
    const data = await res.json();

    if (data.error) {
      showToast(data.error, "error");
      return;
    }

    displayBMIResult(data, name, age, gender);
    document.getElementById("statBMI").textContent = data.bmi;

    // Also set in profile
    if (weight) document.getElementById("profileWeight").value = weight;
    if (height) document.getElementById("profileHeight").value = height;

  } catch {
    showToast("BMI calculation failed. Try again.", "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-calculator me-2"></i>Calculate BMI';
  }
}

function displayBMIResult(data, name, age, gender) {
  const resultEl = document.getElementById("bmiResult");
  if (!resultEl) return;

  const gaugePercent = Math.min(100, Math.max(0, ((data.bmi - 10) / 30) * 100));
  const greeting     = name ? `<div class="mb-2 text-muted" style="font-size:0.85rem">Results for <strong>${escapeHtml(name)}</strong>${age ? `, Age ${escapeHtml(age)}` : ""}${gender ? ` (${escapeHtml(gender)})` : ""}</div>` : "";

  resultEl.innerHTML = `
    <div class="bmi-result-card">
      ${greeting}
      <div class="bmi-value" style="color:${data.color}">${data.bmi}</div>
      <div class="bmi-category" style="color:${data.color}">${escapeHtml(data.category)}</div>
      <div class="bmi-gauge">
        <div class="bmi-gauge-fill" style="width:${gaugePercent}%; background:${data.color}"></div>
      </div>
      <div class="bmi-ideal">
        <i class="bi bi-info-circle me-1"></i>
        Ideal weight for your height: <strong>${data.ideal_low} – ${data.ideal_high} kg</strong>
      </div>
      <div class="bmi-advice">
        <i class="bi bi-lightbulb-fill me-1" style="color:${data.color}"></i>
        ${escapeHtml(data.advice)}
      </div>
      <button class="btn btn-outline-custom w-100 mt-3" onclick="sendQuickPrompt('I have a BMI of ${data.bmi} (${data.category}). Give me a personalized nutrition plan.')">
        <i class="bi bi-chat-dots me-2"></i>Get Personalized Nutrition Advice
      </button>
    </div>
  `;

  resultEl.classList.remove("d-none");
}

function buildBMIChart() {
  const chart = document.querySelector(".bmi-chart");
  if (!chart) return;

  const categories = [
    { label: "Underweight", range: "< 18.5",    color: "#3b82f6" },
    { label: "Normal",      range: "18.5 – 24.9", color: "#22c55e" },
    { label: "Overweight",  range: "25 – 29.9",  color: "#f59e0b" },
    { label: "Obese I",     range: "30 – 34.9",  color: "#ef4444" },
    { label: "Obese II+",   range: "≥ 35",       color: "#7f1d1d" },
  ];

  chart.innerHTML = categories.map(c => `
    <div class="bmi-bar-visual">
      <div class="bmi-bar-dot" style="background:${c.color}"></div>
      <span class="bmi-bar-label">${c.label}</span>
      <span class="bmi-bar-range">${c.range}</span>
    </div>
  `).join("");
}

/* ════════════════════════════════════════════════════════════
   MEAL PLANNER
════════════════════════════════════════════════════════════ */
function initMealPlanner() {
  document.getElementById("generateMealPlanBtn")?.addEventListener("click", generateMealPlan);
}

async function generateMealPlan() {
  const duration   = document.getElementById("planDuration")?.value     || "7-day";
  const dietType   = document.getElementById("planDietType")?.value     || "balanced";
  const cuisine    = document.getElementById("planCuisine")?.value      || "Indian (Mixed)";
  const calories   = document.getElementById("planCalories")?.value     || "";
  const special    = document.getElementById("planSpecial")?.value.trim()|| "";
  const planFor    = document.getElementById("planFor")?.value          || "myself";

  const calStr = calories ? ` with a daily calorie target of ${calories} kcal` : "";
  const specStr = special ? ` Special requirements: ${special}.` : "";

  const prompt = `Create a detailed ${duration} ${dietType} meal plan for ${planFor}${calStr}. Cuisine preference: ${cuisine}.${specStr} Include breakfast, mid-morning snack, lunch, evening snack, and dinner for each day. Add approximate calories and key nutrients for each meal. Use Indian foods primarily. Format with clear day headings and meal sections.`;

  const output  = document.getElementById("mealPlanOutput");
  const btn     = document.getElementById("generateMealPlanBtn");

  output.innerHTML = `
    <div class="d-flex align-items-center justify-content-center py-5">
      <div class="text-center">
        <div class="spinner-border text-accent mb-3" role="status"></div>
        <p class="text-muted">Generating your personalized meal plan with IBM Watsonx.ai…</p>
      </div>
    </div>`;

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Generating...';

  try {
    const res  = await fetch("/api/chat", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ message: prompt }),
    });
    const data = await res.json();

    if (data.error) {
      output.innerHTML = `<div class="alert alert-danger m-0">${escapeHtml(data.error)}</div>`;
      return;
    }

    output.innerHTML = `<div class="meal-plan-content">${markdownToHtml(data.reply)}</div>`;
    State.mealPlansCount++;
    updateStats();
    showToast("Meal plan generated!", "success");

  } catch {
    output.innerHTML = `<div class="alert alert-danger m-0">Failed to generate meal plan. Please check your connection and try again.</div>`;
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-stars me-2"></i>Generate Meal Plan';
  }
}

/* ════════════════════════════════════════════════════════════
   FAMILY PROFILES
════════════════════════════════════════════════════════════ */
function initFamilyProfiles() {
  document.getElementById("saveFamilyMemberBtn")?.addEventListener("click", saveFamilyMember);
  document.getElementById("cancelFamilyEditBtn")?.addEventListener("click", cancelFamilyEdit);
  document.getElementById("familyNutritionAdviceBtn")?.addEventListener("click", getFamilyAdvice);
}

async function loadFamilyMembers() {
  try {
    const res  = await fetch("/api/family");
    State.familyMembers = await res.json();
    renderFamilyMembers();
    updateStats();
  } catch { /* ignore */ }
}

function renderFamilyMembers() {
  const container = document.getElementById("familyMembersList");
  if (!container) return;

  if (!State.familyMembers.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👨‍👩‍👧</div>
        <p>No family members added yet. Add your first family member to get started.</p>
      </div>`;
    return;
  }

  container.innerHTML = State.familyMembers.map(m => {
    const initials = (m.name || "?").charAt(0).toUpperCase();
    const meta     = [m.age ? `Age ${m.age}` : "", m.gender, m.diet_type].filter(Boolean).join(" · ");
    const goal     = m.goal ? `<div class="text-muted" style="font-size:0.72rem;margin-top:2px">🎯 ${escapeHtml(m.goal)}</div>` : "";
    const cond     = m.conditions && m.conditions.toLowerCase() !== "none"
      ? `<div class="text-muted" style="font-size:0.72rem">⚕️ ${escapeHtml(m.conditions)}</div>` : "";
    return `
      <div class="family-member-card">
        <div class="family-avatar">${initials}</div>
        <div class="family-info">
          <div class="family-name">${escapeHtml(m.name)}</div>
          <div class="family-meta">${escapeHtml(meta)}</div>
          ${goal}${cond}
        </div>
        <div class="family-actions">
          <button class="family-btn advice" title="Get AI advice" onclick="getMemberAdvice('${m.id}')">
            <i class="bi bi-stars"></i>
          </button>
          <button class="family-btn edit" title="Edit" onclick="editFamilyMember('${m.id}')">
            <i class="bi bi-pencil-fill"></i>
          </button>
          <button class="family-btn delete" title="Remove" onclick="deleteFamilyMember('${m.id}')">
            <i class="bi bi-trash3-fill"></i>
          </button>
        </div>
      </div>`;
  }).join("");
}

async function saveFamilyMember() {
  const name = document.getElementById("famName")?.value.trim();
  if (!name) { showToast("Name is required.", "error"); return; }

  const member = {
    id:         document.getElementById("familyMemberId")?.value || "",
    name,
    age:        document.getElementById("famAge")?.value         || "",
    gender:     document.getElementById("famGender")?.value      || "",
    weight:     document.getElementById("famWeight")?.value      || "",
    height:     document.getElementById("famHeight")?.value      || "",
    diet_type:  document.getElementById("famDietType")?.value    || "",
    goal:       document.getElementById("famGoal")?.value.trim() || "",
    conditions: document.getElementById("famConditions")?.value.trim() || "",
  };

  if (!member.id) member.id = String(Date.now());

  try {
    const res  = await fetch("/api/family", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(member),
    });
    const data = await res.json();

    if (data.success) {
      const exists = State.familyMembers.findIndex(m => m.id === member.id);
      if (exists >= 0) State.familyMembers[exists] = data.member;
      else             State.familyMembers.push(data.member);

      renderFamilyMembers();
      updateStats();
      resetFamilyForm();
      showToast(`${member.name} saved!`, "success");
    }
  } catch {
    showToast("Failed to save family member.", "error");
  }
}

function editFamilyMember(id) {
  const m = State.familyMembers.find(m => m.id === id);
  if (!m) return;

  document.getElementById("familyMemberId").value = m.id;
  document.getElementById("famName").value         = m.name        || "";
  document.getElementById("famAge").value          = m.age         || "";
  document.getElementById("famGender").value       = m.gender      || "";
  document.getElementById("famWeight").value       = m.weight      || "";
  document.getElementById("famHeight").value       = m.height      || "";
  document.getElementById("famDietType").value     = m.diet_type   || "";
  document.getElementById("famGoal").value         = m.goal        || "";
  document.getElementById("famConditions").value   = m.conditions  || "";

  document.getElementById("familyFormTitle").innerHTML =
    '<i class="bi bi-pencil-square me-2"></i>Edit Family Member';
  document.getElementById("cancelFamilyEditBtn").style.removeProperty("display");
  document.querySelector("[id='cancelFamilyEditBtn']")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

window.editFamilyMember = editFamilyMember;

function cancelFamilyEdit() {
  resetFamilyForm();
}

function resetFamilyForm() {
  document.getElementById("familyForm")?.reset();
  document.getElementById("familyMemberId").value = "";
  document.getElementById("familyFormTitle").innerHTML =
    '<i class="bi bi-person-plus me-2"></i>Add Family Member';
  document.getElementById("cancelFamilyEditBtn").style.setProperty("display", "none", "important");
}

async function deleteFamilyMember(id) {
  const m = State.familyMembers.find(m => m.id === id);
  if (!m || !confirm(`Remove ${m.name} from family profiles?`)) return;

  try {
    await fetch("/api/family", {
      method:  "DELETE",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ id }),
    });
    State.familyMembers = State.familyMembers.filter(m => m.id !== id);
    renderFamilyMembers();
    updateStats();
    showToast(`${m.name} removed.`, "info");
  } catch {
    showToast("Failed to remove member.", "error");
  }
}
window.deleteFamilyMember = deleteFamilyMember;

function getMemberAdvice(id) {
  const m = State.familyMembers.find(m => m.id === id);
  if (!m) return;
  const details = [
    `Name: ${m.name}`,
    m.age         ? `Age: ${m.age}`                    : "",
    m.gender      ? `Gender: ${m.gender}`              : "",
    m.weight      ? `Weight: ${m.weight} kg`           : "",
    m.height      ? `Height: ${m.height} cm`           : "",
    m.diet_type   ? `Diet: ${m.diet_type}`             : "",
    m.goal        ? `Goal: ${m.goal}`                  : "",
    m.conditions  ? `Conditions: ${m.conditions}`      : "",
  ].filter(Boolean).join(", ");
  sendQuickPrompt(`Give personalized nutrition advice for my family member. ${details}`);
}
window.getMemberAdvice = getMemberAdvice;

function getFamilyAdvice() {
  if (!State.familyMembers.length) {
    showToast("Add family members first.", "info");
    return;
  }
  const summary = State.familyMembers.map(m =>
    `${m.name} (${[m.age ? `Age ${m.age}` : "", m.gender, m.diet_type, m.conditions].filter(Boolean).join(", ")})`
  ).join("; ");
  sendQuickPrompt(`Create a comprehensive family meal plan for: ${summary}. Include all dietary needs and health conditions.`);
}

/* ════════════════════════════════════════════════════════════
   PROFILE
════════════════════════════════════════════════════════════ */
function initProfile() {
  document.getElementById("saveProfileBtn")?.addEventListener("click", saveProfile);
}

async function loadProfile() {
  try {
    const res  = await fetch("/api/profile");
    const data = await res.json();
    State.userProfile = data;
    populateProfileForm(data);
    updateStats();
  } catch { /* ignore */ }
}

function populateProfileForm(profile) {
  const fields = ["Name","Age","Gender","Weight","Height","Goal","DietType","Allergies","Conditions","Activity"];
  fields.forEach(f => {
    const el = document.getElementById(`profile${f}`);
    const key = f.charAt(0).toLowerCase() + f.slice(1).replace(/([A-Z])/g, c => `_${c.toLowerCase()}`);
    if (el && profile[key]) el.value = profile[key];
  });
}

async function saveProfile() {
  const profile = {
    name:       document.getElementById("profileName")?.value.trim()      || "",
    age:        document.getElementById("profileAge")?.value              || "",
    gender:     document.getElementById("profileGender")?.value           || "",
    weight:     document.getElementById("profileWeight")?.value           || "",
    height:     document.getElementById("profileHeight")?.value           || "",
    goal:       document.getElementById("profileGoal")?.value             || "",
    diet_type:  document.getElementById("profileDietType")?.value         || "",
    allergies:  document.getElementById("profileAllergies")?.value.trim() || "",
    conditions: document.getElementById("profileConditions")?.value.trim()|| "",
    activity:   document.getElementById("profileActivity")?.value         || "",
  };

  const btn = document.getElementById("saveProfileBtn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Saving...';

  try {
    const res  = await fetch("/api/profile", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(profile),
    });
    const data = await res.json();

    if (data.success) {
      State.userProfile = data.profile;
      updateStats();
      showToast("Profile saved! NutriBot will now personalize advice for you.", "success");
    }
  } catch {
    showToast("Failed to save profile.", "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-check2-circle me-2"></i>Save Profile';
  }
}

/* ════════════════════════════════════════════════════════════
   TOAST NOTIFICATIONS
════════════════════════════════════════════════════════════ */
function showToast(message, type = "info") {
  const icons = { success: "✅", error: "❌", info: "ℹ️" };
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast-custom toast-${type}`;
  toast.innerHTML = `<span>${icons[type] || "ℹ️"}</span> <span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(30px)";
    toast.style.transition = "all 0.3s ease";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

/* ════════════════════════════════════════════════════════════
   UTILITIES
════════════════════════════════════════════════════════════ */
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/**
 * Minimal Markdown → HTML converter for chat messages.
 * Handles: headers, bold, italic, inline code, code blocks, lists, hr, paragraphs.
 */
function markdownToHtml(md) {
  if (!md) return "";
  let html = escapeHtml(md);

  // Code blocks (``` ... ```)
  html = html.replace(/```[\w]*\n?([\s\S]*?)```/g, (_, code) =>
    `<pre style="background:var(--surface-3);padding:12px;border-radius:8px;overflow-x:auto;font-size:0.82em;margin:10px 0"><code>${code.trim()}</code></pre>`
  );

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Headers
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm,  '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm,   '<h1>$1</h1>');

  // Bold + italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.+?)\*\*/g,     '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g,         '<em>$1</em>');

  // HR
  html = html.replace(/^---$/gm, '<hr>');

  // Unordered lists
  html = html.replace(/^\s*[-*] (.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>(\n|$))+/g, m => `<ul>${m}</ul>`);

  // Ordered lists
  html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

  // Paragraphs (blank line separated)
  html = html
    .split(/\n{2,}/)
    .map(block => {
      block = block.trim();
      if (!block) return "";
      if (/^<(h[1-6]|ul|ol|li|pre|hr)/.test(block)) return block;
      return `<p>${block.replace(/\n/g, "<br>")}</p>`;
    })
    .join("\n");

  return html;
}
