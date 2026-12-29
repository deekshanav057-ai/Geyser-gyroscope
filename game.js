// ==================== GEYSER GYROSCOPE GAMEPLAY ENGINE ====================
// Features: Platform stabilization puzzle, collision detection, steam vent
// obstacles, live scoring system, completion sequence, vent-steam gimbal
// rings, keyboard/mouse/gyroscope controls, and Web Audio SFX.

(function () {
  const canvas = document.getElementById("game-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;

  // HUD & Overlay references
  const hudLevel = document.getElementById("hud-level");
  const hudCores = document.getElementById("hud-cores");
  const hudPlats = document.getElementById("hud-plats");
  const hudScore = document.getElementById("hud-score");
  const hudTimer = document.getElementById("hud-timer");
  const hudTemp = document.getElementById("hud-temp");
  const hudEnergy = document.getElementById("hud-energy");
  const hudHull = document.getElementById("hud-hull");
  const hudTilt = document.getElementById("hud-tilt");
  const hudPressureFill = document.getElementById("hud-pressure-fill");
  const btnGyro = document.getElementById("btn-gyro");
  const btnVent = document.getElementById("btn-vent");

  const pauseOverlay = document.getElementById("pause-overlay");
  const clearOverlay = document.getElementById("clear-overlay");
  const clearStars = document.getElementById("clear-stars");
  const clearTime = document.getElementById("clear-time");
  const clearScore = document.getElementById("clear-score");
  const victoryOverlay = document.getElementById("victory-overlay");
  const victoryStars = document.getElementById("victory-stars");
  const victoryTime = document.getElementById("victory-time");
  const victoryScore = document.getElementById("victory-score");

  // Web Audio synthesizer
  let audioCtx = null;
  let soundOn = true;

  function ensureAudio() {
    if (!soundOn) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", gainVal = 0.08, endFreq = null) {
    const ac = ensureAudio();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, ac.currentTime + duration);
    gain.gain.setValueAtTime(gainVal, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration);
  }

  function formatTime(sec) {
    const total = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  // Game state
  let running = false;
  let paused = false;
  let cleared = false;
  let rafId = null;
  let lastTime = 0;
  let elapsed = 0;
  let missionCountdown = 90;
  let score = 0;
  let combo = 1;
  let parTime = 45;
  let tempPhase = "WARM";
  let currentLevel = null;

  // Input state (Dual Gyroscope: Primary = A/D/Space, Secondary = J/L/I, Q = Emergency Cool)
  const keys = { left: false, right: false, up: false, vent: false, cool: false, left2: false, right2: false, up2: false };
  const pointer = { active: false, down: false, x: W / 2, y: H / 2 };
  const gyro = { enabled: false, gamma: 0, beta: 0 };

  // Player gyroscope character
  const player = {
    x: W / 2,
    y: H * 0.58,
    vx: 0,
    vy: 0,
    radius: 26,
    tilt: 0,
    angularVel: 0,
    gimbalOuter: 0,
    gimbalMid: 0,
    gimbalInner: 0,
    pressure: 18,
    overheated: false,
    boostActive: false,
    ventActive: false,
    groundedPlatform: null,
    hitFlash: 0
  };

  // Secondary Gyroscope Character (Independent rotation & calibration)
  const drone = {
    x: W * 0.65,
    y: H * 0.58,
    vx: 0,
    vy: 0,
    radius: 21,
    tilt: 0,
    angularVel: 0,
    gimbalOuter: 0,
    gimbalMid: 0,
    boostActive: false,
    groundedPlatform: null
  };

  // Environment entities
  let geysers = [];
  let platforms = [];
  let dividers = []; // Split-pathway rock/basalt structures
  let hazards = [];  // Steam vent obstacles
  let waves = [];    // Steam pressure waves
  let waveTimer = 0;
  let lightningTimer = 3.5;
  let lightningBolt = null;
  let quakeTimer = 7.0;
  let quakeTime = 0;
  let syncEruptionTimer = 11.0;
  let syncEruptionTime = 0;
  let rocks = [];
  let valves = [];
  let switches = [];
  let bridge = { x: W * 0.5, y: H * 0.42, width: 150, active: false, extend: 0 };
  let lock = { x: W * 0.5, y: H * 0.19, radius: 18, angle: 0, unlocked: false };
  let checkpoints = [];
  let respawnPos = { x: W * 0.35, y: H * 0.58 };
  let hull = 100;
  let energy = 100;
  let cores = [];
  let particles = [];
  let collectedCores = 0;
  let ventCooldownSfx = 0;
  const beacon = { x: W / 2, y: 68, radius: 28, active: false };

  function hideOverlays() {
    if (pauseOverlay) pauseOverlay.hidden = true;
    if (clearOverlay) clearOverlay.hidden = true;
    if (victoryOverlay) victoryOverlay.hidden = true;
  }

  function setupLevel(level) {
    currentLevel = level;
    collectedCores = 0;
    elapsed = 0;
    missionCountdown = 75 + level.id * 10;
    score = 0;
    combo = 1;
    parTime = 42 + level.id * 6;
    tempPhase = "WARM";
    paused = false;
    cleared = false;
    particles = [];
    beacon.active = false;
    hideOverlays();

    player.x = W * 0.35;
    player.y = H * 0.58;
    player.vx = 0;
    player.vy = 0;
    player.tilt = 0;
    player.angularVel = 0;
    player.pressure = 18;
    player.overheated = false;
    player.groundedPlatform = null;
    player.hitFlash = 0;

    drone.x = W * 0.65;
    drone.y = H * 0.58;
    drone.vx = 0;
    drone.vy = 0;
    drone.tilt = 0;
    drone.angularVel = 0;
    drone.groundedPlatform = null;

    const strengthBoost = 1 + (level.id - 1) * 0.08;
    const isHard = level.id >= 5;
    const isMid = level.id >= 3;

    waves = [];
    waveTimer = 2.2;
    quakeTimer = 6.5;
    quakeTime = 0;
    syncEruptionTimer = 10.0;
    syncEruptionTime = 0;
    rocks = [];

    // Mechanical Puzzle Systems: Pressure Valves, Switches, Rotating Lock, Steam Bridge
    valves = [
      { x: W * 0.14, y: H * 0.68, radius: 16, spin: 0, open: false },
      { x: W * 0.86, y: H * 0.68, radius: 16, spin: 0, open: false }
    ];
    switches = [
      { x: W * 0.34, y: H * 0.42, radius: 13, active: false },
      { x: W * 0.66, y: H * 0.42, radius: 13, active: false }
    ];
    bridge = { x: W * 0.5, y: H * 0.42, width: 150, active: false, extend: 0 };
    lock = { x: W * 0.5, y: H * 0.19, radius: 18, angle: 0, unlocked: false };
    checkpoints = [
      { x: W * 0.24, y: H * 0.52, active: false },
      { x: W * 0.76, y: H * 0.52, active: false }
    ];
    respawnPos = { x: W * 0.35, y: H * 0.58 };
    hull = 100;
    energy = 100;

    // 5 staggered geysers across the basin
    geysers = [
      { x: W * 0.12, width: isHard ? 58 : 70, strength: 390 * strengthBoost, phase: 0 },
      { x: W * 0.31, width: isHard ? 64 : 76, strength: 430 * strengthBoost, phase: 0.9 },
      { x: W * 0.5, width: isHard ? 80 : 96, strength: 520 * strengthBoost, phase: 1.8 },
      { x: W * 0.69, width: isHard ? 64 : 76, strength: 430 * strengthBoost, phase: 2.7 },
      { x: W * 0.88, width: isHard ? 58 : 70, strength: 390 * strengthBoost, phase: 3.6 }
    ];

    // Split-pathway basalt divider in center-lower basin
    dividers = [
      { x: W * 0.5 - 22, y: H * 0.38, w: 44, h: H * 0.25 }
    ];

    // Multiple platforms: balancing + moving structures across split pathways
    platforms = [
      { baseX: W * 0.5, baseY: H * 0.78, x: W * 0.5, y: H * 0.78, width: isHard ? 135 : 165, angle: 0.12, angularVel: 0, maxAngle: 0.42, stabProgress: 0, stabilized: false, moveX: 0, moveY: 0, speed: 0, phase: 0, dx: 0, dy: 0 },
      { baseX: W * 0.24, baseY: H * 0.58, x: W * 0.24, y: H * 0.58, width: isHard ? 110 : 130, angle: -0.15, angularVel: 0, maxAngle: 0.42, stabProgress: 0, stabilized: false, moveX: 28, moveY: 0, speed: 1.1, phase: 0, dx: 0, dy: 0 },
      { baseX: W * 0.76, baseY: H * 0.58, x: W * 0.76, y: H * 0.58, width: isHard ? 110 : 130, angle: 0.15, angularVel: 0, maxAngle: 0.42, stabProgress: 0, stabilized: false, moveX: 28, moveY: 0, speed: 1.1, phase: Math.PI, dx: 0, dy: 0 },
      { baseX: W * 0.22, baseY: H * 0.34, x: W * 0.22, y: H * 0.34, width: isHard ? 105 : 125, angle: -0.12, angularVel: 0, maxAngle: 0.42, stabProgress: 0, stabilized: false, moveX: 0, moveY: 20, speed: 1.3, phase: 0.7, dx: 0, dy: 0 },
      { baseX: W * 0.78, baseY: H * 0.34, x: W * 0.78, y: H * 0.34, width: isHard ? 105 : 125, angle: 0.12, angularVel: 0, maxAngle: 0.42, stabProgress: 0, stabilized: false, moveX: 0, moveY: 20, speed: 1.3, phase: 2.2, dx: 0, dy: 0 }
    ];

    // Steam vent obstacles (periodic horizontal/vertical steam bursts)
    hazards = [
      { x: W * 0.37, y: H * 0.61, radius: 16, jetLen: 88, dirX: 0, dirY: -1, phase: 0.3, period: 3.4 },
      { x: W * 0.63, y: H * 0.61, radius: 16, jetLen: 88, dirX: 0, dirY: -1, phase: 2.0, period: 3.4 }
    ];

    const moveAmp = isHard ? 55 : isMid ? 28 : 0;
    cores = [
      { baseX: W * 0.18, x: W * 0.18, y: H * 0.28, collected: false, bob: 0, amp: moveAmp },
      { baseX: W * 0.5, x: W * 0.5, y: H * 0.25, collected: false, bob: 1.8, amp: moveAmp * 0.6 },
      { baseX: W * 0.82, x: W * 0.82, y: H * 0.28, collected: false, bob: 3.1, amp: moveAmp }
    ];

    if (hudLevel) hudLevel.textContent = `${level.code} — ${level.name}`;
    updateHud();
  }

  function updateHud() {
    if (hudCores) hudCores.textContent = `${collectedCores} / ${cores.length}`;
    if (hudPlats) {
      const stabCount = platforms.filter((p) => p.stabilized).length;
      hudPlats.textContent = `${stabCount} / ${platforms.length}`;
    }
    if (hudScore) hudScore.textContent = combo > 1 ? `${score} (x${combo})` : String(score);
    if (hudTimer) {
      hudTimer.textContent = `${formatTime(missionCountdown)} LEFT`;
      hudTimer.style.color = missionCountdown <= 20 ? "#ff5c38" : "#5ff2ff";
    }
    if (hudTemp) {
      hudTemp.textContent = tempPhase;
      hudTemp.style.color = tempPhase === "SURGE" ? "#ff6b2b" : tempPhase === "COOL" ? "#5ff2ff" : "#ffd580";
    }
    if (hudEnergy) {
      hudEnergy.textContent = `${Math.round(energy)}%`;
      hudEnergy.style.color = energy < 25 ? "#ff6b2b" : "#5ff2ff";
    }
    if (hudHull) {
      hudHull.textContent = `${Math.round(hull)}%`;
      hudHull.style.color = hull < 35 ? "#ff5c38" : "#69f0ae";
    }
    if (hudTilt) hudTilt.textContent = `${Math.round((player.tilt * 180) / Math.PI)}°`;
    if (hudPressureFill) {
      hudPressureFill.style.width = `${Math.max(0, Math.min(100, player.pressure))}%`;
      hudPressureFill.style.filter = player.overheated ? "hue-rotate(-30deg) brightness(1.3)" : "none";
    }
  }

  function spawnParticle(x, y, vx, vy, size, color, life) {
    particles.push({ x, y, vx, vy, size, color, life, maxLife: life });
  }

  function togglePause() {
    if (!running || cleared) return;
    paused = !paused;
    if (pauseOverlay) pauseOverlay.hidden = !paused;
    if (!paused) {
      lastTime = performance.now();
      canvas.focus();
    }
  }

  function checkBeaconUnlock() {
    // Interconnected Master Puzzle: stabilize >= 3 platforms, collect 3 cores, and unlock mechanical lock
    const stabCount = platforms.filter((p) => p.stabilized).length;
    const allCores = collectedCores === cores.length;
    if (stabCount >= 3 && allCores && lock.unlocked && !beacon.active) {
      beacon.active = true;
      score += 500;
      playTone(740, 0.22, "triangle", 0.08, 1046);
    }
  }

  function completeSector() {
    if (cleared) return;
    cleared = true;

    // Celebratory particle burst at beacon
    for (let i = 0; i < 28; i++) {
      const ang = (Math.PI * 2 * i) / 28;
      spawnParticle(
        beacon.x,
        beacon.y,
        Math.cos(ang) * (90 + Math.random() * 120),
        Math.sin(ang) * (90 + Math.random() * 120),
        4 + Math.random() * 4,
        i % 2 === 0 ? "rgba(105, 240, 174, 0.95)" : "rgba(255, 213, 128, 0.95)",
        0.8
      );
    }

    playTone(523.25, 0.18, "triangle", 0.09);
    setTimeout(() => playTone(659.25, 0.18, "triangle", 0.09), 110);
    setTimeout(() => playTone(783.99, 0.32, "triangle", 0.1), 220);

    const stars = elapsed <= parTime * 0.65 ? 3 : elapsed <= parTime ? 2 : 1;
    const speedBonus = elapsed <= parTime ? 400 : 0;
    const survivalBonus = hull >= 70 ? 250 : 0;
    const missionBonus = missionCountdown > 0 ? 500 : 0;
    const timeBonus = Math.max(0, Math.round(600 - elapsed * 10));
    const finalScore = score + speedBonus + survivalBonus + missionBonus + timeBonus + stars * 200;
    score = finalScore;
    updateHud();

    const starsHtml = [0, 1, 2]
      .map((i) => (i < stars ? "&#9733;" : '<span style="opacity:0.25">&#9733;</span>'))
      .join("");

    const isFinalMission = currentLevel && currentLevel.id === 6;
    if (isFinalMission && victoryOverlay) {
      // Grand victory particle fountain at central observatory core
      for (let i = 0; i < 42; i++) {
        const ang = (Math.PI * 2 * i) / 42;
        spawnParticle(
          W * 0.5,
          H * 0.48,
          Math.cos(ang) * (110 + Math.random() * 140),
          Math.sin(ang) * (110 + Math.random() * 140),
          4 + Math.random() * 5,
          i % 3 === 0 ? "#69f0ae" : i % 3 === 1 ? "#ffd580" : "#5ff2ff",
          1.1
        );
      }
      if (victoryStars) victoryStars.innerHTML = starsHtml;
      if (victoryTime) victoryTime.textContent = formatTime(elapsed);
      if (victoryScore) victoryScore.textContent = String(finalScore);
      victoryOverlay.hidden = false;
    } else {
      if (clearStars) clearStars.innerHTML = starsHtml;
      if (clearTime) clearTime.textContent = formatTime(elapsed);
      if (clearScore) clearScore.textContent = String(finalScore);
      if (clearOverlay) clearOverlay.hidden = false;
    }

    if (typeof window.onSectorCleared === "function" && currentLevel) {
      window.onSectorCleared(currentLevel.id, stars, elapsed, finalScore);
    }
  }

  // ==================== INPUT HANDLERS ====================
  function onKeyDown(e) {
    if (!running) return;
    const code = e.code;
    if (code === "KeyP" || code === "Escape") {
      e.preventDefault();
      togglePause();
      return;
    }
    if (code === "KeyR" && !cleared) {
      setupLevel(currentLevel);
      return;
    }
    if (paused || cleared) return;
    if (code === "ArrowLeft" || code === "KeyA") keys.left = true;
    if (code === "ArrowRight" || code === "KeyD") keys.right = true;
    if (code === "Space" || code === "ArrowUp" || code === "KeyW") {
      keys.up = true;
      e.preventDefault();
    }
    if (code === "KeyE" || code === "ShiftLeft" || code === "ShiftRight") keys.vent = true;
    if (code === "KeyQ") keys.cool = true;
    if (code === "KeyJ") keys.left2 = true;
    if (code === "KeyL") keys.right2 = true;
    if (code === "KeyI") keys.up2 = true;
  }

  function onKeyUp(e) {
    const code = e.code;
    if (code === "ArrowLeft" || code === "KeyA") keys.left = false;
    if (code === "ArrowRight" || code === "KeyD") keys.right = false;
    if (code === "Space" || code === "ArrowUp" || code === "KeyW") keys.up = false;
    if (code === "KeyE" || code === "ShiftLeft" || code === "ShiftRight") keys.vent = false;
    if (code === "KeyQ") keys.cool = false;
    if (code === "KeyJ") keys.left2 = false;
    if (code === "KeyL") keys.right2 = false;
    if (code === "KeyI") keys.up2 = false;
  }

  function updatePointerCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * W;
    pointer.y = ((clientY - rect.top) / rect.height) * H;
  }

  canvas.addEventListener("pointermove", (e) => {
    pointer.active = true;
    updatePointerCoords(e.clientX, e.clientY);
  });

  canvas.addEventListener("pointerdown", (e) => {
    updatePointerCoords(e.clientX, e.clientY);
    if (e.button === 2) keys.vent = true;
    else pointer.down = true;
    canvas.focus();
  });

  window.addEventListener("pointerup", () => {
    pointer.down = false;
    keys.vent = false;
  });

  canvas.addEventListener("pointerleave", () => { pointer.active = false; });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  if (btnVent) {
    btnVent.addEventListener("pointerdown", () => { keys.vent = true; });
    btnVent.addEventListener("pointerup", () => { keys.vent = false; });
    btnVent.addEventListener("pointerleave", () => { keys.vent = false; });
  }

  document.querySelectorAll("[data-touch]").forEach((btn) => {
    const action = btn.dataset.touch;
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (action in keys) keys[action] = true;
    });
    const release = () => {
      if (action in keys) keys[action] = false;
    };
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("pointerleave", release);
  });

  function onDeviceOrientation(e) {
    if (!gyro.enabled) return;
    gyro.gamma = typeof e.gamma === "number" ? e.gamma : 0;
    gyro.beta = typeof e.beta === "number" ? e.beta : 0;
  }

  if (btnGyro) {
    btnGyro.addEventListener("click", async () => {
      if (gyro.enabled) {
        gyro.enabled = false;
        gyro.gamma = 0;
        btnGyro.textContent = "GYRO: OFF";
        btnGyro.setAttribute("aria-pressed", "false");
        window.removeEventListener("deviceorientation", onDeviceOrientation);
        return;
      }

      if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        try {
          const perm = await DeviceOrientationEvent.requestPermission();
          if (perm !== "granted") {
            btnGyro.textContent = "GYRO: DENIED";
            return;
          }
        } catch {
          btnGyro.textContent = "GYRO: N/A";
          return;
        }
      }

      gyro.enabled = true;
      btnGyro.textContent = "GYRO: ON";
      btnGyro.setAttribute("aria-pressed", "true");
      window.addEventListener("deviceorientation", onDeviceOrientation);
    });
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  // ==================== UPDATE LOOP ====================
  function update(dt, timeSec) {
    elapsed += dt;
    missionCountdown = Math.max(0, missionCountdown - dt);
    if (missionCountdown <= 0 && !cleared) {
      // Emergency timeout: reset to checkpoint with partial hull penalty
      missionCountdown = 30;
      hull = Math.max(25, hull - 25);
      player.x = respawnPos.x;
      player.y = respawnPos.y;
      player.vx = 0;
      player.vy = 0;
      playTone(120, 0.4, "sawtooth", 0.08, 60);
    }
    ventCooldownSfx = Math.max(0, ventCooldownSfx - dt);
    player.hitFlash = Math.max(0, player.hitFlash - dt);

    // Basin Temperature Cycle (COOL -> WARM -> SURGE)
    const tCycle = (elapsed % 18) / 18;
    tempPhase = tCycle < 0.33 ? "COOL" : tCycle < 0.67 ? "WARM" : "SURGE";
    const surgeMult = tempPhase === "SURGE" ? 1.25 : tempPhase === "COOL" ? 0.9 : 1.0;

    let steer = 0;
    if (keys.left) steer -= 1;
    if (keys.right) steer += 1;

    if (gyro.enabled && Math.abs(gyro.gamma) > 2) {
      steer += Math.max(-1, Math.min(1, gyro.gamma / 28));
    }

    if (pointer.down) {
      steer += Math.max(-1, Math.min(1, (pointer.x - player.x) / 180));
    } else if (pointer.active && steer === 0) {
      steer += Math.max(-0.35, Math.min(0.35, (pointer.x - player.x) / 420));
    }

    steer = Math.max(-1, Math.min(1, steer));

    // Smooth spring-damped gyroscope rotation
    const targetTilt = steer * 0.58;
    player.angularVel += (targetTilt - player.tilt) * 16 * dt;
    player.angularVel *= Math.pow(0.06, dt);
    player.tilt += player.angularVel * dt;

    // Movement physics
    player.vx += steer * 640 * dt;
    player.vy += 310 * dt;

    // Boost (requires energy & not overheated)
    const wantsBoost = (keys.up || pointer.down) && !player.overheated && energy > 2;
    player.boostActive = wantsBoost;
    if (wantsBoost) {
      energy = Math.max(0, energy - 16 * dt);
      player.vy -= 670 * dt;
      player.vx += Math.sin(player.tilt) * 260 * dt;
      player.pressure = Math.min(100, player.pressure + 34 * dt);

      for (let i = 0; i < 2; i++) {
        spawnParticle(
          player.x - Math.sin(player.tilt) * 18 + (Math.random() - 0.5) * 12,
          player.y + Math.cos(player.tilt) * 22,
          (Math.random() - 0.5) * 60 - player.vx * 0.15,
          120 + Math.random() * 110,
          4 + Math.random() * 5,
          "rgba(255, 168, 76, 0.85)",
          0.35
        );
      }

      if (player.pressure >= 100 && !player.overheated) {
        player.overheated = true;
        playTone(180, 0.25, "sawtooth", 0.06, 95);
      }
    }

    // Vent-Steam Gyroscope Stabilization
    player.ventActive = keys.vent;
    if (keys.vent) {
      player.pressure = Math.max(0, player.pressure - 62 * dt);
      if (player.pressure <= 35) player.overheated = false;
      player.angularVel *= Math.pow(0.02, dt);
      player.tilt *= Math.pow(0.18, dt);

      if (ventCooldownSfx <= 0) {
        playTone(420, 0.12, "sine", 0.03, 210);
        ventCooldownSfx = 0.14;
      }

      for (const side of [-1, 1]) {
        spawnParticle(
          player.x + side * (player.radius + 2),
          player.y + (Math.random() - 0.5) * 8,
          side * (140 + Math.random() * 90),
          -20 + (Math.random() - 0.5) * 40,
          7 + Math.random() * 7,
          "rgba(95, 242, 255, 0.52)",
          0.45
        );
      }
    } else if (!wantsBoost) {
      player.pressure = Math.max(10, player.pressure - 14 * dt);
      energy = Math.min(100, energy + 18 * dt);
      if (player.pressure <= 45) player.overheated = false;
    }

    // Emergency Cooling System (Q) & Overheat Mechanical Damage
    if (keys.cool && energy > 5) {
      energy = Math.max(0, energy - 28 * dt);
      player.pressure = Math.max(10, player.pressure - 95 * dt);
      if (player.pressure <= 45) player.overheated = false;
      spawnParticle(
        player.x + (Math.random() - 0.5) * 26,
        player.y + (Math.random() - 0.5) * 26,
        (Math.random() - 0.5) * 90,
        -60 - Math.random() * 60,
        5 + Math.random() * 4,
        "rgba(95, 242, 255, 0.75)",
        0.4
      );
    }
    if (player.overheated) {
      hull = Math.max(0, hull - 8 * dt);
    }

    // Synchronized Geyser Eruptions & Pressure Overloads
    syncEruptionTimer -= dt;
    if (syncEruptionTimer <= 0) {
      syncEruptionTime = 2.4;
      syncEruptionTimer = 11.0;
      playTone(110, 0.35, "sawtooth", 0.06, 220);
    }
    if (syncEruptionTime > 0) {
      syncEruptionTime = Math.max(0, syncEruptionTime - dt);
    }
    const syncMult = syncEruptionTime > 0 ? 1.35 : 1.0;

    // Geysers
    geysers.forEach((g) => {
      const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.4 + g.phase);
      if (Math.abs(player.x - g.x) < g.width * 0.55 && player.y > H * 0.12) {
        player.vy -= g.strength * surgeMult * syncMult * pulse * Math.max(0.25, player.y / H) * dt;
      }
      if (Math.random() < 0.45) {
        spawnParticle(
          g.x + (Math.random() - 0.5) * (g.width * 0.7),
          H - 6,
          (Math.random() - 0.5) * 28,
          -(140 + Math.random() * 140) * pulse,
          10 + Math.random() * 14,
          "rgba(130, 245, 255, 0.18)",
          1.25
        );
      }
    });

    // Steam pressure waves sweeping upward from basin floor
    waveTimer -= dt;
    if (waveTimer <= 0) {
      waves.push({ y: H - 10, vy: -190, alpha: 0.75 });
      waveTimer = 4.2;
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.y += w.vy * dt;
      w.alpha = Math.max(0, w.y / H);
      if (Math.abs(player.y - w.y) < 18) player.vy -= 210 * dt;
      if (Math.abs(drone.y - w.y) < 18) drone.vy -= 210 * dt;
      if (w.y < 20) waves.splice(i, 1);
    }

    // Integrate & damp
    player.vx *= Math.pow(0.24, dt);
    player.vy *= Math.pow(0.55, dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Rotating gimbal rings
    const speedFactor = Math.abs(player.vx) * 0.012 + (wantsBoost ? 4.5 : 0) + (keys.vent ? 3.0 : 0);
    player.gimbalOuter += (1.1 + speedFactor * 0.45) * dt;
    player.gimbalMid -= (2.4 + speedFactor * 0.85) * dt;
    player.gimbalInner += (4.8 + speedFactor * 1.4) * dt;

    // Secondary Gyroscope (drone) independent rotation & movement
    let steer2 = 0;
    if (keys.left2) steer2 -= 1;
    if (keys.right2) steer2 += 1;
    const targetTilt2 = steer2 * 0.58;
    drone.angularVel += (targetTilt2 - drone.tilt) * 16 * dt;
    drone.angularVel *= Math.pow(0.06, dt);
    drone.tilt += drone.angularVel * dt;

    drone.vx += steer2 * 600 * dt;
    drone.vy += 310 * dt;
    drone.boostActive = keys.up2;
    if (drone.boostActive) {
      drone.vy -= 640 * dt;
      drone.vx += Math.sin(drone.tilt) * 240 * dt;
    }
    geysers.forEach((g) => {
      const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.4 + g.phase);
      if (Math.abs(drone.x - g.x) < g.width * 0.55 && drone.y > H * 0.12) {
        drone.vy -= g.strength * pulse * Math.max(0.25, drone.y / H) * dt;
      }
    });
    drone.vx *= Math.pow(0.24, dt);
    drone.vy *= Math.pow(0.55, dt);
    drone.x += drone.vx * dt;
    drone.y += drone.vy * dt;
    drone.gimbalOuter -= (1.5 + Math.abs(drone.vx) * 0.01) * dt;
    drone.gimbalMid += (3.0 + (drone.boostActive ? 4 : 0)) * dt;

    const pad2 = drone.radius + 10;
    if (drone.x < pad2) { drone.x = pad2; drone.vx = Math.abs(drone.vx) * 0.35; }
    else if (drone.x > W - pad2) { drone.x = W - pad2; drone.vx = -Math.abs(drone.vx) * 0.35; }
    if (drone.y < pad2) { drone.y = pad2; drone.vy = Math.abs(drone.vy) * 0.3; }
    else if (drone.y > H - pad2 - 18) { drone.y = H - pad2 - 18; drone.vy = -Math.abs(drone.vy) * 0.25; }

    // Platform balancing puzzle, collapsing platforms & moving structures
    player.groundedPlatform = null;
    platforms.forEach((plat) => {
      if (plat.collapsed) {
        plat.regenTimer -= dt;
        if (plat.regenTimer <= 0) {
          plat.collapsed = false;
          plat.collapseTimer = 0;
        }
        return;
      }
      // Update moving platform position
      const prevX = plat.x;
      const prevY = plat.y;
      if (plat.speed > 0) {
        plat.x = plat.baseX + Math.sin(timeSec * plat.speed + plat.phase) * plat.moveX;
        plat.y = plat.baseY + Math.cos(timeSec * plat.speed + plat.phase) * plat.moveY;
      }
      plat.dx = plat.x - prevX;
      plat.dy = plat.y - prevY;

      const halfW = plat.width / 2;
      const dx = player.x - plat.x;
      const onX = Math.abs(dx) <= halfW + player.radius * 0.45;
      const surfaceY = plat.y + Math.tan(plat.angle) * dx;

      // Secondary gyroscope (drone) platform contact
      const dx2 = drone.x - plat.x;
      const onX2 = Math.abs(dx2) <= halfW + drone.radius * 0.45;
      const surfaceY2 = plat.y + Math.tan(plat.angle) * dx2;
      const droneOnPlat = onX2 && drone.vy >= 0 && drone.y + drone.radius >= surfaceY2 - 6 && drone.y + drone.radius <= surfaceY2 + 18;
      if (droneOnPlat) {
        drone.x += plat.dx;
        drone.y = surfaceY2 - drone.radius;
        drone.vy = 0;
        drone.groundedPlatform = plat;
        if (!plat.stabilized) {
          const offsetNorm2 = Math.max(-1, Math.min(1, dx2 / halfW));
          plat.angularVel += offsetNorm2 * 1.55 * dt;
          drone.vx += Math.sin(plat.angle) * 240 * dt;
        }
      }

      const playerOnPlat = onX && player.vy >= 0 && player.y + player.radius >= surfaceY - 6 && player.y + player.radius <= surfaceY + 18;
      if (playerOnPlat) {
        player.x += plat.dx;
        player.y = surfaceY - player.radius;
        player.vy = 0;
        player.groundedPlatform = plat;

        if (!plat.stabilized) {
          const offsetNorm = Math.max(-1, Math.min(1, dx / halfW));
          plat.angularVel += offsetNorm * 1.85 * dt;
          player.vx += Math.sin(plat.angle) * 240 * dt;
        }
      }

      if ((playerOnPlat || droneOnPlat) && !plat.stabilized) {
        const bothBoosting = playerOnPlat && droneOnPlat ? 1.5 : 1.0;
        if (Math.abs(plat.angle) < 0.08) {
          plat.collapseTimer = Math.max(0, plat.collapseTimer - dt * 0.8);
          plat.stabProgress = Math.min(1, plat.stabProgress + (dt / 1.1) * bothBoosting);
          if (plat.stabProgress >= 1) {
            plat.stabilized = true;
            plat.angle = 0;
            plat.angularVel = 0;
            score += (playerOnPlat && droneOnPlat ? 400 : 250) * combo;
            combo = Math.min(3, combo + 1);
            playTone(540, 0.2, "triangle", 0.09, 810);
            checkBeaconUnlock();
          }
        } else {
          plat.stabProgress = Math.max(0, plat.stabProgress - dt * 0.4);
          plat.collapseTimer += dt;
          if (plat.collapseTimer >= 2.4) {
            plat.collapsed = true;
            plat.regenTimer = 2.5;
            playTone(140, 0.2, "sawtooth", 0.06, 70);
            // Cascading platform failure: destabilize nearby unstabilized platforms
            platforms.forEach((other) => {
              if (other !== plat && !other.stabilized && !other.collapsed) {
                other.angularVel += (other.x >= plat.x ? 1 : -1) * 0.65;
                other.collapseTimer = Math.min(2.0, other.collapseTimer + 0.5);
              }
            });
          }
        }
      } else if (!plat.stabilized) {
        plat.stabProgress = Math.max(0, plat.stabProgress - dt * 0.25);
      }

      if (!plat.stabilized) {
        plat.angularVel += -plat.angle * 3.2 * dt;
        plat.angularVel *= Math.pow(0.18, dt);
        plat.angle = Math.max(-plat.maxAngle, Math.min(plat.maxAngle, plat.angle + plat.angularVel * dt));
      }
    });

    // Split-pathway basalt divider collision
    dividers.forEach((d) => {
      const closestX = Math.max(d.x, Math.min(player.x, d.x + d.w));
      const closestY = Math.max(d.y, Math.min(player.y, d.y + d.h));
      const dist = Math.hypot(player.x - closestX, player.y - closestY);
      if (dist < player.radius && dist > 0.001) {
        const nx = (player.x - closestX) / dist;
        const ny = (player.y - closestY) / dist;
        player.x = closestX + nx * player.radius;
        player.y = closestY + ny * player.radius;
        if (nx !== 0) player.vx = nx * Math.max(80, Math.abs(player.vx) * 0.5);
        if (ny !== 0) player.vy = ny * Math.max(80, Math.abs(player.vy) * 0.5);
      }
    });

    // Steam vent obstacle collision detection (interconnected with sync eruptions)
    hazards.forEach((h) => {
      const cycle = ((timeSec + h.phase) % h.period) / h.period; // 0..1
      const erupting = cycle > 0.62 || syncEruptionTime > 0;

      // Solid collision with nozzle body
      const distNozzle = Math.hypot(player.x - h.x, player.y - h.y);
      const minDist = player.radius + h.radius;
      if (distNozzle < minDist && distNozzle > 0.01) {
        const nx = (player.x - h.x) / distNozzle;
        const ny = (player.y - h.y) / distNozzle;
        player.x = h.x + nx * minDist;
        player.y = h.y + ny * minDist;
        player.vx += nx * 180;
        player.vy += ny * 180;
      }

      // Erupting steam jet hazard collision
      if (erupting) {
        const inJetX = Math.abs(player.x - h.x) < player.radius + 14;
        const inJetY = player.y < h.y && player.y > h.y - h.jetLen - player.radius;
        if (inJetX && inJetY && player.hitFlash <= 0) {
          player.hitFlash = 0.6;
          player.vy = -260;
          player.vx += (player.x >= h.x ? 1 : -1) * 190;
          player.pressure = Math.min(100, player.pressure + 26);
          score = Math.max(0, score - 50);
          combo = 1;
          playTone(150, 0.22, "sawtooth", 0.07, 80);
        }
      }
    });

    // Arena walls
    const pad = player.radius + 10;
    if (player.x < pad) { player.x = pad; player.vx = Math.abs(player.vx) * 0.35; }
    else if (player.x > W - pad) { player.x = W - pad; player.vx = -Math.abs(player.vx) * 0.35; }
    if (player.y < pad) { player.y = pad; player.vy = Math.abs(player.vy) * 0.3; }
    else if (player.y > H - pad - 18) { player.y = H - pad - 18; player.vy = -Math.abs(player.vy) * 0.25; }

    // Thermal cores
    cores.forEach((c) => {
      if (c.collected) return;
      c.x = c.baseX + Math.sin(timeSec * 1.4 + c.bob) * c.amp;
      const cy = c.y + Math.sin(timeSec * 3 + c.bob) * 10;
      if (Math.hypot(player.x - c.x, player.y - cy) < player.radius + 18) {
        c.collected = true;
        collectedCores += 1;
        score += 200 * combo;
        combo = Math.min(3, combo + 1);
        playTone(620 + collectedCores * 90, 0.16, "triangle", 0.08, 880 + collectedCores * 90);
        for (let i = 0; i < 16; i++) {
          const ang = (Math.PI * 2 * i) / 16;
          spawnParticle(
            c.x,
            cy,
            Math.cos(ang) * (80 + Math.random() * 80),
            Math.sin(ang) * (80 + Math.random() * 80),
            4 + Math.random() * 3,
            "rgba(255, 213, 128, 0.95)",
            0.65
          );
        }
        checkBeaconUnlock();
      }
    });

    // Stabilization beacon check
    if (beacon.active && Math.hypot(player.x - beacon.x, player.y - beacon.y) < player.radius + beacon.radius) {
      completeSector();
    }

    // Atmospheric lightning timer
    lightningTimer -= dt;
    if (lightningTimer <= 0) {
      const startX = W * (0.2 + Math.random() * 0.6);
      const pts = [{ x: startX, y: 0 }];
      let cx = startX;
      let cy = 0;
      for (let i = 0; i < 6; i++) {
        cx += (Math.random() - 0.5) * 70;
        cy += 24 + Math.random() * 26;
        pts.push({ x: cx, y: cy });
      }
      lightningBolt = { pts, life: 0.22, maxLife: 0.22 };
      lightningTimer = 3.2 + Math.random() * 4.5;
    }
    if (lightningBolt) {
      lightningBolt.life -= dt;
      if (lightningBolt.life <= 0) lightningBolt = null;
    }

    // Earthquake & Tectonic Disturbances
    quakeTimer -= dt;
    if (quakeTimer <= 0) {
      quakeTime = 1.6;
      quakeTimer = 6.5 + Math.random() * 5.0;
      playTone(75, 0.45, "sawtooth", 0.06, 45);
      // Spawn 2-3 falling rocks
      const rockCount = 2 + Math.floor(Math.random() * 2);
      for (let r = 0; r < rockCount; r++) {
        rocks.push({
          x: 60 + Math.random() * (W - 120),
          y: -20 - Math.random() * 40,
          vy: 120 + Math.random() * 90,
          radius: 10 + Math.random() * 7,
          rot: Math.random() * Math.PI
        });
      }
    }
    if (quakeTime > 0) {
      quakeTime = Math.max(0, quakeTime - dt);
      // Tectonic shift nudges unstabilized platforms
      platforms.forEach((p) => {
        if (!p.stabilized) {
          p.angularVel += (Math.random() - 0.5) * 1.4 * dt;
        }
      });
    }

    // Falling rocks physics & collision
    for (let i = rocks.length - 1; i >= 0; i--) {
      const rk = rocks[i];
      rk.vy += 260 * dt;
      rk.y += rk.vy * dt;
      rk.rot += 2.5 * dt;

      if (Math.hypot(player.x - rk.x, player.y - rk.y) < player.radius + rk.radius) {
        if (player.hitFlash <= 0) {
          player.hitFlash = 0.5;
          player.vy += 120;
          player.vx += (player.x >= rk.x ? 1 : -1) * 140;
          score = Math.max(0, score - 35);
          combo = 1;
          playTone(130, 0.18, "sawtooth", 0.07, 70);
        }
        rocks.splice(i, 1);
        continue;
      }
      if (Math.hypot(drone.x - rk.x, drone.y - rk.y) < drone.radius + rk.radius) {
        drone.vy += 110;
        rocks.splice(i, 1);
        continue;
      }
      if (rk.y > H + 30) rocks.splice(i, 1);
    }

    // Mechanical Puzzle Systems: Steam-Powered Bridge, Valves, Switches, Rotating Lock
    if (bridge.extend > 0.05) {
      const bw = bridge.width * bridge.extend;
      ctx.fillStyle = "rgba(25, 58, 72, 0.92)";
      ctx.strokeStyle = "#5ff2ff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bridge.x - bw / 2, bridge.y - 5, bw, 10, 5);
      ctx.fill();
      ctx.stroke();
    }

    valves.forEach((v) => {
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.spin);
      ctx.strokeStyle = v.open ? "#69f0ae" : "#ffd580";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, v.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-v.radius, 0); ctx.lineTo(v.radius, 0);
      ctx.moveTo(0, -v.radius); ctx.lineTo(0, v.radius);
      ctx.stroke();
      ctx.restore();
    });

    switches.forEach((sw) => {
      ctx.fillStyle = sw.active ? "#69f0ae" : "#ff9d3b";
      ctx.strokeStyle = "#fff5db";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });

    ctx.save();
    ctx.translate(lock.x, lock.y);
    ctx.rotate(lock.angle);
    ctx.strokeStyle = lock.unlocked ? "#69f0ae" : "#ff6b2b";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, lock.radius, 0, Math.PI * 1.5); ctx.stroke();
    ctx.restore();

    // Advanced Checkpoints & Industrial Machinery Pistons
    checkpoints.forEach((cp) => {
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.strokeStyle = cp.active ? "#69f0ae" : "rgba(95, 242, 255, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = cp.active ? "#69f0ae" : "rgba(95, 242, 255, 0.2)";
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    // Industrial Piston Machinery on upper flanks
    [W * 0.06, W * 0.94].forEach((mx, idx) => {
      const pistonY = H * 0.22 + Math.sin(timeSec * 2.2 + idx * Math.PI) * 18;
      ctx.fillStyle = "#1b2834";
      ctx.strokeStyle = "#ffd580";
      ctx.lineWidth = 2;
      ctx.fillRect(mx - 10, 0, 20, pistonY);
      ctx.strokeRect(mx - 10, 0, 20, pistonY);
    });

    // Falling Rocks
    rocks.forEach((rk) => {
      ctx.save();
      ctx.translate(rk.x, rk.y);
      ctx.rotate(rk.rot);
      ctx.fillStyle = "#3a2d28";
      ctx.strokeStyle = "#ff7b2e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-rk.radius, -rk.radius * 0.4);
      ctx.lineTo(0, -rk.radius);
      ctx.lineTo(rk.radius, -rk.radius * 0.2);
      ctx.lineTo(rk.radius * 0.6, rk.radius);
      ctx.lineTo(-rk.radius * 0.7, rk.radius * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Mechanical Puzzle Systems: Valves, Switches, Rotating Lock, Steam Bridge
    valves.forEach((v) => {
      if (v.open) {
        v.spin += 4 * dt;
        return;
      }
      const nearPlayer = Math.hypot(player.x - v.x, player.y - v.y) < player.radius + v.radius + 10;
      const nearDrone = Math.hypot(drone.x - v.x, drone.y - v.y) < drone.radius + v.radius + 10;
      if (nearPlayer || nearDrone) {
        v.open = true;
        score += 150;
        playTone(480, 0.2, "triangle", 0.08, 720);
      }
    });

    switches.forEach((sw) => {
      if (sw.active) return;
      const hitP = Math.hypot(player.x - sw.x, player.y - sw.y) < player.radius + sw.radius;
      const hitD = Math.hypot(drone.x - sw.x, drone.y - sw.y) < drone.radius + sw.radius;
      if (hitP || hitD) {
        sw.active = true;
        score += 150;
        playTone(600, 0.16, "triangle", 0.08, 900);
      }
    });

    const openValves = valves.filter((v) => v.open).length;
    const activeSwitches = switches.filter((s) => s.active).length;
    bridge.active = openValves >= 1 || activeSwitches >= 1;
    bridge.extend += ((bridge.active ? 1 : 0) - bridge.extend) * 4 * dt;

    if (openValves === valves.length && activeSwitches === switches.length && !lock.unlocked) {
      lock.unlocked = true;
      score += 300;
      playTone(820, 0.25, "triangle", 0.09, 1180);
      checkBeaconUnlock();
    }
    lock.angle += (lock.unlocked ? 2.5 : 0.4) * dt;

    // Steam-Powered Bridge collision
    if (bridge.extend > 0.75) {
      const bHalf = (bridge.width * bridge.extend) / 2;
      [player, drone].forEach((g) => {
        if (Math.abs(g.x - bridge.x) <= bHalf && g.vy >= 0 && g.y + g.radius >= bridge.y - 6 && g.y + g.radius <= bridge.y + 14) {
          g.y = bridge.y - g.radius;
          g.vy = 0;
        }
      });
    }

    // Advanced Checkpoints & Survival Hull
    checkpoints.forEach((cp) => {
      if (!cp.active && Math.hypot(player.x - cp.x, player.y - cp.y) < player.radius + 20) {
        cp.active = true;
        respawnPos = { x: cp.x, y: cp.y - 12 };
        score += 100;
        playTone(680, 0.14, "sine", 0.07, 920);
      }
    });

    if (player.hitFlash > 0) {
      hull = Math.max(0, hull - 18 * dt);
      if (hull <= 0) {
        hull = 100;
        player.x = respawnPos.x;
        player.y = respawnPos.y;
        player.vx = 0;
        player.vy = 0;
        player.pressure = 18;
        player.overheated = false;
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    updateHud();
  }

  // ==================== RENDER LOOP ====================
  function render(timeSec) {
    ctx.save();
    if (quakeTime > 0) {
      const mag = (quakeTime / 1.6) * 6;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Underground Geothermal Cavern Background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#050912");
    bg.addColorStop(0.6, "#0d1826");
    bg.addColorStop(1, "#2a120a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Final Geothermal Observatory: Massive Central Gyroscope & Energy Core
    ctx.save();
    ctx.translate(W * 0.5, H * 0.48);
    const obsGlow = ctx.createRadialGradient(0, 0, 12, 0, 0, 170);
    obsGlow.addColorStop(0, "rgba(95, 242, 255, 0.16)");
    obsGlow.addColorStop(0.55, "rgba(255, 213, 128, 0.06)");
    obsGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = obsGlow;
    ctx.beginPath(); ctx.arc(0, 0, 170, 0, Math.PI * 2); ctx.fill();

    // Giant Outer Observatory Ring
    ctx.save();
    ctx.rotate(timeSec * 0.18);
    ctx.strokeStyle = "rgba(255, 213, 128, 0.18)";
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.beginPath(); ctx.arc(0, 0, 145, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // Giant Mid Cyan Conduit Ring
    ctx.save();
    ctx.rotate(-timeSec * 0.32);
    ctx.strokeStyle = "rgba(95, 242, 255, 0.2)";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 132, 54, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // Giant Inner Observatory Ring
    ctx.save();
    ctx.rotate(timeSec * 0.45);
    ctx.strokeStyle = "rgba(105, 240, 174, 0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 96, 36, Math.PI / 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Atmospheric Lightning Flash
    if (lightningBolt) {
      const alpha = lightningBolt.life / lightningBolt.maxLife;
      ctx.save();
      ctx.fillStyle = `rgba(120, 235, 255, ${alpha * 0.08})`;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = `rgba(165, 245, 255, ${alpha * 0.95})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      lightningBolt.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }

    // Glowing Cavern Crystals (ceiling & walls)
    [
      { x: 42, y: 90, s: 1.0, col: "#5ff2ff" },
      { x: W - 46, y: 110, s: 1.1, col: "#5ff2ff" },
      { x: 64, y: H - 90, s: 0.9, col: "#ffb84d" },
      { x: W - 64, y: H - 95, s: 0.95, col: "#ffb84d" }
    ].forEach((c, idx) => {
      const pulse = 0.7 + 0.3 * Math.sin(timeSec * 2.2 + idx);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.s, c.s);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = c.col;
      ctx.beginPath();
      ctx.moveTo(0, -24); ctx.lineTo(10, 0); ctx.lineTo(0, 18); ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });

    // Flowing Lava Pools along cavern floor
    const magmaGrad = ctx.createLinearGradient(0, H - 28, 0, H);
    magmaGrad.addColorStop(0, "rgba(255, 95, 25, 0.25)");
    magmaGrad.addColorStop(0.5, "rgba(255, 115, 30, 0.8)");
    magmaGrad.addColorStop(1, "#ff3b14");
    ctx.fillStyle = magmaGrad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let lx = 0; lx <= W; lx += 40) {
      const ly = H - 20 + Math.sin(lx * 0.03 + timeSec * 3.2) * 4;
      ctx.lineTo(lx, ly);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Arena grid & geothermal magma floor glow
    ctx.strokeStyle = "rgba(95, 242, 255, 0.04)";
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 60) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += 60) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Background rotating brass turbine gears
    [
      { x: W * 0.22, y: H * 0.82, r: 64, speed: 0.35 },
      { x: W * 0.78, y: H * 0.82, r: 64, speed: -0.35 }
    ].forEach((gear) => {
      ctx.save();
      ctx.translate(gear.x, gear.y);
      ctx.rotate(timeSec * gear.speed);
      ctx.strokeStyle = "rgba(255, 213, 128, 0.09)";
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 0, gear.r, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (gear.r - 12), Math.sin(a) * (gear.r - 12));
        ctx.lineTo(Math.cos(a) * (gear.r + 10), Math.sin(a) * (gear.r + 10));
        ctx.stroke();
      }
      ctx.restore();
    });

    // Split-pathway basalt divider
    dividers.forEach((d) => {
      ctx.fillStyle = "#16202a";
      ctx.strokeStyle = "#ff7b2e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(d.x, d.y, d.w, d.h, 10);
      ctx.fill();
      ctx.stroke();

      // Glowing magma vein inside divider
      ctx.strokeStyle = "rgba(255, 118, 43, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(d.x + d.w / 2, d.y + 12);
      ctx.lineTo(d.x + d.w / 2 - 6, d.y + d.h * 0.5);
      ctx.lineTo(d.x + d.w / 2 + 5, d.y + d.h - 12);
      ctx.stroke();
    });

    // Stabilization Beacon
    ctx.save();
    ctx.translate(beacon.x, beacon.y);
    const bPulse = 1 + 0.1 * Math.sin(timeSec * 5);
    if (beacon.active) {
      const bGlow = ctx.createRadialGradient(0, 0, 4, 0, 0, 48 * bPulse);
      bGlow.addColorStop(0, "rgba(105, 240, 174, 0.85)");
      bGlow.addColorStop(1, "rgba(105, 240, 174, 0)");
      ctx.fillStyle = bGlow;
      ctx.beginPath(); ctx.arc(0, 0, 48 * bPulse, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = beacon.active ? "#69f0ae" : "rgba(255,255,255,0.22)";
    ctx.lineWidth = beacon.active ? 3.5 : 2;
    ctx.beginPath(); ctx.arc(0, 0, beacon.radius, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = beacon.active ? "#69f0ae" : "rgba(255,255,255,0.35)";
    ctx.font = '700 10px "Orbitron", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(beacon.active ? "EXIT" : "LOCKED", 0, 4);
    ctx.restore();

    // Geysers
    geysers.forEach((g) => {
      const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.4 + g.phase);
      const grad = ctx.createLinearGradient(g.x, H, g.x, H * 0.14);
      grad.addColorStop(0, `rgba(255, 130, 50, ${0.28 * pulse})`);
      grad.addColorStop(0.35, `rgba(95, 242, 255, ${0.18 * pulse})`);
      grad.addColorStop(1, "rgba(95, 242, 255, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(g.x - g.width / 2, H * 0.14, g.width, H * 0.86);

      ctx.fillStyle = "#1b2e3c";
      ctx.strokeStyle = "#ffd580";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(g.x - g.width * 0.56, H - 20, g.width * 1.12, 18, 6);
      ctx.fill();
      ctx.stroke();
    });

    // Steam Pressure Waves
    waves.forEach((w) => {
      ctx.save();
      ctx.strokeStyle = `rgba(95, 242, 255, ${w.alpha * 0.45})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, w.y);
      ctx.lineTo(W, w.y);
      ctx.stroke();
      ctx.restore();
    });

    // Steam Vent Obstacles
    hazards.forEach((h) => {
      const cycle = ((timeSec + h.phase) % h.period) / h.period;
      const warning = cycle > 0.42 && cycle <= 0.62 && syncEruptionTime <= 0;
      const erupting = cycle > 0.62 || syncEruptionTime > 0;

      if (erupting) {
        const jGrad = ctx.createLinearGradient(h.x, h.y, h.x, h.y - h.jetLen);
        jGrad.addColorStop(0, "rgba(255, 107, 43, 0.9)");
        jGrad.addColorStop(1, "rgba(255, 220, 180, 0)");
        ctx.fillStyle = jGrad;
        ctx.fillRect(h.x - 12, h.y - h.jetLen, 24, h.jetLen);
      } else if (warning) {
        ctx.strokeStyle = "rgba(255, 184, 77, 0.7)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(h.x, h.y);
        ctx.lineTo(h.x, h.y - h.jetLen * 0.65);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.fillStyle = "#221a18";
      ctx.strokeStyle = erupting ? "#ff5c38" : warning ? "#ffd580" : "#8c6239";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Dynamic Balancing & Collapsing Platforms
    platforms.forEach((plat) => {
      if (plat.collapsed) return;
      const absAng = Math.abs(plat.angle);
      const isBalanced = absAng < 0.08;
      const isDanger = absAng > 0.28;
      const strokeCol = plat.stabilized ? "#69f0ae" : isDanger ? "#ff6b2b" : isBalanced ? "#69f0ae" : "#ffd580";

      ctx.save();
      ctx.translate(plat.x, plat.y);
      ctx.rotate(plat.angle);

      ctx.fillStyle = plat.stabilized
        ? "rgba(22, 62, 52, 0.95)"
        : player.groundedPlatform === plat
          ? "rgba(22, 48, 68, 0.96)"
          : "rgba(14, 31, 45, 0.9)";
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = plat.stabilized ? 3 : 2.5;
      ctx.beginPath();
      ctx.roundRect(-plat.width / 2, -6, plat.width, 12, 6);
      ctx.fill();
      ctx.stroke();

      // Stabilization progress bar on platform
      if (!plat.stabilized && plat.stabProgress > 0) {
        ctx.fillStyle = "#69f0ae";
        ctx.fillRect(-plat.width / 2 + 6, -3, (plat.width - 12) * plat.stabProgress, 6);
      }

      ctx.fillStyle = strokeCol;
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Thermal cores
    cores.forEach((c) => {
      if (c.collected) return;
      const cy = c.y + Math.sin(timeSec * 3 + c.bob) * 10;
      ctx.save();
      ctx.translate(c.x, cy);
      ctx.rotate(timeSec * 1.6 + c.bob);

      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
      glow.addColorStop(0, "rgba(255, 213, 128, 0.9)");
      glow.addColorStop(1, "rgba(255, 140, 40, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = "#ffd580";
      ctx.strokeStyle = "#fff5db";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -12); ctx.lineTo(10, 0); ctx.lineTo(0, 12); ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Atmospheric lightning timer
    lightningTimer -= dt;
    if (lightningTimer <= 0) {
      const startX = W * (0.2 + Math.random() * 0.6);
      const pts = [{ x: startX, y: 0 }];
      let cx = startX;
      let cy = 0;
      for (let i = 0; i < 6; i++) {
        cx += (Math.random() - 0.5) * 70;
        cy += 24 + Math.random() * 26;
        pts.push({ x: cx, y: cy });
      }
      lightningBolt = { pts, life: 0.22, maxLife: 0.22 };
      lightningTimer = 3.2 + Math.random() * 4.5;
    }
    if (lightningBolt) {
      lightningBolt.life -= dt;
      if (lightningBolt.life <= 0) lightningBolt = null;
    }

    // Earthquake & Tectonic Disturbances
    quakeTimer -= dt;
    if (quakeTimer <= 0) {
      quakeTime = 1.6;
      quakeTimer = 6.5 + Math.random() * 5.0;
      playTone(75, 0.45, "sawtooth", 0.06, 45);
      // Spawn 2-3 falling rocks
      const rockCount = 2 + Math.floor(Math.random() * 2);
      for (let r = 0; r < rockCount; r++) {
        rocks.push({
          x: 60 + Math.random() * (W - 120),
          y: -20 - Math.random() * 40,
          vy: 120 + Math.random() * 90,
          radius: 10 + Math.random() * 7,
          rot: Math.random() * Math.PI
        });
      }
    }
    if (quakeTime > 0) {
      quakeTime = Math.max(0, quakeTime - dt);
      // Tectonic shift nudges unstabilized platforms
      platforms.forEach((p) => {
        if (!p.stabilized) {
          p.angularVel += (Math.random() - 0.5) * 1.4 * dt;
        }
      });
    }

    // Falling rocks physics & collision
    for (let i = rocks.length - 1; i >= 0; i--) {
      const rk = rocks[i];
      rk.vy += 260 * dt;
      rk.y += rk.vy * dt;
      rk.rot += 2.5 * dt;

      if (Math.hypot(player.x - rk.x, player.y - rk.y) < player.radius + rk.radius) {
        if (player.hitFlash <= 0) {
          player.hitFlash = 0.5;
          player.vy += 120;
          player.vx += (player.x >= rk.x ? 1 : -1) * 140;
          score = Math.max(0, score - 35);
          combo = 1;
          playTone(130, 0.18, "sawtooth", 0.07, 70);
        }
        rocks.splice(i, 1);
        continue;
      }
      if (Math.hypot(drone.x - rk.x, drone.y - rk.y) < drone.radius + rk.radius) {
        drone.vy += 110;
        rocks.splice(i, 1);
        continue;
      }
      if (rk.y > H + 30) rocks.splice(i, 1);
    }

    // Mechanical Puzzle Systems: Steam-Powered Bridge, Valves, Switches, Rotating Lock
    if (bridge.extend > 0.05) {
      const bw = bridge.width * bridge.extend;
      ctx.fillStyle = "rgba(25, 58, 72, 0.92)";
      ctx.strokeStyle = "#5ff2ff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bridge.x - bw / 2, bridge.y - 5, bw, 10, 5);
      ctx.fill();
      ctx.stroke();
    }

    valves.forEach((v) => {
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.spin);
      ctx.strokeStyle = v.open ? "#69f0ae" : "#ffd580";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, v.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-v.radius, 0); ctx.lineTo(v.radius, 0);
      ctx.moveTo(0, -v.radius); ctx.lineTo(0, v.radius);
      ctx.stroke();
      ctx.restore();
    });

    switches.forEach((sw) => {
      ctx.fillStyle = sw.active ? "#69f0ae" : "#ff9d3b";
      ctx.strokeStyle = "#fff5db";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });

    ctx.save();
    ctx.translate(lock.x, lock.y);
    ctx.rotate(lock.angle);
    ctx.strokeStyle = lock.unlocked ? "#69f0ae" : "#ff6b2b";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, lock.radius, 0, Math.PI * 1.5); ctx.stroke();
    ctx.restore();

    // Advanced Checkpoints & Industrial Machinery Pistons
    checkpoints.forEach((cp) => {
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.strokeStyle = cp.active ? "#69f0ae" : "rgba(95, 242, 255, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = cp.active ? "#69f0ae" : "rgba(95, 242, 255, 0.2)";
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    // Industrial Piston Machinery on upper flanks
    [W * 0.06, W * 0.94].forEach((mx, idx) => {
      const pistonY = H * 0.22 + Math.sin(timeSec * 2.2 + idx * Math.PI) * 18;
      ctx.fillStyle = "#1b2834";
      ctx.strokeStyle = "#ffd580";
      ctx.lineWidth = 2;
      ctx.fillRect(mx - 10, 0, 20, pistonY);
      ctx.strokeRect(mx - 10, 0, 20, pistonY);
    });

    // Falling Rocks
    rocks.forEach((rk) => {
      ctx.save();
      ctx.translate(rk.x, rk.y);
      ctx.rotate(rk.rot);
      ctx.fillStyle = "#3a2d28";
      ctx.strokeStyle = "#ff7b2e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-rk.radius, -rk.radius * 0.4);
      ctx.lineTo(0, -rk.radius);
      ctx.lineTo(rk.radius, -rk.radius * 0.2);
      ctx.lineTo(rk.radius * 0.6, rk.radius);
      ctx.lineTo(-rk.radius * 0.7, rk.radius * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Mechanical Puzzle Systems: Valves, Switches, Rotating Lock, Steam Bridge
    valves.forEach((v) => {
      if (v.open) {
        v.spin += 4 * dt;
        return;
      }
      const nearPlayer = Math.hypot(player.x - v.x, player.y - v.y) < player.radius + v.radius + 10;
      const nearDrone = Math.hypot(drone.x - v.x, drone.y - v.y) < drone.radius + v.radius + 10;
      if (nearPlayer || nearDrone) {
        v.open = true;
        score += 150;
        playTone(480, 0.2, "triangle", 0.08, 720);
      }
    });

    switches.forEach((sw) => {
      if (sw.active) return;
      const hitP = Math.hypot(player.x - sw.x, player.y - sw.y) < player.radius + sw.radius;
      const hitD = Math.hypot(drone.x - sw.x, drone.y - sw.y) < drone.radius + sw.radius;
      if (hitP || hitD) {
        sw.active = true;
        score += 150;
        playTone(600, 0.16, "triangle", 0.08, 900);
      }
    });

    const openValves = valves.filter((v) => v.open).length;
    const activeSwitches = switches.filter((s) => s.active).length;
    bridge.active = openValves >= 1 || activeSwitches >= 1;
    bridge.extend += ((bridge.active ? 1 : 0) - bridge.extend) * 4 * dt;

    if (openValves === valves.length && activeSwitches === switches.length && !lock.unlocked) {
      lock.unlocked = true;
      score += 300;
      playTone(820, 0.25, "triangle", 0.09, 1180);
      checkBeaconUnlock();
    }
    lock.angle += (lock.unlocked ? 2.5 : 0.4) * dt;

    // Steam-Powered Bridge collision
    if (bridge.extend > 0.75) {
      const bHalf = (bridge.width * bridge.extend) / 2;
      [player, drone].forEach((g) => {
        if (Math.abs(g.x - bridge.x) <= bHalf && g.vy >= 0 && g.y + g.radius >= bridge.y - 6 && g.y + g.radius <= bridge.y + 14) {
          g.y = bridge.y - g.radius;
          g.vy = 0;
        }
      });
    }

    // Advanced Checkpoints & Survival Hull
    checkpoints.forEach((cp) => {
      if (!cp.active && Math.hypot(player.x - cp.x, player.y - cp.y) < player.radius + 20) {
        cp.active = true;
        respawnPos = { x: cp.x, y: cp.y - 12 };
        score += 100;
        playTone(680, 0.14, "sine", 0.07, 920);
      }
    });

    if (player.hitFlash > 0) {
      hull = Math.max(0, hull - 18 * dt);
      if (hull <= 0) {
        hull = 100;
        player.x = respawnPos.x;
        player.y = respawnPos.y;
        player.vx = 0;
        player.vy = 0;
        player.pressure = 18;
        player.overheated = false;
      }
    }

    // Particles
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    // Player Vent-Steam Gyroscope Character
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);

    if (player.boostActive) {
      const flame = ctx.createRadialGradient(0, 24, 2, 0, 34, 28);
      flame.addColorStop(0, "#fff2b2");
      flame.addColorStop(0.5, "#ff8b2b");
      flame.addColorStop(1, "rgba(255, 90, 20, 0)");
      ctx.fillStyle = flame;
      ctx.beginPath(); ctx.arc(0, 30, 26, 0, Math.PI * 2); ctx.fill();
    }

    if (player.ventActive) {
      ctx.strokeStyle = "rgba(95, 242, 255, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 7 + Math.sin(timeSec * 18) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 1. Outer Brass Gimbal Ring
    ctx.save();
    ctx.rotate(player.gimbalOuter);
    ctx.strokeStyle = player.hitFlash > 0 || player.overheated ? "#ff5c38" : "#ffd580";
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(0, 0, player.radius, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (player.radius - 4), Math.sin(a) * (player.radius - 4));
      ctx.lineTo(Math.cos(a) * (player.radius + 3), Math.sin(a) * (player.radius + 3));
      ctx.stroke();
    }
    ctx.restore();

    // 2. Middle Cyan-Steel Gimbal Ring
    ctx.save();
    ctx.rotate(player.gimbalMid);
    ctx.strokeStyle = "#5ff2ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 0, player.radius - 3, player.radius * 0.48, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // 3. Inner High-Speed Rotor Ring
    ctx.save();
    ctx.rotate(player.gimbalInner);
    ctx.strokeStyle = player.ventActive ? "#69f0ae" : "#ffb84d";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, player.radius * 0.65, player.radius * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // Core Pod
    ctx.fillStyle = "#0a1926";
    ctx.strokeStyle = "#ffd580";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = player.hitFlash > 0 || player.overheated ? "#ff5c38" : player.ventActive ? "#69f0ae" : "#5ff2ff";
    ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();

    // Pressure Arc Gauge
    const pRatio = Math.max(0, Math.min(1, player.pressure / 100));
    ctx.strokeStyle = player.overheated ? "#ff5c38" : "rgba(255, 213, 128, 0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius + 5, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 0.7 * pRatio);
    ctx.stroke();

    ctx.restore();

    // Aim indicator
    if (pointer.active && !paused && !cleared) {
      ctx.save();
      ctx.strokeStyle = "rgba(95, 242, 255, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke();
      ctx.restore();
    }

    // Secondary Gyroscope (Cyan-Emerald Companion)
    ctx.save();
    ctx.translate(drone.x, drone.y);
    ctx.rotate(drone.tilt);
    if (drone.boostActive) {
      const f2 = ctx.createRadialGradient(0, 18, 2, 0, 26, 20);
      f2.addColorStop(0, "#b8ffea");
      f2.addColorStop(1, "rgba(95, 242, 255, 0)");
      ctx.fillStyle = f2;
      ctx.beginPath(); ctx.arc(0, 22, 18, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save();
    ctx.rotate(drone.gimbalOuter);
    ctx.strokeStyle = "#5ff2ff";
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(0, 0, drone.radius, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.rotate(drone.gimbalMid);
    ctx.strokeStyle = "#69f0ae";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, drone.radius - 3, drone.radius * 0.46, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#0a1926";
    ctx.strokeStyle = "#69f0ae";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();

    ctx.restore(); // End quake camera shake
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    if (!paused && !cleared) {
      update(dt, now / 1000);
    }
    render(now / 1000);
    rafId = requestAnimationFrame(loop);
  }

  window.GeyserGame = {
    start(level) {
      setupLevel(level);
      running = true;
      lastTime = performance.now();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
      canvas.focus();
    },
    restart() {
      if (currentLevel) {
        setupLevel(currentLevel);
        canvas.focus();
      }
    },
    resume() {
      if (paused) togglePause();
    },
    setSound(enabled) {
      soundOn = Boolean(enabled);
    },
    stop() {
      running = false;
      paused = false;
      cleared = false;
      hideOverlays();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
  };
})();
