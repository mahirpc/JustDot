/**
 * content.js
 * -----------------------------------------------------------------------
 * Static reference content baked into the app shell at build time, per the
 * requirements doc: the FIGO-aligned hormone/phase table, the week-by-week
 * fetal development timeline, and the ICMR-NIN 2020 nutrition RDA tables.
 * Nothing in this file is fetched at runtime — it ships with the PWA so
 * the app works fully offline.
 * -----------------------------------------------------------------------
 */

const Content = (() => {
  // ---- Menstrual phase / hormone / neurotransmitter map (28-day model) ----
  // Day ranges are for a standard 28-day cycle; getPhase() scales a user's
  // actual cycle day onto this model proportionally.
  const PHASES = [
    {
      key: "menstrual",
      label: "Menstrual",
      dayStart: 1,
      dayEnd: 5,
      hormones: "Low estrogen, low progesterone",
      note:
        "The uterine lining sheds while both major sex hormones sit at their cycle baseline. Falling estrogen tends to reduce serotonin availability, which lines up with the fatigue, low energy, or flat mood some people notice this week.",
      moods: ["Low energy", "Low/Sad", "Foggy"],
    },
    {
      key: "follicular",
      label: "Follicular",
      dayStart: 6,
      dayEnd: 13,
      hormones: "Steadily rising estrogen, low progesterone",
      note:
        "As a follicle matures, estrogen climbs steadily. Estrogen boosts serotonin receptor sensitivity, which is often reflected in rising mood, energy, and mental focus through this stretch.",
      moods: ["Energized", "Confident", "Focused"],
    },
    {
      key: "ovulatory",
      label: "Ovulatory",
      dayStart: 14,
      dayEnd: 15,
      hormones: "Peak estrogen, LH surge",
      note:
        "Estrogen peaks just before the LH surge that triggers ovulation. Serotonin and neural connectivity are typically at their high point, which tends to track with confidence and physical energy.",
      moods: ["Confident", "Energized"],
    },
    {
      key: "earlyLuteal",
      label: "Early Luteal",
      dayStart: 16,
      dayEnd: 22,
      hormones: "Dropping estrogen, rising progesterone",
      note:
        "The corpus luteum starts releasing progesterone in quantity. Progesterone's metabolites act on GABA-A receptors, producing a calming, sometimes sedating effect — a shift from outward energy toward something quieter and more reflective.",
      moods: ["Calm", "Low energy"],
    },
    {
      key: "lateLuteal",
      label: "Late Luteal (Premenstrual)",
      dayStart: 23,
      dayEnd: 28,
      hormones: "Plunging estrogen and progesterone",
      note:
        "Without fertilization, the corpus luteum breaks down and both hormones drop sharply. That withdrawal destabilizes serotonin and GABA activity at the same time, which is the biological backdrop for the irritability, anxiety, and heightened sensitivity common in the days before a period.",
      moods: ["Anxious", "Irritable", "Sensitive"],
    },
  ];

  function getPhase(cycleDay, cycleLength = 28) {
    const scaledDay = Math.max(1, Math.round((cycleDay / cycleLength) * 28));
    return PHASES.find((p) => scaledDay >= p.dayStart && scaledDay <= p.dayEnd) || PHASES[PHASES.length - 1];
  }

  const MOOD_OPTIONS = [
    "Energized", "Calm", "Confident", "Focused",
    "Low energy", "Low/Sad", "Foggy",
    "Anxious", "Irritable", "Sensitive",
  ];

  const SYMPTOM_OPTIONS = [
    "Cramping", "Bloating", "Headache", "Breast tenderness",
    "Back pain", "Nausea", "Acne", "Fatigue", "Insomnia",
  ];

  const PREGNANCY_SYMPTOM_OPTIONS = [
    "Nausea", "Fatigue", "Heartburn", "Swelling", "Back pain",
    "Braxton Hicks", "Quickening", "Pelvic pressure", "Insomnia", "Shortness of breath",
  ];

  // ---- Fetal development: anchor points drawn from the requirements doc.
  // Weeks between anchors are interpolated (see buildWeeklyTimeline below)
  // so the timeline covers weeks 1–40 without inventing false precision
  // for weeks the source material didn't specify.
  const FETAL_ANCHORS = [
    { week: 4, lengthCm: 0.2, weightG: null, measure: "size", label: "Poppy-seed sized",
      note: "The embryonic stage officially begins." },
    { week: 5, lengthCm: 0.4, weightG: null, measure: "CRL", label: "Neural tube forms",
      note: "The neural tube — precursor to brain and spinal cord — forms, and the primitive heart tube begins pulsing at roughly 110 beats per minute." },
    { week: 8, lengthCm: 1.6, weightG: 1, measure: "CRL", label: "Embryonic",
      note: "A recognizable form emerges. Adrenal glands begin secreting DHEA-S, testes (if present) begin secreting testosterone, and the rapidly elongating intestines temporarily herniate into the base of the umbilical cord." },
    { week: 10, lengthCm: 3.1, weightG: 35, measure: "CRL", label: "Fetal transition",
      note: "The embryonic tail disappears and the term \u201Cfetus\u201D officially applies. Distinct facial features, bending limbs, and primitive fingerprints develop." },
    { week: 12, lengthCm: 5.4, weightG: 58, measure: "CRL", label: "First trimester nearly complete",
      note: "Random movements begin, external genitalia become identifiable on ultrasound, and basic reflexes develop." },
    { week: 13, lengthCm: 6.7, weightG: 73, measure: "CRL", label: "First trimester ends",
      note: "All foundational organs have formed by the close of the first trimester." },
    { week: 16, lengthCm: 18.6, weightG: 146, measure: "CRL", label: "Mid-second trimester",
      note: "Structures needed for hearing form, the pancreas begins producing exocrine enzymes, and the lungs enter the canalicular stage of development." },
    { week: 17, lengthCm: 21.0, weightG: 180, measure: "CRL", label: "Fat accumulation begins",
      note: "The fetus starts accumulating body fat, and skin becomes coated in vernix caseosa, a whitish, waxy, protective layer." },
    { week: 20, lengthCm: 25.0, weightG: 300, measure: "HTH", label: "Mid-pregnancy",
      note: "The thyroid becomes fully functional and fine lanugo hair covers the skin. Many people first feel \u201Cquickening\u201D — coordinated fetal movement — around this point." },
    { week: 21, lengthCm: 26.7, weightG: 360, measure: "HTH", label: "Sucking & grasping",
      note: "The fetus can suck, grasp, and hiccup, and bone marrow takes over primary responsibility for producing blood cells." },
    { week: 24, lengthCm: 30.0, weightG: 600, measure: "HTH", label: "Viability threshold",
      note: "Lungs are structurally formed but still lack the surfactant needed to keep air sacs open outside the womb. Birth at this stage carries real survival odds with intensive neonatal care, alongside high risk of serious complications." },
    { week: 27, lengthCm: 36.6, weightG: 1055, measure: "HTH", label: "Second trimester ends",
      note: "Survival probability outside the womb reaches roughly 94% with neonatal care." },
    { week: 28, lengthCm: 37.9, weightG: 1210, measure: "HTH", label: "Early third trimester",
      note: "Brain development accelerates rapidly." },
    { week: 34, lengthCm: 45.3, weightG: 2200, measure: "HTH", label: "Late third trimester",
      note: "Vernix caseosa thickens, and the fetus generally shifts into a head-down position within the pelvis." },
    { week: 39, lengthCm: 50.1, weightG: 3435, measure: "HTH", label: "Full term",
      note: "Considered full term — final systems are maturing for independent breathing and temperature regulation." },
    { week: 40, lengthCm: 51.0, weightG: 3619, measure: "HTH", label: "Due date",
      note: "The average due-date fetus reaches roughly this length and weight, fully prepared for independent respiratory and thermal regulation." },
  ];

  const WEEK_1_3_NOTE =
    "Ovulation and fertilization occur during this window. After fertilization, the microscopic blastocyst divides rapidly and travels down the fallopian tube to implant in the uterine lining.";

  function lerp(a, b, t) { return a + (b - a) * t; }

  /** Build a week-1..40 lookup, interpolating length/weight between anchors. */
  function buildWeeklyTimeline() {
    const table = {};
    for (let w = 1; w <= 3; w++) {
      table[w] = { week: w, lengthCm: null, weightG: null, measure: "pre-embryonic", label: "Fertilization & implantation", note: WEEK_1_3_NOTE, isAnchor: false };
    }
    for (let w = 4; w <= 40; w++) {
      const exact = FETAL_ANCHORS.find((a) => a.week === w);
      if (exact) {
        table[w] = { ...exact, isAnchor: true };
        continue;
      }
      // find bracketing anchors
      let lo = null, hi = null;
      for (const a of FETAL_ANCHORS) {
        if (a.week < w) lo = a;
        if (a.week > w && !hi) hi = a;
      }
      if (!lo) lo = FETAL_ANCHORS[0];
      if (!hi) hi = FETAL_ANCHORS[FETAL_ANCHORS.length - 1];
      const t = (w - lo.week) / (hi.week - lo.week || 1);
      const trimester = w <= 13 ? "first" : w <= 27 ? "second" : "third";
      table[w] = {
        week: w,
        lengthCm: lo.lengthCm != null && hi.lengthCm != null ? Math.round(lerp(lo.lengthCm, hi.lengthCm, t) * 10) / 10 : null,
        weightG: lo.weightG != null && hi.weightG != null ? Math.round(lerp(lo.weightG, hi.weightG, t)) : null,
        measure: hi.measure,
        label: `${trimester[0].toUpperCase()}${trimester.slice(1)} trimester, week ${w}`,
        note: `Continued growth along the ${trimester}-trimester pattern, building on the milestones reached in the surrounding weeks.`,
        isAnchor: false,
      };
    }
    return table;
  }

  const FETAL_TIMELINE = buildWeeklyTimeline();

  function trimesterForWeek(week) {
    if (week <= 13) return 1;
    if (week <= 27) return 2;
    return 3;
  }

  // ---- ICMR-NIN 2020 nutrition RDA ----
  const NUTRITION_BASELINE = {
    kcal: 1660,
    proteinPerKg: 0.83,
  };

  const PREGNANCY_ENERGY_ADD = 350; // flat kcal/day addition during pregnancy

  const PROTEIN_ADD_BY_TRIMESTER = { 1: 0, 2: 7.6, 3: 22.0 };

  const MICRONUTRIENTS = [
    { key: "calcium", label: "Calcium", baseline: "1000 mg/day", pregnancy: "1000 mg/day",
      why: "Baseline is maintained to keep enough calcium circulating for fetal skeletal development without drawing down maternal bone density." },
    { key: "iron", label: "Iron", baseline: "29 mg/day", pregnancy: "27 mg/day",
      why: "Absorption efficiency rises by about 12% in pregnancy. Pair iron-rich meals with at least 20mg vitamin C per 1000 kcal for better absorption." },
    { key: "magnesium", label: "Magnesium", baseline: "310 mg/day", pregnancy: "440 mg/day",
      why: "Supports fetal tissue growth and helps ease muscle cramping." },
    { key: "folate", label: "Folate", baseline: "220 \u00B5g/day", pregnancy: "570 \u00B5g/day",
      why: "A large increase to support proper closure of the fetal neural tube." },
    { key: "zinc", label: "Zinc", baseline: "13.2 mg/day", pregnancy: "14.5 mg/day",
      why: "Needed for cellular division and fetal DNA/protein synthesis." },
    { key: "iodine", label: "Iodine", baseline: "150 \u00B5g/day", pregnancy: "250 \u00B5g/day",
      why: "Supports maternal thyroid hormone production, which drives fetal neurodevelopment." },
  ];

  const DIET_NOTES = {
    cerealLegumeMilkRatio: "3 : 1 : 2.5",
    visibleFatGramsPerDay: "20\u201330 g",
  };

  // ---- Conception possibility (calendar-based fertile-window estimate) ----
  //
  // Grounded in the two clearest, most-replicated findings in this area:
  //  - The "fertile window" is 6 days: the 5 days before ovulation, plus
  //    ovulation day itself. Outside that window, conception essentially
  //    doesn't happen in a given cycle. Sperm survive up to ~5 days in the
  //    reproductive tract; the egg is viable for roughly 24 hours after release.
  //    (Wilcox, Weinberg & Baird, "Timing of sexual intercourse in relation
  //    to ovulation," NEJM 1995;333:1517-21.)
  //  - Within that window, published day-specific point estimates only exist
  //    for the two ends: about 10% per cycle from intercourse 5 days before
  //    ovulation, rising to about 33% on ovulation day itself, with the
  //    day or two just before ovulation carrying a similarly high chance
  //    (Wilcox et al. 1995; re-analysis in Dunson, Baird, Wilcox & Weinberg,
  //    Human Reproduction 1999;14:1835-9). No reliable per-day figures are
  //    published for the days in between, so this app shows a level
  //    (Low / Elevated / Peak) rather than inventing a precise percentage
  //    for every day.
  //
  // Ovulation itself isn't measured here (no BBT or LH data) — it's
  // back-estimated from cycle length using the standard ~14-day luteal
  // phase, the same rhythm-method logic the rest of the app's phase model
  // already uses. Wilcox's own follow-up work (BMJ 2000;321:1259-62) found
  // that even people with regular cycles ovulate on a genuinely unpredictable
  // day, so this is deliberately framed as an estimate throughout the UI.
  const LUTEAL_PHASE_DAYS = 14;

  function estimateOvulationDay(cycleLength) {
    return Math.max(1, cycleLength - LUTEAL_PHASE_DAYS);
  }

  /**
   * @param {number} cycleDay current day of cycle (1 = first day of bleeding)
   * @param {number} cycleLength average cycle length in days
   * @returns {{level: 'low'|'elevated'|'peak', label: string, detail: string, ovulationDay: number, daysToOvulation: number}}
   */
  function getFertility(cycleDay, cycleLength) {
    const ovulationDay = estimateOvulationDay(cycleLength);
    const daysToOvulation = ovulationDay - cycleDay; // positive = before ovulation

    if (daysToOvulation === 0) {
      return {
        level: "peak", label: "Peak possibility", ovulationDay, daysToOvulation,
        detail: "Today is your estimated ovulation day — the single highest-chance day of the cycle. Research on couples trying to conceive found roughly a 1-in-3 chance of pregnancy per cycle from intercourse on this day.",
      };
    }
    if (daysToOvulation >= 1 && daysToOvulation <= 2) {
      return {
        level: "peak", label: "Peak possibility", ovulationDay, daysToOvulation,
        detail: `Today is an estimated ${daysToOvulation} day${daysToOvulation > 1 ? "s" : ""} before ovulation. The same research found the day or two before ovulation carries a chance about as high as ovulation day itself.`,
      };
    }
    if (daysToOvulation >= 3 && daysToOvulation <= 5) {
      return {
        level: "elevated", label: "Elevated possibility", ovulationDay, daysToOvulation,
        detail: `Today is an estimated ${daysToOvulation} days before ovulation — inside the 6-day fertile window, but earlier in it. The same research found roughly a 10% chance per cycle this many days out, rising on the days closer to ovulation.`,
      };
    }
    if (daysToOvulation >= -2 && daysToOvulation <= -1) {
      return {
        level: "low", label: "Low possibility", ovulationDay, daysToOvulation,
        detail: "Ovulation has likely just passed. The egg survives roughly 24 hours after release, so the chance of pregnancy drops off sharply starting the day after ovulation.",
      };
    }
    return {
      level: "low", label: "Low possibility", ovulationDay, daysToOvulation,
      detail: "Today falls outside the estimated 6-day fertile window (the 5 days before ovulation, plus ovulation day itself). Pregnancy from a single cycle is uncommon here — though not zero, since sperm can survive several days and ovulation timing shifts from cycle to cycle, especially with shorter or irregular cycles.",
    };
  }

  return {
    PHASES, getPhase, MOOD_OPTIONS, SYMPTOM_OPTIONS, PREGNANCY_SYMPTOM_OPTIONS,
    FETAL_TIMELINE, trimesterForWeek,
    NUTRITION_BASELINE, PREGNANCY_ENERGY_ADD, PROTEIN_ADD_BY_TRIMESTER, MICRONUTRIENTS, DIET_NOTES,
    getFertility,
  };
})();
