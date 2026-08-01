/**
 * gestation.js
 * -----------------------------------------------------------------------
 * LMP → EDD conversion, gestational week/trimester calculation, and the
 * ICMR-NIN 2020 nutrition target calculator. Pure functions; no I/O.
 * -----------------------------------------------------------------------
 */

const Gestation = (() => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  function addDays(dateStr, days) {
    const d = new Date(dateStr + "T00:00:00");
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function daysBetween(a, b) {
    return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / DAY_MS);
  }

  /** Estimated due date: LMP + 280 days (40 weeks). */
  function computeEDD(lmpDate) {
    return addDays(lmpDate, 280);
  }

  /** Gestational week (1–40) as of a given date, from LMP. */
  function computeWeek(lmpDate, onDate) {
    const days = daysBetween(lmpDate, onDate);
    const week = Math.floor(days / 7) + 1;
    return Math.min(40, Math.max(1, week));
  }

  function computeDayOfWeek(lmpDate, onDate) {
    const days = daysBetween(lmpDate, onDate);
    return (days % 7) + 1; // 1-7
  }

  function computeTrimester(week) {
    return Content.trimesterForWeek(week);
  }

  function getMilestone(week) {
    return Content.FETAL_TIMELINE[week];
  }

  /**
   * Nutrition targets per the ICMR-NIN 2020 RDA, adjusted for pregnancy
   * and trimester, per the requirements doc.
   */
  function nutritionTargets(trimester) {
    const kcal = Content.NUTRITION_BASELINE.kcal + Content.PREGNANCY_ENERGY_ADD;
    const proteinAdd = Content.PROTEIN_ADD_BY_TRIMESTER[trimester] || 0;
    return {
      kcal,
      kcalNote: `${Content.NUTRITION_BASELINE.kcal} kcal baseline + ${Content.PREGNANCY_ENERGY_ADD} kcal/day for pregnancy`,
      proteinAddGrams: proteinAdd,
      proteinNote: proteinAdd > 0
        ? `Baseline ${Content.NUTRITION_BASELINE.proteinPerKg} g/kg body weight, plus ${proteinAdd} g/day for trimester ${trimester}`
        : `Baseline ${Content.NUTRITION_BASELINE.proteinPerKg} g/kg body weight — no first-trimester increase per ICMR-NIN`,
      cerealLegumeMilkRatio: Content.DIET_NOTES.cerealLegumeMilkRatio,
      visibleFatGramsPerDay: Content.DIET_NOTES.visibleFatGramsPerDay,
      micronutrients: Content.MICRONUTRIENTS,
    };
  }

  return { addDays, daysBetween, computeEDD, computeWeek, computeDayOfWeek, computeTrimester, getMilestone, nutritionTargets };
})();
