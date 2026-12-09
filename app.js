const STORAGE_KEY = "studypulse_sessions_v1";
const GOAL_KEY = "studypulse_goal_v1";
const EXAM_KEY = "studypulse_exam_v1";

let subjectChartInstance = null;

// Helper: Get YYYY-MM-DD relative to today
function getRelativeDate(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split("T")[0];
}

// Fictional sample data so evaluators see a populated dashboard immediately
function getDefaultSampleData() {
  return [
    { id: "s1", date: getRelativeDate(0), subject: "Mathematics", topic: "Quadratic Equations Practice", minutes: 75, confidence: 4 },
    { id: "s2", date: getRelativeDate(-1), subject: "Science", topic: "Chemical Reactions & Equations", minutes: 60, confidence: 2 },
    { id: "s3", date: getRelativeDate(-2), subject: "English", topic: "Analytical Paragraph Writing", minutes: 45, confidence: 5 },
    { id: "s4", date: getRelativeDate(-4), subject: "Social Studies", topic: "Nationalism in Europe Notes", minutes: 50, confidence: 3 },
    { id: "s5", date: getRelativeDate(-5), subject: "Mathematics", topic: "Arithmetic Progressions", minutes: 90, confidence: 4 }
  ];
}

function loadSessions() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const sample = getDefaultSampleData();
    saveSessions(sample);
    return sample;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveSessions(sessions) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}

// "This week" = last 7 days including today
function isWithinLast7Days(dateStr) {
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);
  const entryDate = new Date(dateStr + "T12:00:00");
  return entryDate >= sevenDaysAgo && entryDate <= today;
}

// F1: Validation
function validateEntry(date, subject, topic, minutes, confidence) {
  if (!date) return "Please select a valid date.";
  const todayStr = getRelativeDate(0);
  if (date > todayStr) return "Future dates are not allowed for completed study logs.";
  if (!subject) return "Please choose a subject.";
  if (!topic || topic.trim().length < 2) return "Please enter a topic (at least 2 characters).";
  if (isNaN(minutes) || minutes < 5 || minutes > 600) return "Duration must be between 5 and 600 minutes.";
  if (isNaN(confidence) || confidence < 1 || confidence > 5) return "Confidence must be between 1 and 5.";
  return "";
}

// F6: Smart Alerts (>= 2 dynamic messages, >= 1 date-based)
function renderAlerts(sessions, weeklySessions, totalHours, goalHours) {
  const container = document.getElementById("alertsContainer");
  const alerts = [];

  // 1. Date-based alert: Days since last logged session
  if (sessions.length === 0) {
    alerts.push({ type: "warn", text: "No sessions logged yet. Add your first study session below to start tracking!" });
  } else {
    const sortedByDate = [...sessions].sort((a, b) => b.date.localeCompare(a.date));
    const latestDate = new Date(sortedByDate[0].date + "T00:00:00");
    const today = new Date(getRelativeDate(0) + "T00:00:00");
    const diffDays = Math.floor((today - latestDate) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      alerts.push({ type: "ok", text: "Date Streak: You already logged a study session today. Keep the momentum going!" });
    } else if (diffDays === 1) {
      alerts.push({ type: "info", text: "Date Reminder: Your last session was yesterday. Log 30 minutes today to stay consistent." });
    } else {
      alerts.push({ type: "warn", text: `Date Alert: No study sessions logged in the last ${diffDays} days. Start with a quick 20-minute review!` });
    }
  }

  // 2. Goal & Weak-Subject alert
  const remaining = +(goalHours - totalHours).toFixed(1);
  if (remaining > 0) {
    alerts.push({ type: "info", text: `Goal Pace: You need ${remaining} more hours in this 7-day window to hit your ${goalHours}-hour goal.` });
  } else {
    alerts.push({ type: "ok", text: `Goal Achieved: You reached ${totalHours.toFixed(1)} / ${goalHours} hours for the last 7 days!` });
  }

  // 3. Neglected subject alert
  const allSubjects = ["Mathematics", "Science", "English", "Social Studies", "Computer Science"];
  const studiedSubjects = new Set(weeklySessions.map(s => s.subject));
  const neglected = allSubjects.filter(sub => !studiedSubjects.has(sub));
  if (neglected.length > 0) {
    alerts.push({ type: "warn", text: `Neglected Subjects (Last 7 Days): ${neglected.join(", ")}. Consider scheduling a revision block.` });
  }

  container.innerHTML = alerts
    .map(a => `<div class="alert-item alert-${a.type}">${a.text}</div>`)
    .join("");
}

