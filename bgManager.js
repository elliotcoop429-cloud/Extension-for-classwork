// bgManager.js — IndexedDB-backed custom image/video background manager for Home Screen

(function () {
  const DB_NAME = "CanvasHomeBgDB";
  const STORE_NAME = "settings";
  const BG_KEY = "customBackground";

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveBgRecord(record) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record, BG_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadBgRecord() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(BG_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearBgRecord() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(BG_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  let activeObjectUrl = null;

  function renderBackground(record) {
    const layer = document.getElementById("customBgLayer");
    const scrim = document.getElementById("bgScrim");
    if (!layer) return;

    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }

    layer.innerHTML = "";
    if (!record) {
      document.body.classList.remove("has-custom-bg");
      if (scrim) scrim.style.opacity = "0";
      return;
    }

    document.body.classList.add("has-custom-bg");
    const dim = typeof record.dim === "number" ? record.dim : 0.22;
    if (scrim) scrim.style.opacity = String(dim);

    let src = record.url || "";
    if (record.blob) {
      activeObjectUrl = URL.createObjectURL(record.blob);
      src = activeObjectUrl;
    }

    if (!src) return;

    if (record.kind === "video") {
      const video = document.createElement("video");
      video.src = src;
      video.autoplay = true;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.className = "bg-media";
      layer.appendChild(video);
    } else {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "Custom background";
      img.className = "bg-media";
      layer.appendChild(img);
    }
  }

  function inferKindFromUrl(url) {
    const clean = url.split("?")[0].toLowerCase();
    if (/\.(mp4|webm|mov|m4v|ogg)$/.test(clean)) return "video";
    return "image";
  }

  async function initBgManager() {
    const bgBtn = document.getElementById("bgBtn");
    const bgModal = document.getElementById("bgModal");
    const closeBgModal = document.getElementById("closeBgModal");
    const bgFileInput = document.getElementById("bgFileInput");
    const bgUrlInput = document.getElementById("bgUrlInput");
    const applyBgUrlBtn = document.getElementById("applyBgUrlBtn");
    const bgDimRange = document.getElementById("bgDimRange");
    const resetBgBtn = document.getElementById("resetBgBtn");

    let currentRecord = await loadBgRecord().catch(() => null);
    if (currentRecord) {
      renderBackground(currentRecord);
      if (bgDimRange && typeof currentRecord.dim === "number") {
        bgDimRange.value = String(Math.round(currentRecord.dim * 100));
      }
      if (bgUrlInput && currentRecord.url) {
        bgUrlInput.value = currentRecord.url;
      }
    }

    bgBtn?.addEventListener("click", () => {
      bgModal?.classList.toggle("hidden");
    });

    closeBgModal?.addEventListener("click", () => {
      bgModal?.classList.add("hidden");
    });

    bgModal?.addEventListener("click", (e) => {
      if (e.target === bgModal) bgModal.classList.add("hidden");
    });

    bgFileInput?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const kind = file.type.startsWith("video/") ? "video" : "image";
      const dim = bgDimRange ? Number(bgDimRange.value) / 100 : 0.22;
      currentRecord = { kind, blob: file, dim };
      await saveBgRecord(currentRecord);
      renderBackground(currentRecord);
      bgModal?.classList.add("hidden");
    });

    applyBgUrlBtn?.addEventListener("click", async () => {
      const url = bgUrlInput?.value.trim();
      if (!url) return;
      const kind = inferKindFromUrl(url);
      const dim = bgDimRange ? Number(bgDimRange.value) / 100 : 0.22;
      currentRecord = { kind, url, dim };
      await saveBgRecord(currentRecord);
      renderBackground(currentRecord);
      bgModal?.classList.add("hidden");
    });

    bgDimRange?.addEventListener("input", async () => {
      const dim = Number(bgDimRange.value) / 100;
      const scrim = document.getElementById("bgScrim");
      if (scrim && currentRecord) scrim.style.opacity = String(dim);
      if (currentRecord) {
        currentRecord.dim = dim;
        await saveBgRecord(currentRecord);
      }
    });

    resetBgBtn?.addEventListener("click", async () => {
      currentRecord = null;
      await clearBgRecord();
      if (bgFileInput) bgFileInput.value = "";
      if (bgUrlInput) bgUrlInput.value = "";
      renderBackground(null);
      bgModal?.classList.add("hidden");
    });
  }

  document.addEventListener("DOMContentLoaded", initBgManager);
})();
