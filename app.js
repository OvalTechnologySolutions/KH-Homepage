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
  let isPlayerPlaying = false;

  // Shared catalog, loaded from the server on each visit.
  let tracks = [];
  let currentTrackIndex = -1;
  let isSeeking = false;
  let pendingCover = null; // { blob, type, name }
  let coverTargetIndex = -1;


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

  async function catalog(body) {
    const response = await fetch("/api/beats", body ? {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + ticket },
      body: JSON.stringify(body)
    } : { cache: "no-store" });
    if (response.status === 401) remember("");
    if (!body) {
      const local = response.headers.get("X-KH-Storage") === "local";
      document.getElementById("storageNotice").hidden = !local;
      if (!local) offerMigration().catch(() => {});
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not update the catalog.");
    return data;
  }

  async function uploadMedia(file, name = file.name || "") {
    const ext = name.split(".").pop().toLowerCase();
    const type = file.type || ({
      mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg",
      flac: "audio/flac", aac: "audio/aac", png: "image/png", gif: "image/gif",
      jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mp4: "video/mp4",
      mov: "video/quicktime", webm: "video/webm", m4v: "video/x-m4v"
    })[ext];
    const { path, url } = await catalog({ action: "prepare", type, size: file.size });
    const response = await fetch(url, { method: "PUT", headers: { "Content-Type": type }, body: file });
    if (!response.ok) throw new Error("Upload failed for " + name);
    return path;
  }

  // A visit spans navigation and reloads in this tab. Never store the password.
  const dialog = document.getElementById("uploadDialog");
  const form = document.getElementById("uploadForm");
  const password = document.getElementById("uploadPassword");
  const error = document.getElementById("uploadError");
  const status = document.getElementById("uploadStatus");
  const sessionKey = "kh-upload-session";
  let ticket = "";
  // A new navigation can inherit sessionStorage from a previous visit or opener.
  if (performance.getEntriesByType("navigation")[0]?.type === "reload") {
    try { ticket = sessionStorage.getItem(sessionKey) || ""; } catch {}
  } else {
    remember("");
  }
  window.addEventListener("pageshow", event => {
    if (event.persisted) {
      remember("");
      cancelUpload();
      status.textContent = "";
    }
  });
  let pendingAction = null;

  function remember(value) {
    ticket = value;
    try {
      if (ticket) sessionStorage.setItem(sessionKey, ticket);
      else sessionStorage.removeItem(sessionKey);
    } catch {} // Private browsing may allow only in-memory access.
  }

  async function authorize(credentials) {
    const response = await fetch("/api/upload-session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials)
    });
    if (response.status === 401) return "";
    if (!response.ok) throw new Error("Uploads unavailable");
    const data = await response.json();
    if (!data.token) throw new Error("Missing session");
    return data.token;
  }

  function askPassword(action) {
    if (dialog.open) return;
    pendingAction = action;
    error.textContent = "";
    form.reset();
    dialog.showModal();
  }

  function cancelUpload() {
    pendingAction = null;
    form.reset();
    dialog.close();
  }
  document.getElementById("cancelUpload").addEventListener("click", cancelUpload);
  dialog.addEventListener("cancel", cancelUpload);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const action = pendingAction;
    const submit = form.querySelector("[type=submit]");
    if (!action || submit.disabled) return;
    submit.disabled = true;
    error.textContent = "";
    let token;
    try {
      token = await authorize({ password: password.value });
    } catch {
      if (action === pendingAction) error.textContent = "Upload service unavailable. Try again later.";
      return;
    } finally {
      submit.disabled = false;
    }
    if (action !== pendingAction) return;
    if (!token) {
      error.textContent = "Incorrect password. Try again.";
      password.select();
      return;
    }
    remember(token);
    cancelUpload();
    status.textContent = "Uploads unlocked for this visit.";
    action();
  });

  function chooseFile(input) {
    if (ticket) input.click();
    else askPassword(() => input.click());
  }

  // Validate each batch, including drops and changes to existing covers.
  async function importWithAccess(action) {
    status.textContent = "";
    const save = async () => {
      try {
        await action();
      } catch (err) {
        status.textContent = err.message || "Could not save changes. Try again.";
      }
    };
    try {
      if (ticket && await authorize({ token: ticket })) return save();
      remember("");
      askPassword(save);
    } catch {
      status.textContent = "Upload service unavailable. Try again later.";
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

  function updatePendingCoverUI() {
    if (pendingCover) {
      pendingCoverBar.hidden = false;
      pendingCoverName.textContent = `Queued cover: ${pendingCover.name}`;
    } else {
      pendingCoverBar.hidden = true;
      pendingCoverName.textContent = "Cover queued: none";
    }
  }

  coverUploadBtn.addEventListener("click", () => chooseFile(coverInput));
  coverInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (isCoverFile(file)) {
      importWithAccess(() => addFiles([file]));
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
      importWithAccess(async () => {
        status.textContent = "Uploading cover…";
        const cover = await uploadMedia(file);
        const updated = await catalog({ action: "cover", id: track.id, cover });
        track.cover = updated.cover;
        status.textContent = "Cover updated.";
        renderStore();
      });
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
        "No beats uploaded yet. Set a price, optionally attach a PNG/GIF/video cover, and select one or more beats or drop audio files here.";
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

      const coverUrl = track.cover?.url;
      if (coverUrl) {
        const isVideo = track.cover.type.startsWith("video/");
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
        priceInput.value = String(track.price);
        importWithAccess(async () => {
          const updated = await catalog({ action: "price", id: track.id, price: parsed });
          track.price = updated.price;
          renderStore();
          status.textContent = "Price updated.";
        });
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
        chooseFile(cardCoverInput);
      });

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "beat-btn";
      removeBtn.textContent = "×";
      removeBtn.title = `Remove ${track.name}`;
      removeBtn.addEventListener("click", async () => {
        importWithAccess(async () => {
          if (!confirm("Remove " + track.name + " from the shared store for everyone?")) return;
          await catalog({ action: "remove", id: track.id });
          removeTrack(tracks.indexOf(track));
          status.textContent = "Beat removed.";
        });
      });

      actions.append(cardPlayBtn, coverBtn, removeBtn);
      controlsRow.append(priceWrap, actions);
      info.append(titleRow, controlsRow);
      card.append(cover, info);
      storeGrid.appendChild(card);
    });
  }

  // Read the old browser library only on the original origin. Never auto-publish.
  async function offerMigration() {
    if (!window.indexedDB) return;
    const saved = await new Promise((resolve, reject) => {
      const open = indexedDB.open("kobehouse_beats_db");
      open.onupgradeneeded = () => open.transaction.abort();
      open.onerror = reject;
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains("tracks")) {
          db.close();
          return resolve([]);
        }
        const request = db.transaction("tracks").objectStore("tracks").getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = reject;
        db.close();
      };
    });
    const button = document.getElementById("publishLocal");
    const remaining = () => saved.filter(old => !tracks.some(track => track.name === old.name));
    button.hidden = !remaining().length;
    button.onclick = () => importWithAccess(async () => {
      const batch = remaining().slice(0, 100);
      if (!batch.length || !confirm("Publish these beats and their covers for anyone to stream or download?\n\n" +
          batch.map(item => item.name).join("\n"))) return;
      button.disabled = true;
      try {
        await publish(batch.map(item => ({
          name: item.name, file: item.blob, image: item.coverBlob, price: item.price ?? 25
        })));
        button.hidden = !remaining().length;
      } finally {
        button.disabled = false;
      }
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
    if (audioFiles.length > 100) throw new Error("Select up to 100 beats per batch.");
    await publish(audioFiles.map((file, i) => ({
      file, name: file.name, price: priceVal, image: coverFiles[i] || pendingCover?.blob
    })));
    pendingCover = null;
    updatePendingCoverUI();
  }

  async function publish(batch) {
    const drafts = [];
    const covers = new Map();
    for (const [i, { file, name, price, image }] of batch.entries()) {
      status.textContent = "Uploading " + (i + 1) + " of " + batch.length + " — " + name;
      if (image && !covers.has(image)) covers.set(image, await uploadMedia(image));
      drafts.push({ name, price, audio: await uploadMedia(file, name), cover: covers.get(image) });
    }
    const records = await catalog({ action: "publish", records: drafts });
    const firstNewIndex = tracks.length;
    tracks.push(...records);
    status.textContent = records.length === 1 ? "1 beat added." : records.length + " beats added.";

    renderStore();
    if (currentTrackIndex === -1) {
      playTrack(firstNewIndex);
    }
  }

  function removeTrack(idx) {
    const removed = tracks[idx];
    if (!removed) return;
    tracks.splice(idx, 1);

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

    currentTrackIndex = idx;
    playerAudio.src = track.audio.url;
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
      chooseFile(beatInput);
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

  uploadBtn.addEventListener("click", () => chooseFile(beatInput));
  beatInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files.length) {
      const files = Array.from(e.target.files);
      importWithAccess(() => addFiles(files));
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
      const files = Array.from(e.dataTransfer.files);
      importWithAccess(() => addFiles(files));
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
  catalog().then((saved) => {
    tracks = saved;
    renderStore();
  }).catch(() => {
    storeCount.textContent = "Unavailable";
    storeGrid.textContent = "The shared catalog could not load. Refresh to retry.";
  });
  draw();
})();
