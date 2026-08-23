/**
 * app.js
 * -----------------------------------------------------------------------
 * UI controller. Wires the gate (setup/unlock), theming, navigation, and
 * the five views (Today, Insights, History, Nutrition, Settings) to the
 * DB / Figo / Gestation modules. No network calls anywhere in this file.
 * -----------------------------------------------------------------------
 */

(function () {
  "use strict";

  // Bump this string whenever you want an easy way to visually confirm an
  // update has actually reached an installed device (shown in Settings).
  const APP_BUILD = "2026-08-23.1";

  // ---------------------------------------------------------------------
  // Small utilities
  // ---------------------------------------------------------------------

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  function escapeHtml(str) {
    if (str == null) return "";
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  }

  function formatDateLong(dateStr) {
    const d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  }

  function formatDateShort(dateStr) {
    const d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function downloadTextFile(filename, text) {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------------
  // Theme
  // ---------------------------------------------------------------------

  const Theme = {
    apply(choice) {
      if (choice === "light" || choice === "dark") {
        document.documentElement.setAttribute("data-theme", choice);
      } else {
        document.documentElement.removeAttribute("data-theme");
      }
      try { localStorage.setItem("justdot-theme", choice); } catch (e) {}
    },
    current() {
      try { return localStorage.getItem("justdot-theme") || "system"; } catch (e) { return "system"; }
    },
  };

  // ---------------------------------------------------------------------
  // Application state
  // ---------------------------------------------------------------------

  const State = {
    mode: "menstrual",
    lmpDate: null,
    view: "today",
  };

  // ---------------------------------------------------------------------
  // Gate: setup / unlock
  // ---------------------------------------------------------------------

  async function initGate() {
    const initialized = await DB.isInitialized();
    const formSetup = $("#form-setup");
    const formUnlock = $("#form-unlock");
    const switchText = $("#gate-switch-text");

    if (initialized) {
      formSetup.classList.add("hidden");
      formUnlock.classList.remove("hidden");
      $("#gate-title").textContent = "Welcome back";
      $("#gate-sub").textContent = "Enter your passphrase to unlock your vault.";
      switchText.textContent = "";
    } else {
      formSetup.classList.remove("hidden");
      formUnlock.classList.add("hidden");
    }

    formSetup.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = $("#setup-password").value;
      const pw2 = $("#setup-password-confirm").value;
      if (pw !== pw2) return showGateError("Those passphrases don't match.");
      if (pw.length < 8) return showGateError("Use at least 8 characters.");
      hideGateError();
      await DB.setupVault(pw);
      await bootAuthenticatedApp();
    });

    formUnlock.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = $("#unlock-password").value;
      const ok = await DB.unlockVault(pw);
      if (!ok) return showGateError("That passphrase doesn't match this vault.");
      hideGateError();
      await bootAuthenticatedApp();
    });
  }

  function showGateError(msg) {
    const el = $("#gate-error");
    el.textContent = msg;
    el.classList.remove("hidden");
  }
  function hideGateError() {
    $("#gate-error").classList.add("hidden");
  }

  function lockVault() {
    DB.clearActiveKey();
    $("#screen-app").classList.add("hidden");
    $("#screen-gate").classList.remove("hidden");
    $("#unlock-password").value = "";
    initGate();
  }

  // ---------------------------------------------------------------------
  // Boot after unlock
  // ---------------------------------------------------------------------

  async function bootAuthenticatedApp() {
    $("#screen-gate").classList.add("hidden");
    $("#screen-app").classList.remove("hidden");

    State.mode = await DB.getMode();
    State.lmpDate = await DB.getLMP();
    document.documentElement.setAttribute("data-mode", State.mode);
    $("#mode-pill").textContent = State.mode === "gestational" ? "Gestational engine" : "Menstrual engine";
    $("#nav-nutrition").classList.toggle("hidden", State.mode !== "gestational");

    wireNav();
    await switchView("today");
    updateStorageMeter();
    maybeShowInstallBanner();
  }

  function wireNav() {
    $all("#main-nav button").forEach((btn) => {
      btn.onclick = () => switchView(btn.dataset.view);
    });
  }

  async function switchView(view) {
    State.view = view;
    $all("#main-nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    ["today", "insights", "history", "nutrition", "settings"].forEach((v) => {
      $(`#view-${v}`).classList.toggle("hidden", v !== view);
    });
    if (view === "today") await renderToday();
    if (view === "insights") await renderInsights();
    if (view === "history") await renderHistory();
    if (view === "nutrition") await renderNutrition();
    if (view === "settings") await renderSettings();
  }

  // ---------------------------------------------------------------------
  // Signature dial (SVG ring)
  // ---------------------------------------------------------------------

  function buildDialSvg({ segments, trackColor, markerFraction, markerColor }) {
    const size = 176, cx = 88, cy = 88, r = 74, sw = 14;
    const circumference = 2 * Math.PI * r;
    let svg = `<svg viewBox="0 0 ${size} ${size}">`;
    svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${trackColor}" stroke-width="${sw}"/>`;
    let offset = 0;
    for (const seg of segments) {
      const dash = Math.max(0, seg.fraction * circumference - 1.2); // small gap between segments
      const gap = circumference - dash;
      const rotateDeg = -90 + offset * 360;
      svg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="${sw}" stroke-dasharray="${dash} ${gap}" stroke-linecap="round" transform="rotate(${rotateDeg} ${cx} ${cy})"/>`;
      offset += seg.fraction;
    }
    if (markerFraction != null) {
      const angle = (-90 + markerFraction * 360) * (Math.PI / 180);
      const mx = cx + r * Math.cos(angle);
      const my = cy + r * Math.sin(angle);
      svg += `<circle cx="${mx}" cy="${my}" r="7" fill="${markerColor}" stroke="${cssVar("--paper-raised") || "#fff"}" stroke-width="2.5"/>`;
    }
    svg += `</svg>`;
    return svg;
  }

  const MENSTRUAL_PHASE_COLORS = {
    menstrual: "#b5654a",
    follicular: "#8fae7f",
    ovulatory: "#c9a227",
    earlyLuteal: "#6f8f9c",
    lateLuteal: "#5b7553",
  };

  function menstrualDial(cycleDay, cycleLength) {
    const segments = Content.PHASES.map((p) => ({
      fraction: (p.dayEnd - p.dayStart + 1) / 28,
      color: MENSTRUAL_PHASE_COLORS[p.key],
    }));
    const markerFraction = cycleDay != null ? Math.min(0.999, ((cycleDay - 1) / cycleLength)) : null;
    return buildDialSvg({
      segments,
      trackColor: cssVar("--line") || "#e3dbcd",
      markerFraction,
      markerColor: cssVar("--ink") || "#14181c",
    });
  }

  function gestationalDial(week) {
    const fraction = week / 40;
    return buildDialSvg({
      segments: [{ fraction, color: cssVar("--plum-500") || "#6b5372" }],
      trackColor: cssVar("--line") || "#e3dbcd",
      markerFraction: null,
    });
  }

  // ---------------------------------------------------------------------
  // TODAY view
  // ---------------------------------------------------------------------

  async function renderToday(selectedDate) {
    const el = $("#view-today");
    const today = todayStr();
    const logDate = selectedDate || today;

    if (State.mode === "menstrual") {
      const allLogs = await DB.getAllMenstrualLogs();
      const ctx = Figo.currentCycleContext(allLogs, today);
      const phase = ctx.cycleDay ? Content.getPhase(ctx.cycleDay, ctx.cycleLength) : Content.PHASES[0];
      const selectedLog = await DB.getMenstrualLog(logDate);
      const todayLog = logDate === today ? selectedLog : await DB.getMenstrualLog(today);

      const dial = menstrualDial(ctx.cycleDay, ctx.cycleLength);
      const cycleDayLabel = ctx.cycleDay ? `Day ${ctx.cycleDay}` : "—";

      let moodInsight;
      if (todayLog && todayLog.moodId) {
        const aligned = phase.moods.includes(todayLog.moodId);
        moodInsight = `<strong>${aligned ? "That tracks. " : "Noted. "}</strong>${phase.note}`;
      } else {
        moodInsight = `Log today's mood below to see how it maps onto today's expected hormonal backdrop. Right now: <strong>${phase.hormones}</strong>.`;
      }

      let fertilityCard;
      if (ctx.cycleDay) {
        const fertility = Content.getFertility(ctx.cycleDay, ctx.cycleLength);
        const ovulationDateStr = Gestation.addDays(today, fertility.daysToOvulation);
        const fertileStartStr = Gestation.addDays(ovulationDateStr, -5);
        fertilityCard = `
        <div class="card" style="margin-bottom:20px;">
          <h3><span class="dot"></span>Conception possibility</h3>
          <span class="flag ${fertilityFlagClass(fertility.level)}">${fertility.label}</span>
          <p style="margin-top:10px;font-size:13.5px;">${fertility.detail}</p>
          <div class="stat-row"><span class="stat-label">Estimated fertile window</span><span class="stat-value">${formatDateShort(fertileStartStr)} \u2013 ${formatDateShort(ovulationDateStr)}</span></div>
          <div class="stat-row"><span class="stat-label">Estimated ovulation</span><span class="stat-value">${formatDateShort(ovulationDateStr)}</span></div>
          <p style="font-size:12px;color:var(--text-faint);margin-top:10px;">Calendar-based estimate only — not a measurement of ovulation. Actual timing shifts from cycle to cycle, even when cycles are regular, so this shouldn't be relied on alone for contraception or for timing conception.</p>
        </div>`;
      } else {
        fertilityCard = `
        <div class="card" style="margin-bottom:20px;">
          <h3><span class="dot"></span>Conception possibility</h3>
          <p class="card-sub">Log your first period below to see an estimate for today.</p>
        </div>`;
      }

      el.innerHTML = `
        <div class="main-header">
          <div>
            <div class="eyebrow">Today</div>
            <h1>${formatDateLong(today)}</h1>
          </div>
          <div class="date-today">${cssVar("--accent-strong") ? "" : ""}</div>
        </div>

        <div class="dial-card">
          <div class="dial-wrap">${dial}<div class="dial-center"><div class="num">${cycleDayLabel}</div><div class="lbl">CYCLE DAY</div></div></div>
          <div class="dial-info">
            <div class="phase-tag">${phase.label} phase</div>
            <h2>${ctx.cycleDay ? `You're on day ${ctx.cycleDay} of an estimated ${ctx.cycleLength}-day cycle.` : "Log your first period to start tracking."}</h2>
            <p>${phase.hormones}.</p>
          </div>
        </div>

        <div class="insight-banner"><span>🧭</span><span>${moodInsight}</span></div>

        ${fertilityCard}

        <div class="form-section">
          <h3>Log a day</h3>
          <div class="field" style="max-width:220px;">
            <label for="log-date">Date</label>
            <input type="date" id="log-date" value="${logDate}" max="${today}" />
            <div class="field-hint">Defaults to today — pick any earlier date to add or edit that day's log.</div>
          </div>

          <div class="toggle-row">
            <div><strong>Bleeding${logDate === today ? " today" : " on this day"}</strong><div class="card-sub" style="margin:2px 0 0">Toggle on for any day with menstrual bleeding.</div></div>
            <label class="switch"><input type="checkbox" id="log-bleeding" ${selectedLog && selectedLog.isBleeding ? "checked" : ""}/><span class="track"><span class="thumb"></span></span></label>
          </div>

          <div id="volume-row" class="toggle-row" style="display:${selectedLog && selectedLog.isBleeding ? "flex" : "none"}; flex-direction:column; align-items:flex-start; gap:10px;">
            <strong>Flow volume</strong>
            <div class="chip-group" id="volume-chips">
              ${[[1, "Light"], [2, "Normal"], [3, "Heavy"]].map(([v, l]) =>
                `<button type="button" class="chip ${selectedLog && selectedLog.volume === v ? "selected" : ""}" data-volume="${v}">${l}</button>`
              ).join("")}
            </div>
          </div>

          <div style="margin-top:16px;">
            <strong>Mood</strong>
            <div class="mood-grid" id="mood-grid" style="margin-top:8px;">
              ${Content.MOOD_OPTIONS.map((m) =>
                `<button type="button" class="mood-btn ${selectedLog && selectedLog.moodId === m ? "selected" : ""}" data-mood="${escapeHtml(m)}">${escapeHtml(m)}</button>`
              ).join("")}
            </div>
          </div>

          <div style="margin-top:16px;">
            <strong>Symptoms</strong>
            <div class="chip-group" id="symptom-chips" style="margin-top:8px;">
              ${Content.SYMPTOM_OPTIONS.map((s) =>
                `<button type="button" class="chip ${selectedLog && (selectedLog.symptoms || []).includes(s) ? "selected" : ""}" data-symptom="${escapeHtml(s)}">${escapeHtml(s)}</button>`
              ).join("")}
            </div>
          </div>

          <div class="field" style="margin-top:16px;">
            <label for="log-notes">Notes</label>
            <textarea id="log-notes" placeholder="Anything you want to remember about this day">${escapeHtml(selectedLog ? selectedLog.notes : "")}</textarea>
          </div>

          <button class="btn btn-primary" id="save-menstrual-log" style="margin-top:6px;">Save this day's log</button>
        </div>

        <div class="form-section" id="pregnancy-cta">
          <h3>Tracking a pregnancy?</h3>
          <p class="card-sub">Switching modes suspends cycle-abnormality checks (amenorrhea is expected) and turns on week-by-week fetal development and nutrition guidance.</p>
          <div class="field-row" style="align-items:end;">
            <div class="field" style="margin-bottom:0;">
              <label for="lmp-input">First day of your last period</label>
              <input type="date" id="lmp-input" max="${today}" />
            </div>
            <button class="btn btn-ghost" id="start-pregnancy-btn">Start gestational tracking</button>
          </div>
        </div>
      `;

      wireTodayMenstrualForm(selectedLog, logDate);
    } else {
      // gestational
      const week = Gestation.computeWeek(State.lmpDate, today);
      const dayOfWeek = Gestation.computeDayOfWeek(State.lmpDate, today);
      const trimester = Gestation.computeTrimester(week);
      const milestone = Gestation.getMilestone(week);
      const edd = Gestation.computeEDD(State.lmpDate);
      const todayLog = await DB.getPregnancyLog(today);
      const dial = gestationalDial(week);

      const measureLabel = milestone.measure === "CRL" ? "crown-to-rump" : milestone.measure === "HTH" ? "head-to-heel" : "";

      el.innerHTML = `
        <div class="main-header">
          <div>
            <div class="eyebrow">Today</div>
            <h1>${formatDateLong(today)}</h1>
          </div>
        </div>

        <div class="dial-card">
          <div class="dial-wrap">${dial}<div class="dial-center"><div class="num">${week}</div><div class="lbl">OF 40 WEEKS</div></div></div>
          <div class="dial-info">
            <div class="phase-tag">Trimester ${trimester}</div>
            <h2>Week ${week}, day ${dayOfWeek} · ${milestone.label}</h2>
            <p>Estimated due date: <strong>${formatDateShort(edd)}</strong></p>
          </div>
        </div>

        <div class="card" style="margin-bottom:20px;">
          <h3><span class="dot"></span>This week</h3>
          <div class="milestone-meta">
            ${milestone.lengthCm != null ? `<div><div class="m-num">${milestone.lengthCm} cm</div><div class="m-lbl">${measureLabel || "length"}</div></div>` : ""}
            ${milestone.weightG != null ? `<div><div class="m-num">${milestone.weightG} g</div><div class="m-lbl">weight</div></div>` : ""}
          </div>
          <p>${milestone.note}</p>
        </div>

        <div class="form-section">
          <h3>Log today</h3>
          <div class="field-row">
            <div class="field">
              <label for="log-weight">Weight (kg)</label>
              <input type="number" step="0.1" id="log-weight" value="${todayLog && todayLog.maternalWeight != null ? todayLog.maternalWeight : ""}" />
            </div>
            <div class="field">
              <label style="display:flex;align-items:center;gap:8px;margin-top:22px;">
                <input type="checkbox" id="log-nutrition-met" ${todayLog && todayLog.nutritionMet ? "checked" : ""} style="width:16px;height:16px;" />
                Met today's nutrition targets
              </label>
            </div>
          </div>

          <div style="margin-top:8px;">
            <strong>Symptoms</strong>
            <div class="chip-group" id="pregnancy-symptom-chips" style="margin-top:8px;">
              ${Content.PREGNANCY_SYMPTOM_OPTIONS.map((s) =>
                `<button type="button" class="chip ${todayLog && (todayLog.symptoms || []).includes(s) ? "selected" : ""}" data-symptom="${escapeHtml(s)}">${escapeHtml(s)}</button>`
              ).join("")}
            </div>
          </div>

          <div class="field" style="margin-top:16px;">
            <label for="log-notes">Notes</label>
            <textarea id="log-notes" placeholder="Anything you want to remember about today">${escapeHtml(todayLog ? todayLog.notes : "")}</textarea>
          </div>

          <button class="btn btn-primary" id="save-pregnancy-log" style="margin-top:6px;">Save today's log</button>
        </div>
      `;

      wireTodayPregnancyForm(todayLog, week);
    }
  }

  function wireTodayMenstrualForm(selectedLog, logDate) {
    let selectedVolume = selectedLog ? selectedLog.volume : null;
    let selectedMood = selectedLog ? selectedLog.moodId : null;
    let selectedSymptoms = new Set(selectedLog ? (selectedLog.symptoms || []) : []);

    const bleedingToggle = $("#log-bleeding");
    const volumeRow = $("#volume-row");
    bleedingToggle.addEventListener("change", () => {
      volumeRow.style.display = bleedingToggle.checked ? "flex" : "none";
    });

    $all("#volume-chips .chip").forEach((chip) => {
      chip.onclick = () => {
        selectedVolume = Number(chip.dataset.volume);
        $all("#volume-chips .chip").forEach((c) => c.classList.toggle("selected", c === chip));
      };
    });

    $all("#mood-grid .mood-btn").forEach((btn) => {
      btn.onclick = () => {
        selectedMood = btn.dataset.mood;
        $all("#mood-grid .mood-btn").forEach((b) => b.classList.toggle("selected", b === btn));
      };
    });

    $all("#symptom-chips .chip").forEach((chip) => {
      chip.onclick = () => {
        const s = chip.dataset.symptom;
        if (selectedSymptoms.has(s)) { selectedSymptoms.delete(s); chip.classList.remove("selected"); }
        else { selectedSymptoms.add(s); chip.classList.add("selected"); }
      };
    });

    // Switching the date re-renders the whole Today view against the newly
    // selected day (the dial/insight banner stay pinned to the real today —
    // only the log form below follows the picked date).
    $("#log-date").onchange = (e) => {
      renderToday(e.target.value || todayStr());
    };

    $("#save-menstrual-log").onclick = async () => {
      await DB.saveMenstrualLog(logDate, {
        isBleeding: bleedingToggle.checked,
        volume: bleedingToggle.checked ? selectedVolume : null,
        moodId: selectedMood,
        notes: $("#log-notes").value,
        symptoms: Array.from(selectedSymptoms),
      });
      await renderToday(logDate);
      flashSaved("#save-menstrual-log");
    };

    $("#start-pregnancy-btn").onclick = async () => {
      const lmp = $("#lmp-input").value;
      if (!lmp) return;
      await DB.setLMP(lmp);
      await bootAuthenticatedApp();
    };
  }

  function wireTodayPregnancyForm(todayLog, week) {
    let selectedSymptoms = new Set(todayLog ? (todayLog.symptoms || []) : []);

    $all("#pregnancy-symptom-chips .chip").forEach((chip) => {
      chip.onclick = () => {
        const s = chip.dataset.symptom;
        if (selectedSymptoms.has(s)) { selectedSymptoms.delete(s); chip.classList.remove("selected"); }
        else { selectedSymptoms.add(s); chip.classList.add("selected"); }
      };
    });

    $("#save-pregnancy-log").onclick = async () => {
      const weightVal = $("#log-weight").value;
      await DB.savePregnancyLog(todayStr(), week, {
        maternalWeight: weightVal ? Number(weightVal) : null,
        nutritionMet: $("#log-nutrition-met").checked,
        notes: $("#log-notes").value,
        symptoms: Array.from(selectedSymptoms),
      });
      await renderToday();
      flashSaved("#save-pregnancy-log");
    };
  }

  function flashSaved(selector) {
    const btn = $(selector);
    if (!btn) return;
    const original = btn.textContent;
    btn.textContent = "Saved ✓";
    setTimeout(() => { if ($(selector)) $(selector).textContent = original; }, 1400);
  }

  // ---------------------------------------------------------------------
  // INSIGHTS view
  // ---------------------------------------------------------------------

  function flagClass(flag) {
    if (["Irregular", "Frequent", "Infrequent", "Prolonged", "Shortened", "Heavy Menstrual Bleeding", "Secondary amenorrhea alert", "Possible intermenstrual bleeding"].includes(flag)) return "flag-alert";
    if (flag === "Insufficient data" || flag === "Not applicable") return "flag-watch";
    return "flag-normal";
  }

  function fertilityFlagClass(level) {
    if (level === "peak") return "flag-alert";
    if (level === "elevated") return "flag-watch";
    return "flag-normal";
  }

  async function renderInsights() {
    const el = $("#view-insights");
    const today = todayStr();

    if (State.mode === "menstrual") {
      const logs = await DB.getAllMenstrualLogs();
      const profile = Figo.buildProfile(logs, today);
      const ctx = Figo.currentCycleContext(logs, today);
      const phase = ctx.cycleDay ? Content.getPhase(ctx.cycleDay, ctx.cycleLength) : null;

      const cards = [
        ["Regularity", profile.regularity],
        ["Frequency", profile.frequency],
        ["Duration", profile.duration],
        ["Volume", profile.volume],
        ["Intermenstrual bleeding", profile.intermenstrual],
        ["Amenorrhea check", profile.amenorrhea],
      ];

      el.innerHTML = `
        <div class="main-header">
          <div><div class="eyebrow">Insights</div><h1>Six-month cycle profile</h1></div>
        </div>
        <p class="card-sub" style="margin-bottom:18px;max-width:60ch;">Based on the FIGO 2011/2018 classification of normal and abnormal uterine bleeding. This is a non-diagnostic, exportable summary — not a substitute for clinical evaluation.</p>

        <div class="grid-2" style="margin-bottom:20px;">
          ${cards.map(([title, data]) => `
            <div class="card">
              <h3><span class="dot"></span>${title}</h3>
              <span class="flag ${flagClass(data.flag)}">${escapeHtml(data.flag)}</span>
              <p style="margin-top:10px;font-size:13px;color:var(--text-muted);">${escapeHtml(data.detail)}</p>
            </div>
          `).join("")}
        </div>

        ${phase ? `
        <div class="card" style="margin-bottom:20px;">
          <h3><span class="dot"></span>Hormone &amp; mood context</h3>
          <p class="card-sub">Cycle day ${ctx.cycleDay} · ${phase.label} phase · ${phase.hormones}</p>
          <p>${phase.note}</p>
        </div>` : ""}

        <button class="btn btn-ghost" id="export-summary-btn">Export summary for your clinician (.txt)</button>
      `;

      $("#export-summary-btn").onclick = () => {
        downloadTextFile(`justdot-cycle-summary-${today}.txt`, Figo.exportSummary(profile, today));
      };
    } else {
      const week = Gestation.computeWeek(State.lmpDate, today);
      el.innerHTML = `
        <div class="main-header">
          <div><div class="eyebrow">Insights</div><h1>Week-by-week development</h1></div>
        </div>
        <div class="card">
          <h3><span class="dot"></span>Browse any week</h3>
          <div class="field" style="max-width:320px;">
            <label for="week-slider">Gestational week: <span id="week-slider-val" class="mono">${week}</span></label>
            <input type="range" min="1" max="40" value="${week}" id="week-slider" />
          </div>
          <div id="week-detail"></div>
        </div>
      `;
      const renderWeekDetail = (w) => {
        const m = Gestation.getMilestone(w);
        const measureLabel = m.measure === "CRL" ? "crown-to-rump" : m.measure === "HTH" ? "head-to-heel" : "";
        $("#week-detail").innerHTML = `
          <div class="milestone-meta" style="margin-top:12px;">
            ${m.lengthCm != null ? `<div><div class="m-num">${m.lengthCm} cm</div><div class="m-lbl">${measureLabel || "length"}</div></div>` : ""}
            ${m.weightG != null ? `<div><div class="m-num">${m.weightG} g</div><div class="m-lbl">weight</div></div>` : ""}
          </div>
          <p><strong>${escapeHtml(m.label)}.</strong> ${escapeHtml(m.note)}</p>
        `;
      };
      renderWeekDetail(week);
      $("#week-slider").oninput = (e) => {
        $("#week-slider-val").textContent = e.target.value;
        renderWeekDetail(Number(e.target.value));
      };
    }
  }

  // ---------------------------------------------------------------------
  // HISTORY view
  // ---------------------------------------------------------------------

  async function renderHistory() {
    const el = $("#view-history");
    if (State.mode === "menstrual") {
      const logs = (await DB.getAllMenstrualLogs()).reverse().slice(0, 90);
      el.innerHTML = `
        <div class="main-header"><div><div class="eyebrow">History</div><h1>Logged days</h1></div></div>
        ${logs.length === 0 ? emptyState("No entries yet", "Days you log will show up here.") : `
          <div class="card">
            ${logs.map((l) => `
              <div class="stat-row" style="align-items:flex-start;">
                <div>
                  <div style="font-weight:700;">${formatDateShort(l.date)}</div>
                  <div style="color:var(--text-muted);font-size:13px;">
                    ${l.isBleeding ? `Bleeding${l.volume ? " · " + ["", "Light", "Normal", "Heavy"][l.volume] : ""}` : "No bleeding"}
                    ${l.moodId ? " · " + escapeHtml(l.moodId) : ""}
                    ${(l.symptoms || []).length ? " · " + l.symptoms.map(escapeHtml).join(", ") : ""}
                  </div>
                  ${l.notes ? `<div style="font-size:13px;margin-top:4px;">${escapeHtml(l.notes)}</div>` : ""}
                </div>
              </div>
            `).join("")}
          </div>`}
      `;
    } else {
      const logs = (await DB.getAllPregnancyLogs()).reverse().slice(0, 90);
      el.innerHTML = `
        <div class="main-header"><div><div class="eyebrow">History</div><h1>Logged days</h1></div></div>
        ${logs.length === 0 ? emptyState("No entries yet", "Days you log will show up here.") : `
          <div class="card">
            ${logs.map((l) => `
              <div class="stat-row" style="align-items:flex-start;">
                <div>
                  <div style="font-weight:700;">${formatDateShort(l.date)} · Week ${l.gestationalWeek}</div>
                  <div style="color:var(--text-muted);font-size:13px;">
                    ${l.maternalWeight != null ? l.maternalWeight + " kg" : "No weight logged"}
                    ${l.nutritionMet ? " · Nutrition targets met" : ""}
                    ${(l.symptoms || []).length ? " · " + l.symptoms.map(escapeHtml).join(", ") : ""}
                  </div>
                  ${l.notes ? `<div style="font-size:13px;margin-top:4px;">${escapeHtml(l.notes)}</div>` : ""}
                </div>
              </div>
            `).join("")}
          </div>`}
      `;
    }
  }

  function emptyState(title, sub) {
    return `<div class="card" style="text-align:center;padding:40px 20px;color:var(--text-muted);"><strong style="color:var(--ink);">${escapeHtml(title)}</strong><p style="margin-top:6px;">${escapeHtml(sub)}</p></div>`;
  }

  // ---------------------------------------------------------------------
  // NUTRITION view
  // ---------------------------------------------------------------------

  async function renderNutrition() {
    const el = $("#view-nutrition");
    const today = todayStr();
    const week = Gestation.computeWeek(State.lmpDate, today);
    const trimester = Gestation.computeTrimester(week);
    const targets = Gestation.nutritionTargets(trimester);

    el.innerHTML = `
      <div class="main-header"><div><div class="eyebrow">Nutrition</div><h1>Trimester ${trimester} targets</h1></div></div>
      <p class="card-sub" style="max-width:60ch;margin-bottom:18px;">Based on the ICMR-NIN 2020 Recommended Dietary Allowances for a reference sedentary adult woman, adjusted for pregnancy.</p>

      <div class="grid-2" style="margin-bottom:18px;">
        <div class="card">
          <h3><span class="dot"></span>Energy</h3>
          <div class="stat-row"><span class="stat-label">Daily target</span><span class="stat-value">${targets.kcal} kcal</span></div>
          <p style="font-size:12.5px;color:var(--text-muted);margin-top:8px;">${escapeHtml(targets.kcalNote)}</p>
        </div>
        <div class="card">
          <h3><span class="dot"></span>Protein</h3>
          <div class="stat-row"><span class="stat-label">Baseline</span><span class="stat-value">0.83 g/kg</span></div>
          <div class="stat-row"><span class="stat-label">Trimester add-on</span><span class="stat-value">+${targets.proteinAddGrams} g/day</span></div>
          <p style="font-size:12.5px;color:var(--text-muted);margin-top:8px;">${escapeHtml(targets.proteinNote)}</p>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <h3><span class="dot"></span>Diet composition</h3>
        <div class="stat-row"><span class="stat-label">Cereal : legume : milk ratio</span><span class="stat-value">${targets.cerealLegumeMilkRatio}</span></div>
        <div class="stat-row"><span class="stat-label">Visible fat (cooking oil)</span><span class="stat-value">${targets.visibleFatGramsPerDay}</span></div>
      </div>

      <div class="card">
        <h3><span class="dot"></span>Micronutrient checklist</h3>
        ${targets.micronutrients.map((n) => `
          <div class="nutri-item">
            <div>
              <div class="n-name">${escapeHtml(n.label)}</div>
              <div class="n-target">${escapeHtml(n.baseline)} → ${escapeHtml(n.pregnancy)}</div>
            </div>
          </div>
          <p style="font-size:12.5px;color:var(--text-muted);margin:-4px 0 4px;">${escapeHtml(n.why)}</p>
        `).join("")}
      </div>
    `;
  }

  // ---------------------------------------------------------------------
  // SETTINGS view
  // ---------------------------------------------------------------------

  async function renderSettings() {
    const el = $("#view-settings");
    const estimate = await DB.estimateStorage();
    const usedMb = estimate ? (estimate.usage / (1024 * 1024)).toFixed(2) : "—";
    const quotaMb = estimate ? (estimate.quota / (1024 * 1024 * 1024)).toFixed(2) : "—";
    const currentTheme = Theme.current();

    el.innerHTML = `
      <div class="main-header"><div><div class="eyebrow">Settings</div><h1>Vault &amp; preferences</h1></div></div>

      <div class="card" style="margin-bottom:18px;">
        <h3><span class="dot"></span>Appearance</h3>
        <div class="theme-toggle" style="margin-top:10px;">
          <button data-theme-choice="light" class="${currentTheme === "light" ? "active" : ""}">☀️ Light</button>
          <button data-theme-choice="dark" class="${currentTheme === "dark" ? "active" : ""}">🌙 Dark</button>
          <button data-theme-choice="system" class="${currentTheme === "system" ? "active" : ""}">🖥️ System</button>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <h3><span class="dot"></span>Local storage</h3>
        <div class="stat-row"><span class="stat-label">Used</span><span class="stat-value">${usedMb} MB</span></div>
        <div class="stat-row"><span class="stat-label">Available (approx.)</span><span class="stat-value">${quotaMb} GB</span></div>
        <p style="font-size:12.5px;color:var(--text-muted);margin:10px 0;">Chromium browsers typically allow up to 60–80% of free disk space per site; Firefox up to 50%; Safari is the strictest and may clear data after 7 days of inactivity unless the app is added to your Home Screen.</p>
        <button class="btn btn-ghost btn-sm" id="request-persist-btn">Request persistent storage</button>
        <span id="persist-result" style="font-size:12.5px;color:var(--text-muted);margin-left:8px;"></span>
      </div>

      <div class="card" style="margin-bottom:18px;">
        ${State.mode === "menstrual" ? `
          <h3><span class="dot"></span>Pregnancy tracking</h3>
          <p class="card-sub">Start gestational tracking from the Today tab once you've logged your last menstrual period.</p>
        ` : `
          <h3><span class="dot"></span>Pregnancy tracking</h3>
          <p class="card-sub">Currently in gestational mode. Ending pregnancy tracking returns you to standard cycle tracking and re-enables FIGO abnormality checks.</p>
          <button class="btn btn-danger btn-sm" id="end-pregnancy-btn">End pregnancy tracking</button>
        `}
      </div>

      <div class="card" style="margin-bottom:18px;">
        <h3><span class="dot"></span>Security</h3>
        <p class="card-sub">Your passphrase is stretched with PBKDF2-SHA256 at 200,000 iterations into a 256-bit AES-GCM key that exists only in this tab's memory. Sensitive fields — mood, notes, symptoms, volume, weight — are individually encrypted before being written to IndexedDB, each with its own random IV. Dates and flags used for cycle math stay unencrypted so the app can query them without decrypting your whole history. Nothing is ever transmitted anywhere.</p>
        <button class="btn btn-ghost btn-sm" id="lock-vault-btn">Lock vault now</button>
      </div>

      <div class="card" style="margin-bottom:18px;border-color:var(--clay-500);">
        <h3><span class="dot" style="background:var(--clay-500);"></span>Danger zone</h3>
        <p class="card-sub">Permanently erase every logged day, your passphrase, and all local preferences on this device. There's no server copy, so this can't be undone.</p>
        <button class="btn btn-danger btn-sm" id="erase-data-btn">Erase all local data</button>

        <div id="erase-confirm-panel" class="hidden" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line);">
          <p style="font-size:13px;">Type <strong class="mono">DELETE</strong> to confirm. This immediately wipes your vault and cannot be reversed.</p>
          <div class="field-row" style="align-items:end;">
            <div class="field" style="margin-bottom:0;">
              <label for="erase-confirm-input" class="sr-only">Type DELETE to confirm</label>
              <input type="text" id="erase-confirm-input" placeholder="DELETE" autocomplete="off" autocapitalize="off" />
            </div>
            <button class="btn btn-danger btn-sm" id="erase-confirm-btn" disabled>Yes, erase everything</button>
          </div>
          <button class="btn btn-ghost btn-sm" id="erase-cancel-btn" style="margin-top:10px;">Cancel</button>
        </div>
      </div>

      <p class="mono" style="text-align:center;font-size:11px;color:var(--text-faint);margin-top:4px;">JustDot · build ${APP_BUILD}</p>
    `;

    $all("[data-theme-choice]").forEach((btn) => {
      btn.onclick = () => {
        Theme.apply(btn.dataset.themeChoice);
        renderSettings();
      };
    });

    $("#request-persist-btn").onclick = async () => {
      const granted = await DB.requestPersistence();
      $("#persist-result").textContent = granted ? "Granted ✓" : "Not granted by browser";
    };

    if (State.mode === "gestational") {
      $("#end-pregnancy-btn").onclick = async () => {
        if (!confirm("End pregnancy tracking and return to menstrual tracking? Your pregnancy log history is kept, just no longer shown as the active mode.")) return;
        await DB.endPregnancy();
        await bootAuthenticatedApp();
      };
    }

    $("#lock-vault-btn").onclick = () => lockVault();

    $("#erase-data-btn").onclick = () => {
      $("#erase-data-btn").classList.add("hidden");
      $("#erase-confirm-panel").classList.remove("hidden");
      $("#erase-confirm-input").focus();
    };

    $("#erase-cancel-btn").onclick = () => {
      $("#erase-confirm-panel").classList.add("hidden");
      $("#erase-data-btn").classList.remove("hidden");
      $("#erase-confirm-input").value = "";
      $("#erase-confirm-btn").disabled = true;
    };

    $("#erase-confirm-input").oninput = (e) => {
      $("#erase-confirm-btn").disabled = e.target.value.trim() !== "DELETE";
    };

    $("#erase-confirm-btn").onclick = async () => {
      await DB.eraseAllData();
      try { localStorage.clear(); } catch (e) {}
      location.reload();
    };
  }

  // ---------------------------------------------------------------------
  // Storage meter (sidebar)
  // ---------------------------------------------------------------------

  async function updateStorageMeter() {
    const estimate = await DB.estimateStorage();
    if (!estimate || !estimate.quota) return;
    const pct = Math.min(100, (estimate.usage / estimate.quota) * 100);
    $("#storage-bar-fill").style.width = pct.toFixed(2) + "%";
    $("#storage-text").textContent = `${(estimate.usage / 1024).toFixed(0)} KB used`;
  }

  // ---------------------------------------------------------------------
  // iOS "Add to Home Screen" nudge
  // ---------------------------------------------------------------------

  function isIos() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }
  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  function maybeShowInstallBanner() {
    if (!isIos() || isStandalone()) return;
    try { if (localStorage.getItem("justdot-install-dismissed") === "1") return; } catch (e) {}
    $("#install-banner").classList.remove("hidden");
  }

  // ---------------------------------------------------------------------
  // Service worker registration
  // ---------------------------------------------------------------------

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("service-worker.js")
          .then((registration) => registration.update().catch(() => {}))
          .catch(() => {});
      });
    }
  }

  // ---------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------

  document.addEventListener("DOMContentLoaded", () => {
    initGate();
    registerServiceWorker();
    $("#install-banner-dismiss").onclick = () => {
      $("#install-banner").classList.add("hidden");
      try { localStorage.setItem("justdot-install-dismissed", "1"); } catch (e) {}
    };
  });
})();
