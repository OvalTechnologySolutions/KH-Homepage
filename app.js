(() => {
  const shell = document.querySelector(".shell");
  const views = document.querySelectorAll(".view");
  const navButtons = document.querySelectorAll("[data-route]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Waveform elements (Beats view only, collapsible)
  const wavePanel = document.getElementById("wavePanel");
  const waveToggleBtn = document.getElementById("waveToggleBtn");
  const canvas = document.getElementById("scope");
  const ctx = canvas.getContext("2d");

  // MP3 Player & Beat Storefront elements
  const uploadBtn = document.getElementById("uploadBtn");
  const beatInput = document.getElementById("beatInput");
  const coverUploadBtn = document.getElementById("coverUploadBtn");
  const coverInput = document.getElementById("coverInput");
  const cardCoverInput = document.getElementById("cardCoverInput");
  const defaultPriceInput = document.getElementById("defaultPriceInput");
  const pendingCoverBar = document.getElementById("pendingCoverBar");
  const pendingCoverName = document.getElementById("pendingCoverName");
  const clearPendingCoverBtn = document.getElementById("clearPendingCoverBtn");
  const storeGrid = document.getElementById("storeGrid");
  const storeCount = document.getElementById("storeCount");

  const nowFilename = document.getElementById("nowFilename");
  const timeDisplay = document.getElementById("timeDisplay");
  const playBtn = document.getElementById("playBtn");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const seekBar = document.getElementById("seekBar");
  const volBar = document.getElementById("volBar");

  // Turntable Mixing & Mastering elements
  const deckSurface = document.getElementById("deckSurface");
  const platter = document.getElementById("platter");
  const deckReadout = document.getElementById("deckReadout");
  const tierCards = document.querySelectorAll(".tier-card");
  const mixingCheckoutBtn = document.getElementById("mixingCheckoutBtn");

  // Contact Notepad Mailbox elements
  const contactForm = document.getElementById("contactForm");
  const contactStatus = document.getElementById("contactStatus");
  const copyEmailBtn = document.getElementById("copyEmailBtn");

  let activeView = "home";
  let waveCollapsed = false;

  let width = 0;
  let height = 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  let phase = 0;

  // Web Audio state
  let audioCtx = null;
  let inputAnalyser = null;
  let inputTimeData = null;
  let inputFreqData = null;

  let playerAudio = null;
  let playerSource = null;
  let activeObjectUrl = null;
  let isPlayerPlaying = false;

  // Beat Storefront state (persisted in IndexedDB)
  const DB_NAME = "kobehouse_beats_db";
  const DB_VERSION = 2;
  const STORE_NAME = "tracks";
  let tracks = [];
  let currentTrackIndex = -1;
  let isSeeking = false;
  let pendingCover = null; // { blob, type, name }
  let coverTargetIndex = -1;
  const coverObjectUrls = new Map();

  // ---------- Navigation ----------
  function setView(viewName) {
    activeView = viewName;
    views.forEach((v) => {
      v.classList.toggle("is-active", v.dataset.view === viewName);
    });
    navButtons.forEach((btn) => {
      if (btn.classList.contains("nav-btn")) {
        btn.setAttribute("aria-current", btn.dataset.route === viewName ? "page" : "false");
      }
    });
    if (viewName === "beats" && !waveCollapsed) {
      requestAnimationFrame(resizeCanvas);
    }
  }

  navButtons.forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.route));
  });

  // ---------- Collapsible Waveform ----------
  waveToggleBtn.addEventListener("click", () => {
    waveCollapsed = !waveCollapsed;
    wavePanel.classList.toggle("is-collapsed", waveCollapsed);
    waveToggleBtn.setAttribute("aria-expanded", String(!waveCollapsed));
    waveToggleBtn.textContent = waveCollapsed ? "Wave: Hidden" : "Wave: Open";
    if (!waveCollapsed) {
      setTimeout(resizeCanvas, 230);
    }
  });

  function resizeCanvas() {
    if (activeView !== "beats" || waveCollapsed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("pointermove", (e) => {
    pointerX = e.clientX / Math.max(window.innerWidth, 1);
    pointerY = e.clientY / Math.max(window.innerHeight, 1);
  }, { passive: true });

  // ---------- Web Audio Analyser ----------
  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContext();
      inputAnalyser = audioCtx.createAnalyser();
      inputAnalyser.fftSize = 512;
      inputAnalyser.smoothingTimeConstant = 0.78;
      inputTimeData = new Uint8Array(inputAnalyser.frequencyBinCount);
      inputFreqData = new Uint8Array(inputAnalyser.frequencyBinCount);
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function ensurePlayerAudio() {
    ensureAudioContext();
    if (!playerAudio) {
      playerAudio = new Audio();
      playerAudio.crossOrigin = "anonymous";
      playerAudio.volume = parseFloat(volBar.value);

      playerSource = audioCtx.createMediaElementSource(playerAudio);
      playerSource.connect(inputAnalyser);
      inputAnalyser.connect(audioCtx.destination);

      playerAudio.addEventListener("timeupdate", () => {
        if (!isSeeking && playerAudio.duration) {
          seekBar.value = String((playerAudio.currentTime / playerAudio.duration) * 100);
          timeDisplay.textContent = `${formatTime(playerAudio.currentTime)} / ${formatTime(playerAudio.duration)}`;
        }
      });

      playerAudio.addEventListener("loadedmetadata", () => {
        if (currentTrackIndex >= 0 && tracks[currentTrackIndex]) {
          tracks[currentTrackIndex].duration = playerAudio.duration;
          saveTrackToDB(tracks[currentTrackIndex]).catch(() => {});
          timeDisplay.textContent = `0:00 / ${formatTime(playerAudio.duration)}`;
          renderStore();
        }
      });

      playerAudio.addEventListener("ended", () => {
        if (tracks.length > 1) {
          playTrack((currentTrackIndex + 1) % tracks.length);
        } else {
          isPlayerPlaying = false;
          playBtn.textContent = "Play";
          playBtn.setAttribute("aria-pressed", "false");
          renderStore();
        }
      });
    }
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  // ---------- IndexedDB Beat Storefront Persistence ----------
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveTrackToDB(track) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(track);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteTrackFromDB(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadTracksFromDB() {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  // ---------- Cover Helpers (PNG, GIF, Video) ----------
  function isCoverFile(file) {
    return (
      file &&
      (file.type.startsWith("image/") ||
        file.type.startsWith("video/") ||
        /\.(png|gif|jpe?g|webp|mp4|mov|webm|m4v)$/i.test(file.name))
    );
  }

  function isAudioFile(file) {
    return (
      file &&
      (file.type.startsWith("audio/") ||
        /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name))
    );
  }

  function getCoverUrl(track) {
    if (!track.coverBlob) return null;
    if (!coverObjectUrls.has(track.id)) {
      coverObjectUrls.set(track.id, URL.createObjectURL(track.coverBlob));
    }
    return coverObjectUrls.get(track.id);
  }

  function revokeCoverUrl(id) {
    if (coverObjectUrls.has(id)) {
      URL.revokeObjectURL(coverObjectUrls.get(id));
      coverObjectUrls.delete(id);
    }
  }

  function updatePendingCoverUI() {
    if (pendingCover) {
      pendingCoverBar.hidden = false;
      pendingCoverName.textContent = `Queued cover: ${pendingCover.name}`;
    } else {
      pendingCoverBar.hidden = true;
      pendingCoverName.textContent = "Cover queued: none";
    }
  }

  coverUploadBtn.addEventListener("click", () => coverInput.click());
  coverInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (isCoverFile(file)) {
      pendingCover = { blob: file, type: file.type, name: file.name };
      updatePendingCoverUI();
    }
    coverInput.value = "";
  });

  clearPendingCoverBtn.addEventListener("click", () => {
    pendingCover = null;
    updatePendingCoverUI();
  });

  cardCoverInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (coverTargetIndex >= 0 && tracks[coverTargetIndex] && isCoverFile(file)) {
      const track = tracks[coverTargetIndex];
      revokeCoverUrl(track.id);
      track.coverBlob = file;
      track.coverType = file.type;
      await saveTrackToDB(track);
      renderStore();
    }
    coverTargetIndex = -1;
    cardCoverInput.value = "";
  });

  // ---------- KobeHouse Beat Storefront & MP3 Player ----------
  function renderStore() {
    storeCount.textContent = `${tracks.length} ${tracks.length === 1 ? "Beat" : "Beats"}`;
    storeGrid.innerHTML = "";

    if (tracks.length === 0) {
      const empty = document.createElement("div");
      empty.className = "store-empty";
      empty.textContent =
        "No beats uploaded yet. Set a price, optionally attach a PNG/GIF/video cover, and click Upload Beat or drop audio files here.";
      storeGrid.appendChild(empty);
      return;
    }

    tracks.forEach((track, idx) => {
      const isActive = idx === currentTrackIndex;
      const card = document.createElement("article");
      card.className = "beat-card" + (isActive ? " is-playing" : "");

      // Cover slot (PNG, GIF, or Video)
      const cover = document.createElement("div");
      cover.className = "beat-cover";
      cover.title = isActive && isPlayerPlaying ? "Pause beat" : `Play ${track.name}`;
      cover.addEventListener("click", () => {
        if (isActive) {
          playBtn.click();
        } else {
          playTrack(idx);
        }
      });

      const coverUrl = getCoverUrl(track);
      if (coverUrl) {
        const isVideo =
          (track.coverType && track.coverType.startsWith("video/")) ||
          /\.(mp4|mov|webm|m4v)$/i.test(track.coverType || "");
        if (isVideo) {
          const vid = document.createElement("video");
          vid.src = coverUrl;
          vid.autoplay = true;
          vid.loop = true;
          vid.muted = true;
          vid.playsInline = true;
          vid.setAttribute("playsinline", "");
          cover.appendChild(vid);
        } else {
          const img = document.createElement("img");
          img.src = coverUrl;
          img.alt = track.name;
          cover.appendChild(img);
        }
      } else {
        const ph = document.createElement("div");
        ph.className = "beat-cover-placeholder";
        ph.textContent = "KH // NO COVER";
        cover.appendChild(ph);
      }

      if (isActive && isPlayerPlaying) {
        const badge = document.createElement("span");
        badge.className = "beat-cover-badge";
        badge.textContent = "Playing";
        cover.appendChild(badge);
      }

      // Info & Controls
      const info = document.createElement("div");
      info.className = "beat-info";

      const titleRow = document.createElement("div");
      titleRow.className = "beat-title-row";

      const nameEl = document.createElement("div");
      nameEl.className = "beat-name";
      nameEl.textContent = track.name;
      nameEl.title = track.name;

      const durEl = document.createElement("span");
      durEl.className = "beat-duration";
      durEl.textContent = track.duration ? formatTime(track.duration) : "AUDIO";

      titleRow.append(nameEl, durEl);

      const controlsRow = document.createElement("div");
      controlsRow.className = "beat-controls-row";

      const priceWrap = document.createElement("label");
      priceWrap.className = "beat-price-wrap";
      priceWrap.title = "Set beat price";
      const dollar = document.createElement("span");
      dollar.textContent = "$";
      const priceInput = document.createElement("input");
      priceInput.type = "number";
      priceInput.min = "0";
      priceInput.step = "1";
      priceInput.className = "beat-price-input";
      priceInput.value = String(track.price ?? 25);
      priceInput.setAttribute("aria-label", `Price for ${track.name}`);
      priceInput.addEventListener("change", async () => {
        const parsed = Math.max(0, Number(priceInput.value) || 0);
        track.price = parsed;
        priceInput.value = String(parsed);
        await saveTrackToDB(track);
      });
      priceWrap.append(dollar, priceInput);

      const actions = document.createElement("div");
      actions.className = "beat-card-actions";

      const cardPlayBtn = document.createElement("button");
      cardPlayBtn.type = "button";
      cardPlayBtn.className = "beat-btn" + (isActive && isPlayerPlaying ? " is-active" : "");
      cardPlayBtn.textContent = isActive && isPlayerPlaying ? "Pause" : "Play";
      cardPlayBtn.addEventListener("click", () => {
        if (isActive) playBtn.click();
        else playTrack(idx);
      });

      const coverBtn = document.createElement("button");
      coverBtn.type = "button";
      coverBtn.className = "beat-btn";
      coverBtn.textContent = "Cover";
      coverBtn.title = "Upload PNG, GIF, or Video cover";
      coverBtn.addEventListener("click", () => {
        coverTargetIndex = idx;
        cardCoverInput.click();
      });

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "beat-btn";
      removeBtn.textContent = "×";
      removeBtn.title = `Remove ${track.name}`;
      removeBtn.addEventListener("click", async () => {
        await removeTrack(idx);
      });

      actions.append(cardPlayBtn, coverBtn, removeBtn);
      controlsRow.append(priceWrap, actions);
      info.append(titleRow, controlsRow);
      card.append(cover, info);
      storeGrid.appendChild(card);
    });
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList);
    const audioFiles = files.filter(isAudioFile);
    const coverFiles = files.filter(isCoverFile);

    if (coverFiles.length > 0 && audioFiles.length === 0) {
      const f = coverFiles[0];
      pendingCover = { blob: f, type: f.type, name: f.name };
      updatePendingCoverUI();
      return;
    }

    if (audioFiles.length === 0) return;

    const priceVal = Math.max(0, Number(defaultPriceInput.value) || 0);
    const firstNewIndex = tracks.length;

    for (let i = 0; i < audioFiles.length; i++) {
      const file = audioFiles[i];
      const coverForTrack = coverFiles[i]
        ? { blob: coverFiles[i], type: coverFiles[i].type }
        : pendingCover
          ? { blob: pendingCover.blob, type: pendingCover.type }
          : { blob: null, type: null };

      const record = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        blob: file,
        duration: null,
        price: priceVal,
        coverBlob: coverForTrack.blob,
        coverType: coverForTrack.type
      };
      tracks.push(record);
      await saveTrackToDB(record);
    }

    if (pendingCover) {
      pendingCover = null;
      updatePendingCoverUI();
    }

    renderStore();
    if (currentTrackIndex === -1) {
      playTrack(firstNewIndex);
    }
  }

  async function removeTrack(idx) {
    const removed = tracks[idx];
    if (!removed) return;
    revokeCoverUrl(removed.id);
    tracks.splice(idx, 1);
    await deleteTrackFromDB(removed.id);

    if (idx === currentTrackIndex) {
      if (playerAudio) {
        playerAudio.pause();
        playerAudio.removeAttribute("src");
      }
      isPlayerPlaying = false;
      currentTrackIndex = -1;
      nowFilename.textContent = "No track loaded — upload beats below";
      timeDisplay.textContent = "0:00 / 0:00";
      seekBar.value = "0";
      playBtn.textContent = "Play";
      playBtn.setAttribute("aria-pressed", "false");
    } else if (idx < currentTrackIndex) {
      currentTrackIndex--;
    }
    renderStore();
  }

  function playTrack(idx) {
    const track = tracks[idx];
    if (!track) return;
    ensurePlayerAudio();

    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = URL.createObjectURL(track.blob);

    currentTrackIndex = idx;
    playerAudio.src = activeObjectUrl;
    nowFilename.textContent = track.name;

    playerAudio.play().then(() => {
      isPlayerPlaying = true;
      playBtn.textContent = "Pause";
      playBtn.setAttribute("aria-pressed", "true");
      renderStore();
    }).catch(() => {});
  }

  playBtn.addEventListener("click", () => {
    if (tracks.length === 0) {
      beatInput.click();
      return;
    }
    if (currentTrackIndex === -1) {
      playTrack(0);
      return;
    }
    ensurePlayerAudio();
    if (isPlayerPlaying) {
      playerAudio.pause();
      isPlayerPlaying = false;
      playBtn.textContent = "Play";
      playBtn.setAttribute("aria-pressed", "false");
      renderStore();
    } else {
      playerAudio.play().then(() => {
        isPlayerPlaying = true;
        playBtn.textContent = "Pause";
        playBtn.setAttribute("aria-pressed", "true");
        renderStore();
      }).catch(() => {});
    }
  });

  prevBtn.addEventListener("click", () => {
    if (tracks.length === 0) return;
    const nextIdx = currentTrackIndex <= 0 ? tracks.length - 1 : currentTrackIndex - 1;
    playTrack(nextIdx);
  });

  nextBtn.addEventListener("click", () => {
    if (tracks.length === 0) return;
    const nextIdx = currentTrackIndex >= tracks.length - 1 ? 0 : currentTrackIndex + 1;
    playTrack(nextIdx);
  });

  seekBar.addEventListener("input", () => {
    isSeeking = true;
    if (playerAudio && playerAudio.duration) {
      const target = (parseFloat(seekBar.value) / 100) * playerAudio.duration;
      timeDisplay.textContent = `${formatTime(target)} / ${formatTime(playerAudio.duration)}`;
    }
  });

  seekBar.addEventListener("change", () => {
    if (playerAudio && playerAudio.duration) {
      playerAudio.currentTime = (parseFloat(seekBar.value) / 100) * playerAudio.duration;
    }
    isSeeking = false;
  });

  volBar.addEventListener("input", () => {
    if (playerAudio) playerAudio.volume = parseFloat(volBar.value);
  });

  uploadBtn.addEventListener("click", () => beatInput.click());
  beatInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length) {
      addFiles(e.target.files);
    }
    beatInput.value = "";
  });

  ["dragenter", "dragover"].forEach((evt) => {
    shell.addEventListener(evt, (e) => {
      e.preventDefault();
      shell.classList.add("is-dragging");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    shell.addEventListener(evt, (e) => {
      e.preventDefault();
      shell.classList.remove("is-dragging");
    });
  });

  shell.addEventListener("drop", (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      setView("beats");
      addFiles(e.dataTransfer.files);
    }
  });

  // ---------- Turntable Mixing & Mastering ----------
  const tierLabels = {
    single: "SINGLE — $20",
    ep: "EP (UP TO 5) — $75",
    album: "ALBUM (UP TO 10) — $135"
  };

  const tierSubjects = {
    single: "Mixing & Mastering — Single ($20)",
    ep: "Mixing & Mastering — EP ($75)",
    album: "Mixing & Mastering — Album ($135)"
  };

  let selectedTier = null;

  tierCards.forEach((card) => {
    card.addEventListener("click", () => {
      const tier = card.dataset.tier;
      selectedTier = tier;
      tierCards.forEach((c) => c.setAttribute("aria-pressed", String(c === card)));
      deckSurface.dataset.tier = tier;
      platter.classList.add("is-spinning");
      deckReadout.textContent = tierLabels[tier] || "READY";

      if (mixingCheckoutBtn) {
        mixingCheckoutBtn.disabled = false;
        mixingCheckoutBtn.textContent = `Checkout — ${tierLabels[tier]}`;
      }
    });
  });

  if (mixingCheckoutBtn) {
    mixingCheckoutBtn.addEventListener("click", () => {
      if (!selectedTier) return;
      const subjectSelect = document.getElementById("contactSubject");
      if (subjectSelect && tierSubjects[selectedTier]) {
        subjectSelect.value = tierSubjects[selectedTier];
      }
      if (contactStatus) {
        contactStatus.textContent = `Checkout inquiry: ${tierLabels[selectedTier]} → sound@kobehousestudio.com`;
      }
      setView("contact");
    });
  }

  // ---------- Contact Notepad Mailbox ----------
  if (copyEmailBtn) {
    copyEmailBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText("sound@kobehousestudio.com");
        copyEmailBtn.textContent = "Copied";
        setTimeout(() => {
          copyEmailBtn.textContent = "Copy Email";
        }, 1800);
      } catch {
        contactStatus.textContent = "Email: sound@kobehousestudio.com";
      }
    });
  }

  if (contactForm) {
    contactForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("contactName").value.trim();
      const number = document.getElementById("contactNumber").value.trim();
      const email = document.getElementById("contactEmail").value.trim();
      const subject = document.getElementById("contactSubject").value;
      const message = document.getElementById("contactMessage").value.trim();

      const bodyLines = [
        `Name: ${name}`,
        `Number: ${number || "N/A"}`,
        `Email: ${email}`,
        "",
        message
      ];

      const mailtoUrl =
        `mailto:sound@kobehousestudio.com?subject=${encodeURIComponent(`[KobeHouse] ${subject} — ${name}`)}` +
        `&body=${encodeURIComponent(bodyLines.join("\n"))}`;

      window.location.href = mailtoUrl;
      contactStatus.textContent = "Note prepared for sound@kobehousestudio.com";
    });
  }

  // ---------- Reactive Waveform Loop ----------
  function getAudioFrame() {
    if (!isPlayerPlaying || !inputAnalyser || !inputFreqData) {
      return { energy: 0, waveData: null };
    }

    inputAnalyser.getByteFrequencyData(inputFreqData);
    inputAnalyser.getByteTimeDomainData(inputTimeData);

    let bassSum = 0;
    for (let i = 0; i < 6; i++) bassSum += inputFreqData[i];
    const bass = (bassSum / 6) / 255;

    let midSum = 0;
    for (let i = 6; i < 32; i++) midSum += inputFreqData[i];
    const mid = (midSum / 26) / 255;

    return {
      energy: Math.min(1.8, bass * 1.4 + mid * 0.8),
      waveData: inputTimeData
    };
  }

  function draw() {
    const audio = getAudioFrame();

    if (activeView === "beats" && !waveCollapsed && width > 0 && height > 0) {
      ctx.clearRect(0, 0, width, height);
      const midY = height / 2;
      const lines = 7;

      ctx.strokeStyle = "#181715";
      ctx.lineWidth = 1;

      for (let l = 0; l < lines; l++) {
        const ratio = (l / (lines - 1)) - 0.5;
        ctx.beginPath();
        const stepX = 6;
        for (let x = 0; x <= width; x += stepX) {
          const nx = x / Math.max(width, 1);
          const env = Math.sin(nx * Math.PI);
          const freq = 3.5 + pointerX * 4 + l * 0.35;
          const amp = (12 + pointerY * 18 + audio.energy * 30) * env;

          let liveSample = 0;
          if (audio.waveData) {
            const idx = Math.min(audio.waveData.length - 1, Math.floor(nx * audio.waveData.length));
            liveSample = ((audio.waveData[idx] - 128) / 128) * 34 * env;
          }

          const y = midY +
            liveSample * (0.7 + ratio * 0.4) +
            Math.sin(nx * freq * Math.PI + phase + ratio * 1.6) * amp * (0.65 + ratio * 0.5) +
            Math.cos(nx * (freq * 1.9) * Math.PI - phase * 0.7) * (amp * 0.25);

          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    if (!reducedMotion) {
      phase += 0.014 + audio.energy * 0.018;
      requestAnimationFrame(draw);
    }
  }

  // Init
  loadTracksFromDB().then((saved) => {
    tracks = saved;
    renderStore();
  });
  draw();
})();
