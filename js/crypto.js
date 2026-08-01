/**
 * crypto.js
 * -----------------------------------------------------------------------
 * Client-side cryptographic layer. Nothing here ever touches the network.
 *
 *  - PBKDF2-SHA256 (200,000 iterations) stretches the user's password into
 *    a 256-bit AES-GCM key.
 *  - The derived key lives only in this tab's JS memory (a non-extractable
 *    CryptoKey) and is discarded when the session ends or the tab closes.
 *  - Every encrypted field gets its own random 96-bit IV, per Web Crypto
 *    API / AES-GCM best practice.
 * -----------------------------------------------------------------------
 */

const Vault = (() => {
  const PBKDF2_ITERATIONS = 200000;

  function bufToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBuf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function randomSalt(bytes = 16) {
    return crypto.getRandomValues(new Uint8Array(bytes));
  }

  /**
   * Derive a non-extractable AES-256-GCM CryptoKey from a password + salt.
   * @param {string} password
   * @param {Uint8Array} salt
   * @returns {Promise<CryptoKey>}
   */
  async function deriveKey(password, salt) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      "raw",
      enc.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256",
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false, // non-extractable — the raw key material can never be read back out
      ["encrypt", "decrypt"]
    );
  }

  /**
   * Encrypt an arbitrary JSON-serializable value.
   * @returns {Promise<{iv: string, data: string}>} base64-encoded IV + ciphertext
   */
  async function encryptValue(key, value) {
    const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV, fresh per record
    const enc = new TextEncoder();
    const plaintext = enc.encode(JSON.stringify(value));
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
    return { iv: bufToBase64(iv), data: bufToBase64(ciphertext) };
  }

  /**
   * Decrypt a payload produced by encryptValue(). Throws if the auth tag
   * doesn't validate (wrong key, or the ciphertext was tampered with).
   */
  async function decryptValue(key, payload) {
    const iv = new Uint8Array(base64ToBuf(payload.iv));
    const ciphertext = base64ToBuf(payload.data);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const dec = new TextDecoder();
    return JSON.parse(dec.decode(plainBuf));
  }

  return {
    PBKDF2_ITERATIONS,
    randomSalt,
    deriveKey,
    encryptValue,
    decryptValue,
    bufToBase64,
    base64ToBuf,
  };
})();
