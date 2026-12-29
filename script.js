// ==================== LEVEL DATA ====================
const LEVELS = [
  {
    id: 1,
    code: "01",
    name: "Steam Basin",
    difficulty: "Easy",
    diffClass: "diff-easy",
    stars: 3,
    bestTime: "01:12",
    unlocked: true,
    description: "Gentle steam vents and wide landing rings. Ideal for calibrating your tilt control."
  },
  {
    id: 2,
    code: "02",
    name: "Brass Conduit",
    difficulty: "Easy",
    diffClass: "diff-easy",
    stars: 2,
    bestTime: "01:48",
    unlocked: true,
    description: "Cross-winds echo through giant copper pipes. Time your boosts between gusts."
  },
  {
    id: 3,
    code: "03",
    name: "Thermal Rift",
    difficulty: "Medium",
    diffClass: "diff-medium",
    stars: 1,
    bestTime: "02:34",
    unlocked: true,
    description: "Narrow geyser columns over boiling chasms. Stay centered to hold rotor balance."
  },
  {
    id: 4,
    code: "04",
    name: "Pressure Core",
    difficulty: "Medium",
    diffClass: "diff-medium",
    stars: 0,
    bestTime: "--:--",
    unlocked: true,
    description: "Rapid pressure spikes demand disciplined venting before every vertical ascent."
  },
  {
    id: 5,
    code: "05",
    name: "Magma Spire",
    difficulty: "Hard",
    diffClass: "diff-hard",
    stars: 0,
    bestTime: "--:--",
    unlocked: false,
    description: "Turbulent volcanic updrafts with shifting gimbal rings and crumbling ledges."
  },
  {
    id: 6,
    code: "06",
    name: "Aether Crown",
    difficulty: "Hard",
    diffClass: "diff-hard",
    stars: 0,
    bestTime: "--:--",
    unlocked: false,
    description: "The summit turbine. Master every geyser current to stabilize the final core."
  }
];

let selectedLevelId = 1;
let soundEnabled = true;
let launchTimer = null;

// ==================== SCREEN NAVIGATION ====================
const screens = document.querySelectorAll(".screen");

function showScreen(id) {
  if (launchTimer) {
    clearInterval(launchTimer);
    launchTimer = null;
  }

  if (id !== "game-screen" && window.GeyserGame) {
    window.GeyserGame.stop();
  }

  screens.forEach((screen) => {
    const isTarget = screen.id === id;
    screen.hidden = !isTarget;
    screen.classList.toggle("active", isTarget);
  });

  if (id === "levels-screen") {
    renderLevels();
  }
}

function getSelectedLevel() {
  return LEVELS.find((lvl) => lvl.id === selectedLevelId) || LEVELS[0];
}

function updateSelectedPreview() {
  const lvl = getSelectedLevel();
  const preview = document.getElementById("preview-level-name");
  if (preview) {
    preview.textContent = `${lvl.code} — ${lvl.name}`;
  }

  const detailTitle = document.getElementById("level-detail-title");
  const detailMeta = document.getElementById("level-detail-meta");
  if (detailTitle) detailTitle.textContent = `${lvl.code} — ${lvl.name}`;
  if (detailMeta) detailMeta.textContent = `Difficulty: ${lvl.difficulty} • Best: ${lvl.bestTime}`;
}

// ==================== LEVEL SELECT RENDERING ====================
function renderStars(count) {
  let html = "";
  for (let i = 0; i < 3; i++) {
    html += i < count ? "&#9733;" : '<span class="empty">&#9733;</span>';
  }
  return html;
}

function renderLevels() {
  const grid = document.getElementById("level-grid");
  const totalStarsEl = document.getElementById("total-stars");
  if (!grid) return;

  const totalStars = LEVELS.reduce((sum, l) => sum + l.stars, 0);
  if (totalStarsEl) {
    totalStarsEl.textContent = `${totalStars} / ${LEVELS.length * 3}`;
  }

  grid.innerHTML = "";
  LEVELS.forEach((level) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "level-card";
    if (!level.unlocked) card.classList.add("locked");
    if (level.id === selectedLevelId) card.classList.add("selected");
    card.setAttribute("role", "listitem");
    card.disabled = !level.unlocked;

    card.innerHTML = `
      <div class="level-top">
        <span class="level-num">SECTOR ${level.code}</span>
        <span class="level-difficulty ${level.diffClass}">${level.unlocked ? level.difficulty : "LOCKED"}</span>
      </div>
      <h3 class="level-name">${level.name}</h3>
      <p class="level-desc">${level.description}</p>
      <div class="level-meta-row">
        <span class="stars" aria-label="${level.stars} out of 3 stars">${level.unlocked ? renderStars(level.stars) : "&#128274;"}</span>
        <span class="best-time">${level.unlocked ? `BEST ${level.bestTime}` : "COMPLETE PREV."}</span>
      </div>
    `;

    card.addEventListener("click", () => {
      if (!level.unlocked) return;
      selectedLevelId = level.id;
      updateSelectedPreview();
      renderLevels();
    });

    grid.appendChild(card);
  });

  updateSelectedPreview();
}

