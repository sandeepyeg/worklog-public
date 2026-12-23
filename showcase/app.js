// Worklog static showcase: theme toggle, browser-memory sample, screenshot lightbox.
// No network requests, storage, cookies or external libraries are used.
(() => {
  "use strict";

  // ---------- Theme (memory only) ----------
  const root = document.documentElement;
  const themeToggle = document.getElementById("theme-toggle");
  const prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  function applyTheme(theme) {
    root.dataset.theme = theme;
    if (themeToggle) {
      themeToggle.setAttribute(
        "aria-label",
        theme === "dark" ? "Switch to light color theme" : "Switch to dark color theme",
      );
    }
  }
  applyTheme(prefersDark ? "dark" : "light");
  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      applyTheme(root.dataset.theme === "dark" ? "light" : "dark");
    });
  }

  // ---------- Sample fixtures (fictional; memory only) ----------
  const BASE_NOTES = [
    {
      id: "fixture-1",
      day: "2026-12-23",
      kind: "Daily log",
      text: "Done — Reviewed the Beacon API release checklist: alerts, rollback notes, changelog.",
      meta: "15:05 · Draft",
      custom: false,
    },
    {
      id: "fixture-2",
      day: "2026-12-23",
      kind: "Note",
      text: "Refined Atlas Docs search result copy so source citations are easier to scan. #atlas-docs",
      meta: "13:15 · MCP · Office Codex",
      custom: false,
    },
    {
      id: "fixture-3",
      day: "2026-12-23",
      kind: "Note",
      text: "Started the Beacon API release checklist: verify alerts, confirm rollback steps, and update the changelog. #beacon-api",
      meta: "11:05 · Telegram",
      custom: false,
    },
    {
      id: "fixture-4",
      day: "2026-12-23",
      kind: "Meeting",
      text: "Cedar Portal standup: staging is green; next step is a short pilot recap and feedback triage. #cedar-portal",
      meta: "09:10 · Web",
      custom: false,
    },
  ];
  const BASE_FIXTURES = BASE_NOTES.map((note) => ({ ...note }));

  const state = {
    notes: BASE_FIXTURES.map((note) => ({ ...note })),
    nextId: 1,
  };

  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  const panels = {
    "tab-capture": document.getElementById("panel-capture"),
    "tab-day": document.getElementById("panel-day"),
    "tab-report": document.getElementById("panel-report"),
    "tab-ask": document.getElementById("panel-ask"),
  };
  const textarea = document.getElementById("sample-note");
  const count = document.getElementById("sample-note-count");
  const status = document.getElementById("sample-status");
  const previewEmpty = document.getElementById("sample-preview-empty");
  const previewCard = document.getElementById("sample-preview-card");
  const previewKind = document.getElementById("sample-preview-kind");
  const previewText = document.getElementById("sample-preview-text");
  const previewProject = document.getElementById("sample-preview-project");
  const dayList = document.getElementById("sample-day-list");
  const reportCustomNote = document.getElementById("sample-report-custom-note");
  const addButton = document.getElementById("sample-add");
  const resetButton = document.getElementById("sample-reset");

  function setStatus(message) {
    if (status) status.textContent = message;
  }

  function selectTab(tabId, focus = false) {
    tabs.forEach((tab) => {
      const selected = tab.id === tabId;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
      const panel = panels[tab.id];
      if (panel) panel.hidden = !selected;
      if (selected && focus) tab.focus();
    });
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => selectTab(tab.id));
    tab.addEventListener("keydown", (event) => {
      const current = tabs.indexOf(tab);
      let next = current;
      if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next].id, true);
    });
  });

  const KIND_PREFIX = [
    [/^(?:meeting|mtg)\s*:\s*/i, "Meeting"],
    [/^todo\s*:\s*/i, "To-do"],
    [/^win\s*:\s*/i, "Win"],
    [/^note\s*:\s*/i, "Note"],
    [/^mtg\s+/i, "Meeting"],
    [/^todo\s+/i, "To-do"],
  ];

  function parseSampleNote(raw) {
    let text = String(raw || "").trim();
    let kind = "Note";
    for (const [pattern, label] of KIND_PREFIX) {
      if (pattern.test(text)) {
        kind = label;
        text = text.replace(pattern, "").trim();
        break;
      }
    }
    if (!text) return null;
    const tags = [];
    const matches = text.matchAll(/(?<![\p{L}\p{N}_&#/])#(\p{L}[\p{L}\p{N}_-]{0,49})/gu);
    for (const match of matches) {
      const tag = match[1].replace(/[-_]+$/, "").toLowerCase();
      if (tag && !tags.includes(tag)) tags.push(tag);
    }
    return { kind, text, tags };
  }

  function updatePreview() {
    if (!textarea) return;
    const value = textarea.value;
    if (count) count.textContent = `${value.length} / 280`;
    const parsed = parseSampleNote(value);
    if (!parsed) {
      if (previewCard) previewCard.hidden = true;
      if (previewEmpty) previewEmpty.hidden = false;
      return;
    }
    if (previewEmpty) previewEmpty.hidden = true;
    if (previewCard) previewCard.hidden = false;
    if (previewKind) previewKind.textContent = parsed.kind;
    if (previewText) previewText.textContent = parsed.text;
    if (previewProject) {
      previewProject.textContent =
        parsed.tags.length > 0 ? parsed.tags.map((tag) => `#${tag}`).join(" ") : "No project";
    }
  }

  function renderDay() {
    if (!dayList) return;
    dayList.replaceChildren();
    for (const note of state.notes) {
      const li = document.createElement("li");
      const meta = document.createElement("div");
      meta.className = "sample-entry-meta";
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = note.kind;
      const time = document.createElement("span");
      time.textContent = note.meta;
      meta.append(chip, time);
      if (note.custom) {
        const custom = document.createElement("span");
        custom.className = "custom-badge";
        custom.textContent = "Your sample";
        meta.append(custom);
      }
      const body = document.createElement("p");
      body.textContent = note.text;
      li.append(meta, body);
      dayList.append(li);
    }
    if (reportCustomNote) {
      reportCustomNote.hidden = !state.notes.some((note) => note.custom);
    }
    if (resetButton) {
      resetButton.disabled = false;
    }
  }

  if (textarea) textarea.addEventListener("input", updatePreview);

  if (addButton) {
    addButton.addEventListener("click", () => {
      const raw = textarea ? textarea.value : "";
      if (raw.length > 280) {
        setStatus("Keep the sample note to 280 characters or fewer.");
        return;
      }
      const parsed = parseSampleNote(raw);
      if (!parsed) {
        setStatus("Type a short sample note first.");
        textarea?.focus();
        return;
      }
      state.notes.push({
        id: `custom-${state.nextId++}`,
        day: "2026-12-23",
        kind: parsed.kind,
        text: parsed.text,
        meta: "Just now · Your sample",
        custom: true,
      });
      if (textarea) textarea.value = "";
      updatePreview();
      setStatus(
        `Added to the sample day as ${parsed.kind}${parsed.tags.length ? ` · #${parsed.tags[0]}` : ""}. Nothing was sent anywhere.`,
      );
      renderDay();
      textarea?.focus();
    });
  }

  if (resetButton) {
    resetButton.addEventListener("click", () => {
      state.notes = BASE_FIXTURES.map((note) => ({ ...note }));
      state.nextId = 1;
      if (textarea) textarea.value = "";
      updatePreview();
      renderDay();
      selectTab("tab-capture");
      setStatus("Sample reset to the fictional fixtures.");
    });
  }

  document.querySelectorAll("[data-sample-day]").forEach((button) => {
    button.addEventListener("click", () => {
      selectTab("tab-day");
      setStatus(`Showing the sample day view for ${button.dataset.sampleDay}.`);
      const heading = document.querySelector(".sample-day-date");
      if (heading) heading.focus?.();
    });
  });

  // ---------- Screenshot lightbox ----------
  const triggers = Array.from(document.querySelectorAll("[data-lightbox]"));
  const lightbox = document.getElementById("lightbox");
  const lightboxImage = document.getElementById("lightbox-image");
  const lightboxTitle = document.getElementById("lightbox-title");
  const lightboxCaption = document.getElementById("lightbox-caption");
  const lightboxPosition = document.getElementById("lightbox-position");
  const lightboxClose = document.getElementById("lightbox-close");
  const lightboxPrev = document.getElementById("lightbox-prev");
  const lightboxNext = document.getElementById("lightbox-next");
  let activeIndex = -1;
  let opener = null;

  function renderLightbox(index) {
    if (!triggers.length || !lightboxImage) return;
    activeIndex = (index + triggers.length) % triggers.length;
    const trigger = triggers[activeIndex];
    lightboxImage.src = trigger.dataset.src || "";
    lightboxImage.alt = trigger.querySelector("img")?.alt || trigger.dataset.title || "";
    lightboxImage.width = Number(trigger.querySelector("img")?.getAttribute("width") || 1440);
    lightboxImage.height = Number(trigger.querySelector("img")?.getAttribute("height") || 1120);
    if (lightboxTitle) lightboxTitle.textContent = trigger.dataset.title || "Screenshot";
    if (lightboxCaption) lightboxCaption.textContent = trigger.dataset.caption || "";
    if (lightboxPosition) {
      lightboxPosition.textContent = `${activeIndex + 1} of ${triggers.length}`;
    }
  }

  function openLightbox(trigger) {
    if (!lightbox || typeof lightbox.showModal !== "function") return;
    opener = trigger;
    renderLightbox(triggers.indexOf(trigger));
    lightbox.showModal();
    lightboxClose?.focus();
  }

  triggers.forEach((trigger) => {
    trigger.addEventListener("click", () => openLightbox(trigger));
  });

  lightboxClose?.addEventListener("click", () => lightbox?.close());
  lightboxPrev?.addEventListener("click", () => renderLightbox(activeIndex - 1));
  lightboxNext?.addEventListener("click", () => renderLightbox(activeIndex + 1));

  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.close();
  });

  lightbox?.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      renderLightbox(activeIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      renderLightbox(activeIndex + 1);
    }
  });

  lightbox?.addEventListener("close", () => {
    activeIndex = -1;
    if (opener && typeof opener.focus === "function") opener.focus();
    opener = null;
  });

  renderDay();
  updatePreview();
})();
