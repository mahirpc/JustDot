/**
 * figo.js
 * -----------------------------------------------------------------------
 * Non-diagnostic analysis of logged bleeding data against the FIGO
 * (2011 / 2018) classification system for normal and abnormal uterine
 * bleeding. Evaluates four parameters over a rolling six-month window:
 * regularity, frequency, duration, and volume — plus intermenstrual
 * bleeding and secondary amenorrhea checks.
 * -----------------------------------------------------------------------
 */

const Figo = (() => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  function daysBetween(a, b) {
    return Math.round((new Date(b) - new Date(a)) / DAY_MS);
  }

  /**
   * Turn a chronological list of {date, isBleeding} logs into bleeding
   * "episodes": contiguous runs of bleeding days, each with a start date
   * and duration.
   */
  function findEpisodes(logsSorted) {
    const episodes = [];
    let current = null;
    for (const log of logsSorted) {
      if (log.isBleeding) {
        if (current && daysBetween(current.lastDate, log.date) === 1) {
          current.lastDate = log.date;
          current.durationDays += 1;
        } else {
          if (current) episodes.push(current);
          current = { startDate: log.date, lastDate: log.date, durationDays: 1 };
        }
      }
    }
    if (current) episodes.push(current);
    return episodes;
  }

  function cycleLengthsFromEpisodes(episodes) {
    const lengths = [];
    for (let i = 1; i < episodes.length; i++) {
      lengths.push(daysBetween(episodes[i - 1].startDate, episodes[i].startDate));
    }
    return lengths;
  }

  function classifyFrequency(cycleLength) {
    if (cycleLength < 24) return "Frequent";
    if (cycleLength > 38) return "Infrequent";
    return "Normal";
  }

  function classifyDuration(durationDays) {
    if (durationDays < 4) return "Shortened";
    if (durationDays > 8) return "Prolonged";
    return "Normal";
  }

  function classifyVolume(volumeCode, disruptsLife) {
    // volumeCode: 1 Light, 2 Normal, 3 Heavy (self-reported proxy for the
    // >80mL pictorial-chart threshold described in the requirements doc)
    if (disruptsLife || volumeCode === 3) return "Heavy Menstrual Bleeding";
    return "Normal";
  }

  /**
   * Full profile over the trailing ~6 months of logs.
   * @param {Array<{date, isBleeding, volume, moodId, notes, symptoms}>} logs sorted ascending by date
   * @param {string} today ISO date string
   */
  function buildProfile(logs, today) {
    const windowStart = new Date(today);
    windowStart.setDate(windowStart.getDate() - 183);
    const windowStartStr = windowStart.toISOString().slice(0, 10);
    const windowed = logs.filter((l) => l.date >= windowStartStr && l.date <= today);

    const episodes = findEpisodes(windowed);
    const cycleLengths = cycleLengthsFromEpisodes(episodes);

    // --- Regularity ---
    let regularity = { flag: "Insufficient data", detail: "Log at least two full cycles to assess regularity." };
    if (cycleLengths.length >= 2) {
      const variation = Math.max(...cycleLengths) - Math.min(...cycleLengths);
      regularity = variation > 9
        ? { flag: "Irregular", variation, detail: `Cycle length has varied by ${variation} days over the tracked period (FIGO threshold: >9 days).` }
        : { flag: "Regular", variation, detail: `Cycle length has varied by ${variation} days, within the normal 7\u20139 day range.` };
    }

    // --- Frequency (most recent completed cycle) ---
    let frequency = { flag: "Insufficient data", detail: "Log at least one completed cycle to assess frequency." };
    if (cycleLengths.length >= 1) {
      const last = cycleLengths[cycleLengths.length - 1];
      frequency = { flag: classifyFrequency(last), cycleLength: last, detail: `Most recent cycle length: ${last} days (normal range: 24\u201338 days).` };
    }

    // --- Duration (most recent episode) ---
    let duration = { flag: "Insufficient data", detail: "No bleeding episodes logged yet." };
    if (episodes.length >= 1) {
      const last = episodes[episodes.length - 1];
      duration = { flag: classifyDuration(last.durationDays), days: last.durationDays, detail: `Most recent bleeding episode lasted ${last.durationDays} day(s) (normal range: 4\u20138 days).` };
    }

    // --- Volume (most recent bleeding day with data) ---
    let volume = { flag: "Insufficient data", detail: "No volume data logged yet." };
    const volLogs = windowed.filter((l) => l.isBleeding && l.volume);
    if (volLogs.length > 0) {
      const worst = volLogs.reduce((acc, l) => (l.volume > acc.volume ? l : acc), volLogs[0]);
      volume = {
        flag: classifyVolume(worst.volume, (worst.symptoms || []).includes("Disrupts daily life")),
        detail: worst.volume === 3 ? "Heaviest recent day was reported as Heavy." : "Recent volume has stayed within a typical range.",
      };
    }

    // --- Intermenstrual bleeding: bleeding days that fall inside an
    // episode shorter than the surrounding pattern, i.e. spotting between
    // otherwise-regular periods. Flagged per FIGO 2018 as always abnormal.
    let intermenstrual = { flag: "None detected", detail: "No bleeding outside expected windows detected." };
    if (episodes.length >= 2) {
      const shortEpisodes = episodes.filter((e) => e.durationDays <= 2 &&
        episodes.indexOf(e) > 0 &&
        daysBetween(episodes[episodes.indexOf(e) - 1].startDate, e.startDate) < 21);
      if (shortEpisodes.length > 0) {
        intermenstrual = { flag: "Possible intermenstrual bleeding", detail: "Short bleeding episodes were logged between expected cycles. FIGO 2018 treats any intermenstrual bleeding as abnormal and worth discussing with a clinician." };
      }
    }

    // --- Secondary amenorrhea: >180 days since last bleeding start, with prior history ---
    let amenorrhea = { flag: "Not applicable", detail: "" };
    if (episodes.length > 0) {
      const lastStart = episodes[episodes.length - 1].startDate;
      const gap = daysBetween(lastStart, today);
      amenorrhea = gap > 180
        ? { flag: "Secondary amenorrhea alert", detail: `${gap} days since the last logged period began. Consider speaking with a healthcare professional.` }
        : { flag: "Normal", detail: `${gap} days since the last logged period began.` };
    }

    return { regularity, frequency, duration, volume, intermenstrual, amenorrhea, episodes, cycleLengths };
  }

  /** Estimate current cycle day + average cycle length from history, for the dial + hormone mapping. */
  function currentCycleContext(logs, today) {
    const sorted = [...logs].sort((a, b) => (a.date < b.date ? -1 : 1));
    const episodes = findEpisodes(sorted);
    if (episodes.length === 0) return { cycleDay: null, cycleLength: 28 };
    const lengths = cycleLengthsFromEpisodes(episodes);
    const avgLength = lengths.length > 0 ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length) : 28;
    const lastStart = episodes[episodes.length - 1].startDate;
    const cycleDay = daysBetween(lastStart, today) + 1;
    return { cycleDay, cycleLength: avgLength || 28 };
  }

  /** Plain-text physician-shareable export of the six-month profile. */
  function exportSummary(profile, today) {
    const lines = [
      "Menstrual Health Summary (non-diagnostic)",
      `Generated: ${today}`,
      "Basis: FIGO 2011/2018 classification of normal & abnormal uterine bleeding",
      "",
      `Regularity: ${profile.regularity.flag} — ${profile.regularity.detail}`,
      `Frequency: ${profile.frequency.flag} — ${profile.frequency.detail}`,
      `Duration: ${profile.duration.flag} — ${profile.duration.detail}`,
      `Volume: ${profile.volume.flag} — ${profile.volume.detail}`,
      `Intermenstrual bleeding: ${profile.intermenstrual.flag} — ${profile.intermenstrual.detail}`,
      `Amenorrhea check: ${profile.amenorrhea.flag} — ${profile.amenorrhea.detail}`,
      "",
      `Cycle lengths recorded (days): ${profile.cycleLengths.join(", ") || "none yet"}`,
      "",
      "This summary was generated entirely on-device from self-reported data and is not a diagnosis.",
    ];
    return lines.join("\n");
  }

  return { buildProfile, currentCycleContext, exportSummary, findEpisodes, daysBetween };
})();