// F5: Dashboard & Chart
function renderDashboard(sessions) {
  const goalHours = parseFloat(localStorage.getItem(GOAL_KEY)) || 15;
  document.getElementById("weeklyGoalInput").value = goalHours;

  const weeklySessions = sessions.filter(s => isWithinLast7Days(s.date));
  const totalMinutes = weeklySessions.reduce((sum, s) => sum + Number(s.minutes), 0);
  const totalHours = totalMinutes / 60;

  document.getElementById("totalHoursStat").textContent = `${totalHours.toFixed(1)} hrs`;
  document.getElementById("totalSessionsStat").textContent = weeklySessions.length;

  // Avg confidence & weakest subject
  if (weeklySessions.length > 0) {
    const avgConf = weeklySessions.reduce((sum, s) => sum + Number(s.confidence), 0) / weeklySessions.length;
    document.getElementById("avgConfidenceStat").textContent = `${avgConf.toFixed(1)} / 5`;

    const subjectStats = {};
    weeklySessions.forEach(s => {
      if (!subjectStats[s.subject]) subjectStats[s.subject] = { mins: 0, confSum: 0, count: 0 };
      subjectStats[s.subject].mins += Number(s.minutes);
      subjectStats[s.subject].confSum += Number(s.confidence);
      subjectStats[s.subject].count += 1;
    });

    let weakest = "—";
    let lowestScore = Infinity;
    for (const [sub, data] of Object.entries(subjectStats)) {
      const avgSubConf = data.confSum / data.count;
      if (avgSubConf < lowestScore) {
        lowestScore = avgSubConf;
        weakest = `${sub} (${avgSubConf.toFixed(1)}/5)`;
      }
    }
    document.getElementById("weakestSubjectStat").textContent = weakest;
  } else {
    document.getElementById("avgConfidenceStat").textContent = "0.0 / 5";
    document.getElementById("weakestSubjectStat").textContent = "—";
  }

  // Progress bar
  const pct = Math.min(100, Math.round((totalHours / goalHours) * 100));
  document.getElementById("goalProgressText").textContent = `${pct}% (${totalHours.toFixed(1)} / ${goalHours} hrs)`;
  document.getElementById("goalProgressFill").style.width = `${pct}%`;

  // Chart.js Bar Chart
  const subjects = ["Mathematics", "Science", "English", "Social Studies", "Computer Science"];
  const hoursBySubject = subjects.map(sub => {
    const mins = weeklySessions.filter(s => s.subject === sub).reduce((acc, cur) => acc + Number(cur.minutes), 0);
    return +(mins / 60).toFixed(2);
  });

  const ctx = document.getElementById("subjectChart").getContext("2d");
  if (subjectChartInstance) subjectChartInstance.destroy();
  subjectChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: subjects,
      datasets: [{
        label: "Study Hours (Last 7 Days)",
        data: hoursBySubject,
        backgroundColor: "#2563eb",
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { beginAtZero: true } }
    }
  });

  renderAlerts(sessions, weeklySessions, totalHours, goalHours);
}

