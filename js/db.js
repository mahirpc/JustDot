/**
 * db.js
 * -----------------------------------------------------------------------
 * Local persistence layer, built on Dexie.js over IndexedDB.
 *
 * Schema mirrors the requirements doc's three tables. Primary keys, date
 * strings, and boolean/numeric flags used for range queries (isBleeding,
 * gestationalWeek) stay in plaintext so IndexedDB's own B-tree indexes can
 * sort and filter without decrypting anything. Everything clinically
 * sensitive — mood, notes, symptoms, volume, weight — is bundled into a
 * single `payload` object and encrypted with AES-256-GCM before it's
 * written, using a fresh random IV per record (see crypto.js).
 *
 * This plays the role the requirements doc assigns to the dexie-encrypted
 * middleware, implemented directly against Dexie's hooks so the app has no
 * dependency beyond Dexie itself.
 * -----------------------------------------------------------------------
 */

const DB = (() => {
  const db = new Dexie("JustDotHealthVault");
  db.version(1).stores({
    AppConfig: "id",
    MenstrualLog: "date, isBleeding",
    PregnancyLog: "date, gestationalWeek",
  });

  let activeKey = null; // in-memory only — never persisted, never extractable

  function setActiveKey(key) { activeKey = key; }
  function clearActiveKey() { activeKey = null; }
  function hasActiveKey() { return !!activeKey; }

  async function encryptPayload(obj) {
    if (!activeKey) throw new Error("Vault is locked — no active key.");
    return Vault.encryptValue(activeKey, obj);
  }
  async function decryptPayload(payload) {
    if (!activeKey) throw new Error("Vault is locked — no active key.");
    return Vault.decryptValue(activeKey, payload);
  }

  // ---------------- AppConfig ----------------

  async function getConfigRaw() {
    return db.AppConfig.get("global_settings");
  }

  async function isInitialized() {
    const cfg = await getConfigRaw();
    return !!cfg;
  }

  /** First-run setup: generate salt, derive key, store an encrypted known-plaintext check. */
  async function setupVault(password) {
    const salt = Vault.randomSalt(16);
    const key = await Vault.deriveKey(password, salt);
    setActiveKey(key);
    const passwordCheck = await Vault.encryptValue(key, "JUSTDOT_VAULT_OK");
    const currentMode = await Vault.encryptValue(key, "menstrual");
    await db.AppConfig.put({
      id: "global_settings",
      salt: Vault.bufToBase64(salt),
      passwordCheck,
      currentMode,
      lmpDate: null,
    });
  }

  /** Returns true/false rather than throwing, so the UI can show a friendly error. */
  async function unlockVault(password) {
    const cfg = await getConfigRaw();
    if (!cfg) throw new Error("Vault has not been set up yet.");
    const salt = new Uint8Array(Vault.base64ToBuf(cfg.salt));
    const key = await Vault.deriveKey(password, salt);
    try {
      const check = await Vault.decryptValue(key, cfg.passwordCheck);
      if (check !== "JUSTDOT_VAULT_OK") return false;
      setActiveKey(key);
      return true;
    } catch (e) {
      return false; // AES-GCM auth tag failed to validate — wrong password
    }
  }

  async function getMode() {
    const cfg = await getConfigRaw();
    if (!cfg) return "menstrual";
    return decryptPayload(cfg.currentMode);
  }

  async function setMode(mode) {
    const cfg = await getConfigRaw();
    const encMode = await encryptPayload(mode);
    await db.AppConfig.update("global_settings", { currentMode: encMode });
  }

  async function getLMP() {
    const cfg = await getConfigRaw();
    if (!cfg || !cfg.lmpDate) return null;
    return decryptPayload(cfg.lmpDate);
  }

  async function setLMP(dateStr) {
    const encLmp = await encryptPayload(dateStr);
    await db.AppConfig.update("global_settings", { lmpDate: encLmp });
    await setMode("gestational");
  }

  async function endPregnancy() {
    await db.AppConfig.update("global_settings", { lmpDate: null });
    await setMode("menstrual");
  }

  // ---------------- MenstrualLog ----------------

  // Small self-contained date helpers (deliberately not shared with
  // gestation.js) so this module's gap-fill logic has no load-order
  // dependency on the other scripts.
  function addDaysLocal(dateStr, n) {
    const d = new Date(dateStr + "T00:00:00");
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dayDiffLocal(a, b) {
    return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
  }

  /** Most recent existing log strictly before `date` (plaintext fields only — no decryption needed). */
  async function getMostRecentLogBefore(date) {
    const rows = await db.MenstrualLog.where("date").below(date).toArray();
    if (rows.length === 0) return null;
    rows.sort((a, b) => (a.date < b.date ? 1 : -1));
    return rows[0];
  }

  /**
   * Fills any unlogged days strictly between the previous existing log and
   * the day just saved, so a gap in tracking doesn't read as missing data:
   *  - Default: filled as a normal day — no bleeding, no symptoms, "Calm" mood.
   *  - Exception: if both the previous log and the new log are bleeding days
   *    and they're less than 6 days apart, the gap is treated as a
   *    continuous period and filled as bleeding / Normal volume / no symptoms.
   * Days that already have a log (including previously auto-filled ones a
   * user has since hand-edited) are never overwritten.
   */
  async function backfillGapDays(newDate, newIsBleeding) {
    const prev = await getMostRecentLogBefore(newDate);
    if (!prev) return; // first-ever log — nothing to backfill

    const totalSpan = dayDiffLocal(prev.date, newDate);
    const gapDays = totalSpan - 1;
    if (gapDays <= 0) return; // consecutive days already, no gap

    const continuedPeriod = prev.isBleeding && newIsBleeding && totalSpan < 6;

    for (let i = 1; i <= gapDays; i++) {
      const d = addDaysLocal(prev.date, i);
      const existing = await db.MenstrualLog.get(d);
      if (existing) continue; // never clobber an already-logged day
      const payload = await encryptPayload({
        volume: continuedPeriod ? 2 : null, // 2 = Normal
        moodId: "Calm",
        notes: "",
        symptoms: [],
      });
      await db.MenstrualLog.put({ date: d, isBleeding: continuedPeriod, payload });
    }
  }

  async function saveMenstrualLog(date, { isBleeding, volume, moodId, notes, symptoms }) {
    const payload = await encryptPayload({ volume, moodId, notes, symptoms });
    await db.MenstrualLog.put({ date, isBleeding: !!isBleeding, payload });
    await backfillGapDays(date, !!isBleeding);
  }

  async function getMenstrualLog(date) {
    const row = await db.MenstrualLog.get(date);
    if (!row) return null;
    const payload = await decryptPayload(row.payload);
    return { date: row.date, isBleeding: row.isBleeding, ...payload };
  }

  /** Range query stays plaintext (date, isBleeding) — no decryption needed for the list itself. */
  async function getMenstrualLogsInRange(startDate, endDate) {
    const rows = await db.MenstrualLog.where("date").between(startDate, endDate, true, true).toArray();
    return Promise.all(
      rows.map(async (row) => ({ date: row.date, isBleeding: row.isBleeding, ...(await decryptPayload(row.payload)) }))
    );
  }

  async function getAllMenstrualLogs() {
    const rows = await db.MenstrualLog.orderBy("date").toArray();
    return Promise.all(
      rows.map(async (row) => ({ date: row.date, isBleeding: row.isBleeding, ...(await decryptPayload(row.payload)) }))
    );
  }

  // ---------------- PregnancyLog ----------------

  async function savePregnancyLog(date, gestationalWeek, { maternalWeight, nutritionMet, symptoms }) {
    const payload = await encryptPayload({ maternalWeight, nutritionMet, symptoms });
    await db.PregnancyLog.put({ date, gestationalWeek, payload });
  }

  async function getPregnancyLog(date) {
    const row = await db.PregnancyLog.get(date);
    if (!row) return null;
    const payload = await decryptPayload(row.payload);
    return { date: row.date, gestationalWeek: row.gestationalWeek, ...payload };
  }

  async function getAllPregnancyLogs() {
    const rows = await db.PregnancyLog.orderBy("date").toArray();
    return Promise.all(
      rows.map(async (row) => ({ date: row.date, gestationalWeek: row.gestationalWeek, ...(await decryptPayload(row.payload)) }))
    );
  }

  // ---------------- Full reset ----------------

  /** Permanently deletes the entire local database (all logs, config, and the vault itself). */
  async function eraseAllData() {
    clearActiveKey();
    await db.delete();
  }

  // ---------------- Storage quota ----------------

  async function estimateStorage() {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    return navigator.storage.estimate();
  }

  async function requestPersistence() {
    if (!navigator.storage || !navigator.storage.persist) return false;
    return navigator.storage.persist();
  }

  return {
    db,
    hasActiveKey, clearActiveKey,
    isInitialized, setupVault, unlockVault,
    getMode, setMode, getLMP, setLMP, endPregnancy,
    saveMenstrualLog, getMenstrualLog, getMenstrualLogsInRange, getAllMenstrualLogs,
    savePregnancyLog, getPregnancyLog, getAllPregnancyLogs,
    estimateStorage, requestPersistence,
    eraseAllData,
  };
})();
