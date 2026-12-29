// ==================== GEYSER GYROSCOPE GAMEPLAY ENGINE ====================
// Features: Player gyroscope character, 2D physics, keyboard/mouse/gyro input,
// level-specific geyser layouts, stabilization beacon, pause/clear overlays,
// timer/score tracking, and Web Audio SFX.

(function () {
  const canvas = document.getElementById("game-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const W = canvas.width;
  const H = canvas.height;

  // HUD & Overlay references
  const hudLevel = document.getElementById("hud-level");
  const hudCores = document.getElementById("hud-cores");
  const hudTimer = document.getElementById("hud-timer");
  const hudTilt = document.getElementById("hud-tilt");
  const hudPressureFill = document.getElementById("hud-pressure-fill");
  const btnGyro = document.getElementById("btn-gyro");
  const btnVent = document.getElementById("btn-vent");

  const pauseOverlay = document.getElementById("pause-overlay");
  const clearOverlay = document.getElementById("clear-overlay");
  const clearStars = document.getElementById("clear-stars");
  const clearTime = document.getElementById("clear-time");
  const clearScore = document.getElementById("clear-score");

  // Simple Web Audio synthesizer for crisp SFX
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
  let currentLevel = null;

  // Input state
  const keys = { left: false, right: false, up: false, vent: false };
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
    spinAngle: 0,
    pressure: 18,
    overheated: false,
    boostActive: false,
    ventActive: false
  };

  // Environment entities
  let geysers = [];
  let cores = [];
  let particles = [];
  let collectedCores = 0;
  const beacon = { x: W / 2, y: 68, radius: 28, active: false };

  function hideOverlays() {
    if (pauseOverlay) pauseOverlay.hidden = true;
    if (clearOverlay) clearOverlay.hidden = true;
  }

  function setupLevel(level) {
    currentLevel = level;
    collectedCores = 0;
    elapsed = 0;
    paused = false;
    cleared = false;
    particles = [];
    beacon.active = false;
    hideOverlays();

    player.x = W / 2;
    player.y = H * 0.62;
    player.vx = 0;
    player.vy = 0;
    player.tilt = 0;
    player.angularVel = 0;
    player.pressure = 18;
    player.overheated = false;

    const strengthBoost = 1 + (level.id - 1) * 0.08;
    const isHard = level.id >= 5;
    const isMid = level.id >= 3;

    geysers = [
      { x: W * (isMid ? 0.16 : 0.18), width: isHard ? 68 : 80, strength: 420 * strengthBoost, phase: 0 },
      { x: W * 0.5, width: isHard ? 82 : 98, strength: 520 * strengthBoost, phase: 1.4 },
      { x: W * (isMid ? 0.84 : 0.82), width: isHard ? 68 : 80, strength: 420 * strengthBoost, phase: 2.8 }
    ];

    const moveAmp = isHard ? 55 : isMid ? 28 : 0;
    cores = [
      { baseX: W * 0.18, x: W * 0.18, y: H * 0.3, collected: false, bob: 0, amp: moveAmp },
      { baseX: W * 0.5, x: W * 0.5, y: H * 0.28, collected: false, bob: 1.8, amp: moveAmp * 0.6 },
      { baseX: W * 0.82, x: W * 0.82, y: H * 0.3, collected: false, bob: 3.1, amp: moveAmp }
    ];

    if (hudLevel) hudLevel.textContent = `${level.code} — ${level.name}`;
    updateHud();
  }

  function updateHud() {
    if (hudCores) hudCores.textContent = `${collectedCores} / ${cores.length}`;
    if (hudTimer) hudTimer.textContent = formatTime(elapsed);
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

  function completeSector() {
    if (cleared) return;
    cleared = true;
    playTone(523.25, 0.18, "triangle", 0.09);
    setTimeout(() => playTone(659.25, 0.18, "triangle", 0.09), 110);
    setTimeout(() => playTone(783.99, 0.32, "triangle", 0.1), 220);

    const stars = elapsed <= 18 ? 3 : elapsed <= 32 ? 2 : 1;
    const score = Math.max(250, Math.round(1500 - elapsed * 18 + stars * 300));

    if (clearStars) {
      clearStars.innerHTML = "";
      for (let i = 0; i < 3; i++) {
        clearStars.innerHTML += i < stars ? "&#9733;" : '<span style="opacity:0.25">&#9733;</span>';
      }
    }
    if (clearTime) clearTime.textContent = formatTime(elapsed);
    if (clearScore) clearScore.textContent = String(score);
    if (clearOverlay) clearOverlay.hidden = false;

    if (typeof window.onSectorCleared === "function" && currentLevel) {
      window.onSectorCleared(currentLevel.id, stars, elapsed, score);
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
  }

  function onKeyUp(e) {
    const code = e.code;
    if (code === "ArrowLeft" || code === "KeyA") keys.left = false;
    if (code === "ArrowRight" || code === "KeyD") keys.right = false;
    if (code === "Space" || code === "ArrowUp" || code === "KeyW") keys.up = false;
    if (code === "KeyE" || code === "ShiftLeft" || code === "ShiftRight") keys.vent = false;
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

    // Tilt physics
    const targetTilt = steer * 0.58;
    player.angularVel += (targetTilt - player.tilt) * 14 * dt;
    player.angularVel *= Math.pow(0.08, dt);
    player.tilt += player.angularVel * dt;

    // Movement physics
    player.vx += steer * 640 * dt;
    player.vy += 310 * dt;

    // Boost
    const wantsBoost = (keys.up || pointer.down) && !player.overheated;
    player.boostActive = wantsBoost;
    if (wantsBoost) {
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

    // Vent steam
    player.ventActive = keys.vent;
    if (keys.vent) {
      player.pressure = Math.max(0, player.pressure - 60 * dt);
      if (player.pressure <= 35) player.overheated = false;
      spawnParticle(
        player.x + (Math.random() - 0.5) * 32,
        player.y + (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 160,
        -40 - Math.random() * 80,
        8 + Math.random() * 8,
        "rgba(95, 242, 255, 0.45)",
        0.55
      );
    } else if (!wantsBoost) {
      player.pressure = Math.max(10, player.pressure - 14 * dt);
      if (player.pressure <= 45) player.overheated = false;
    }

    // Geysers
    geysers.forEach((g) => {
      const pulse = 0.72 + 0.28 * Math.sin(timeSec * 2.4 + g.phase);
      if (Math.abs(player.x - g.x) < g.width * 0.55 && player.y > H * 0.12) {
        player.vy -= g.strength * pulse * Math.max(0.25, player.y / H) * dt;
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

    // Integrate & damp
    player.vx *= Math.pow(0.24, dt);
    player.vy *= Math.pow(0.55, dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.spinAngle += (2.4 + Math.abs(player.vx) * 0.012 + (wantsBoost ? 4 : 0)) * dt;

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
        if (collectedCores === cores.length) {
          beacon.active = true;
        }
      }
    });

    // Stabilization beacon check
    if (beacon.active && Math.hypot(player.x - beacon.x, player.y - beacon.y) < player.radius + beacon.radius) {
      completeSector();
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
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#050e16");
    bg.addColorStop(0.65, "#0b2030");
    bg.addColorStop(1, "#142a37");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Arena grid
    ctx.strokeStyle = "rgba(95, 242, 255, 0.04)";
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 60) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += 60) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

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

    // Particles
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    // Player Gyroscope Character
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

    ctx.strokeStyle = player.overheated ? "#ff5c38" : "#ffd580";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, 0, player.radius, 0, Math.PI * 2); ctx.stroke();

    ctx.save();
    ctx.rotate(player.spinAngle);
    ctx.strokeStyle = "#5ff2ff";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 0, player.radius - 3, player.radius * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#0a1926";
    ctx.strokeStyle = "#ffd580";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = player.overheated ? "#ff5c38" : "#5ff2ff";
    ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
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