// ==================== LAUNCH SEQUENCE ====================
function launchLevel() {
  const lvl = getSelectedLevel();
  const titleEl = document.getElementById("launch-level-title");
  const descEl = document.getElementById("launch-level-desc");
  const fillEl = document.getElementById("launch-meter-fill");
  const statusEl = document.getElementById("launch-status");

  if (titleEl) titleEl.textContent = `${lvl.code} — ${lvl.name}`;
  if (descEl) descEl.textContent = lvl.description;
  if (fillEl) fillEl.style.width = "0%";
  if (statusEl) statusEl.textContent = "Pressurizing thermal chamber...";

  showScreen("launch-screen");

  let progress = 0;
  const messages = [
    "Pressurizing thermal chamber...",
    "Aligning brass gimbal rings...",
    "Stabilizing geyser plume...",
    "Launching sector..."
  ];

  launchTimer = setInterval(() => {
    progress += 10;
    if (fillEl) fillEl.style.width = `${Math.min(progress, 100)}%`;

    if (progress < 35) statusEl.textContent = messages[0];
    else if (progress < 70) statusEl.textContent = messages[1];
    else if (progress < 100) statusEl.textContent = messages[2];
    else {
      statusEl.textContent = messages[3];
      clearInterval(launchTimer);
      launchTimer = null;
      showScreen("game-screen");
      if (window.GeyserGame) {
        window.GeyserGame.start(lvl);
      }
    }
  }, 45);
}

// ==================== EVENT WIRING ====================
document.getElementById("btn-start").addEventListener("click", launchLevel);
document.getElementById("btn-levels").addEventListener("click", () => showScreen("levels-screen"));
document.getElementById("btn-instructions").addEventListener("click", () => showScreen("instructions-screen"));
document.getElementById("btn-launch-selected").addEventListener("click", launchLevel);
const btnPause = document.getElementById("btn-pause");
if (btnPause) {
  btnPause.addEventListener("click", () => showScreen("title-screen"));
}

document.querySelectorAll("[data-target]").forEach((btn) => {
  btn.addEventListener("click", () => showScreen(btn.dataset.target));
});

const startFromInst = document.querySelector('[data-action="start-from-instructions"]');
if (startFromInst) {
  startFromInst.addEventListener("click", launchLevel);
}

const soundToggle = document.getElementById("sound-toggle");
soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
});

window.addEventListener("keydown", (event) => {
  const titleActive = !document.getElementById("title-screen").hidden;
  if (event.key === "Enter" && titleActive) {
    launchLevel();
  } else if (event.key === "Escape") {
    showScreen("title-screen");
  }
});

// ==================== ANIMATED STEAM & EMBER CANVAS ====================
const canvas = document.getElementById("bg-canvas");
const ctx = canvas.getContext("2d");

let width = 0;
let height = 0;
const particles = [];

function resizeCanvas() {
  width = canvas.width = window.innerWidth;
  height = canvas.height = window.innerHeight;
}

function spawnParticle() {
  const isEmber = Math.random() < 0.28;
  const spread = width * 0.65;
  return {
    x: width / 2 + (Math.random() - 0.5) * spread,
    y: height + Math.random() * 80,
    vx: (Math.random() - 0.5) * (isEmber ? 0.6 : 0.35),
    vy: -(isEmber ? 1.2 + Math.random() * 1.8 : 0.45 + Math.random() * 0.9),
    size: isEmber ? 1.5 + Math.random() * 2.5 : 18 + Math.random() * 44,
    alpha: isEmber ? 0.85 : 0.045 + Math.random() * 0.06,
    isEmber,
    life: 0,
    maxLife: isEmber ? 220 + Math.random() * 180 : 340 + Math.random() * 240
  };
}

function initParticles() {
  particles.length = 0;
  for (let i = 0; i < 65; i++) {
    const p = spawnParticle();
    p.y = Math.random() * height;
    particles.push(p);
  }
}

function animate() {
  ctx.clearRect(0, 0, width, height);

  // Subtle central geyser light beam from bottom
  const beam = ctx.createRadialGradient(width / 2, height * 0.98, 20, width / 2, height * 0.72, Math.max(width, height) * 0.55);
  beam.addColorStop(0, "rgba(255, 118, 43, 0.22)");
  beam.addColorStop(0.45, "rgba(95, 242, 255, 0.08)");
  beam.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life += 1;

    const fade = 1 - p.life / p.maxLife;
    if (p.life >= p.maxLife || p.y < -80) {
      particles[i] = spawnParticle();
      continue;
    }

    if (p.isEmber) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 190, 95, ${p.alpha * fade})`;
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
      grad.addColorStop(0, `rgba(170, 240, 255, ${p.alpha * fade})`);
      grad.addColorStop(1, "rgba(95, 242, 255, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  requestAnimationFrame(animate);
}

resizeCanvas();
initParticles();
updateSelectedPreview();
animate();
window.addEventListener("resize", resizeCanvas);