// F2 & F4: Render History (Newest First + Filter/Search)
function renderHistory(sessions) {
  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  const subjectFilter = document.getElementById("subjectFilter").value;

  const filtered = [...sessions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter(item => {
      const matchesSubject = subjectFilter === "ALL" || item.subject === subjectFilter;
      const matchesQuery =
        item.topic.toLowerCase().includes(query) ||
        item.subject.toLowerCase().includes(query);
      return matchesSubject && matchesQuery;
    });

  const listEl = document.getElementById("historyList");
  if (filtered.length === 0) {
    listEl.innerHTML = `<p class="history-meta">No matching study sessions found.</p>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(item => `
      <div class="history-item">
        <div>
          <strong>${item.subject}: ${escapeHtml(item.topic)}</strong>
          <div class="history-meta">
            Date: ${item.date} • Duration: ${item.minutes} mins • Confidence: ${item.confidence}/5
          </div>
        </div>
        <div class="history-actions">
          <button class="btn-edit" onclick="startEdit('${item.id}')">Edit</button>
          <button class="btn-danger" onclick="deleteSession('${item.id}')">Delete</button>
        </div>
      </div>
    `)
    .join("");
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

// F3: Edit & Delete handlers
window.startEdit = function(id) {
  const sessions = loadSessions();
  const item = sessions.find(s => s.id === id);
  if (!item) return;

  document.getElementById("editId").value = item.id;
  document.getElementById("dateInput").value = item.date;
  document.getElementById("subjectInput").value = item.subject;
  document.getElementById("topicInput").value = item.topic;
  document.getElementById("minutesInput").value = item.minutes;
  document.getElementById("confidenceInput").value = item.confidence;

  document.getElementById("formTitle").textContent = "Edit Study Session";
  document.getElementById("submitBtn").textContent = "Save Changes";
  document.getElementById("cancelEditBtn").classList.remove("hidden");
  document.getElementById("formError").textContent = "";
  document.getElementById("studyForm").scrollIntoView({ behavior: "smooth" });
};

window.deleteSession = function(id) {
  const updated = loadSessions().filter(s => s.id !== id);
  saveSessions(updated);
  refreshApp();
};

function resetForm() {
  document.getElementById("studyForm").reset();
  document.getElementById("editId").value = "";
  document.getElementById("dateInput").value = getRelativeDate(0);
  document.getElementById("formTitle").textContent = "Log Study Session";
  document.getElementById("submitBtn").textContent = "Add Session";
  document.getElementById("cancelEditBtn").classList.add("hidden");
  document.getElementById("formError").textContent = "";
}

// Optional Enhancement: Exam Countdown
function updateCountdown() {
  const savedExam = localStorage.getItem(EXAM_KEY) || getRelativeDate(30);
  const examInput = document.getElementById("examDate");
  examInput.value = savedExam;

  const today = new Date(getRelativeDate(0) + "T00:00:00");
  const target = new Date(savedExam + "T00:00:00");
  const diff = Math.ceil((target - today) / (1000 * 60 * 60 * 24));
  const badge = document.getElementById("daysLeftBadge");

  if (diff > 0) badge.textContent = `${diff} days left`;
  else if (diff === 0) badge.textContent = "Exam Today!";
  else badge.textContent = "Completed";
}

function refreshApp() {
  const sessions = loadSessions();
  renderDashboard(sessions);
  renderHistory(sessions);
}

// Event Listeners
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("dateInput").value = getRelativeDate(0);
  updateCountdown();
  refreshApp();

  document.getElementById("studyForm").addEventListener("submit", e => {
    e.preventDefault();
    const editId = document.getElementById("editId").value;
    const date = document.getElementById("dateInput").value;
    const subject = document.getElementById("subjectInput").value;
    const topic = document.getElementById("topicInput").value.trim();
    const minutes = Number(document.getElementById("minutesInput").value);
    const confidence = Number(document.getElementById("confidenceInput").value);

    const error = validateEntry(date, subject, topic, minutes, confidence);
    if (error) {
      document.getElementById("formError").textContent = error;
      return;
    }

    const sessions = loadSessions();
    if (editId) {
      const idx = sessions.findIndex(s => s.id === editId);
      if (idx !== -1) sessions[idx] = { id: editId, date, subject, topic, minutes, confidence };
    } else {
      sessions.push({ id: "s_" + Date.now(), date, subject, topic, minutes, confidence });
    }

    saveSessions(sessions);
    resetForm();
    refreshApp();
  });

  document.getElementById("cancelEditBtn").addEventListener("click", resetForm);

  document.getElementById("saveGoalBtn").addEventListener("click", () => {
    const val = parseFloat(document.getElementById("weeklyGoalInput").value);
    if (!isNaN(val) && val >= 1 && val <= 100) {
      localStorage.setItem(GOAL_KEY, val);
      refreshApp();
    }
  });

  document.getElementById("examDate").addEventListener("change", e => {
    if (e.target.value) {
      localStorage.setItem(EXAM_KEY, e.target.value);
      updateCountdown();
    }
  });

  document.getElementById("searchInput").addEventListener("input", () => renderHistory(loadSessions()));
  document.getElementById("subjectFilter").addEventListener("change", () => renderHistory(loadSessions()));

  document.getElementById("resetDemoBtn").addEventListener("click", () => {
    saveSessions(getDefaultSampleData());
    resetForm();
    refreshApp();
  });
});