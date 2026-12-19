import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Password hashing using Argon2id via Node.js built-in `crypto` module.
 *
 * Argon2id is the recommended variant for password hashing, providing
 * resistance against both GPU and side-channel attacks.
 *
 * Node.js >= 22.12 provides `crypto.argon2Sync` natively. No external
 * dependency (e.g., bcrypt) is required.
 *
 * The `argon2Sync` API used here is the Node.js native form:
 *   crypto.argon2Sync(algorithm, { message, salt, nonce, passes, memory, parallelism, type, tagLength })
 */

const ARGON2ID_TYPE = 2;

const DEFAULT_PARAMS = {
  passes: 3,        // Number of iterations (time cost)
  memory: 64 * 1024, // Memory cost in KiB (64 MiB)
  parallelism: 4,   // Degree of parallelism
  tagLength: 32,    // Hash length in bytes
};

/**
 * Generate a cryptographically secure random salt.
 *
 * @param {number} [length=16] - Salt length in bytes
 * @returns {Buffer} Random salt buffer
 */
export function generateSalt(length = 16) {
  return randomBytes(length);
}

/**
 * Generate a cryptographically secure random nonce for Argon2.
 * Argon2 requires a nonce of at least 8 bytes.
 *
 * @param {number} [length=16] - Nonce length in bytes
 * @returns {Buffer} Random nonce buffer
 */
export function generateNonce(length = 16) {
  return randomBytes(length);
}

/**
 * Hash a password using Argon2id.
 *
 * @param {string} password - Plaintext password
 * @param {object} [options] - Argon2id parameters
 * @returns {Promise<string>} Encoded hash string in PHC format:
 *   $argon2id$v=19$m=<memory>,t=<passes>,p=<parallelism>$<salt>$<hash>
 */
export async function hashPassword(password, options = {}) {
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("Password must be a non-empty string.");
  }

  const {
    passes = DEFAULT_PARAMS.passes,
    memory = DEFAULT_PARAMS.memory,
    parallelism = DEFAULT_PARAMS.parallelism,
    tagLength = DEFAULT_PARAMS.tagLength,
  } = options;

  const salt = generateSalt();
  const nonce = generateNonce();

  const hashBuffer = await new Promise((resolve, reject) => {
    try {
      const result = require("node:crypto").argon2Sync("argon2id", {
        message: password,
        salt,
        nonce,
        passes,
        memory,
        parallelism,
        type: ARGON2ID_TYPE,
        tagLength,
      });
      resolve(result);
    } catch (error) {
      reject(new Error(`Password hashing failed: ${error.message}`));
    }
  });

  const hashBase64 = hashBuffer.toString("base64");
  const saltBase64 = salt.toString("base64");

  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${saltBase64}$${hashBase64}`;
}

/**
 * Verify a plaintext password against an Argon2id hash.
 *
 * @param {string} password - Plaintext password
 * @param {string} hash - Encoded hash string (PHC format)
 * @returns {Promise<boolean>} True if password matches
 * @throws {Error} If hash format is invalid
 */
export async function verifyPassword(password, hash) {
  if (typeof password !== "string" || typeof hash !== "string") {
    throw new Error("Password and hash must be strings.");
  }

  const parts = hash.split("$");
  if (parts.length !== 6 || parts[0] !== "" || parts[1] !== "argon2id") {
    throw new Error("Invalid hash format.");
  }

  const version = parts[2];
  if (version !== "v=19") {
    throw new Error(`Unsupported hash version: ${version}`);
  }

  const params = {};
  for (const param of parts[3].split(",")) {
    const [key, value] = param.split("=");
    if (key && value !== undefined) {
      params[key] = Number(value);
    }
  }

  const requiredParams = ["m", "t", "p"];
  for (const p of requiredParams) {
    if (!(p in params) || !Number.isFinite(params[p])) {
      throw new Error(`Missing or invalid Argon2 parameter: ${p}`);
    }
  }

  let salt;
  let expectedHash;
  try {
    salt = Buffer.from(parts[4], "base64");
    expectedHash = Buffer.from(parts[5], "base64");
  } catch {
    throw new Error("Invalid hash encoding.");
  }

  const nonce = generateNonce();

  const computedHash = await new Promise((resolve, reject) => {
    try {
      const result = require("node:crypto").argon2Sync("argon2id", {
        message: password,
        salt,
        nonce,
        passes: params.t,
        memory: params.m,
        parallelism: params.p,
        type: ARGON2ID_TYPE,
        tagLength: expectedHash.length,
      });
      resolve(result);
    } catch (error) {
      reject(new Error(`Password verification failed: ${error.message}`));
    }
  });

  if (computedHash.length !== expectedHash.length) {
    return false;
  }

  return timingSafeEqual(computedHash, expectedHash);
}

/**
 * Generate a cryptographically secure random token.
 *
 * @param {number} [length=32] - Token length in bytes
 * @returns {string} Base64url-encoded token string
 */
export function generateToken(length = 32) {
  return randomBytes(length).toString("base64url");
}

/**
 * Create an HMAC-style signature for a value using the session secret.
 * Uses SHA-256 hash of secret:value to derive a deterministic signature.
 *
 * @param {string} secret - Signing secret
 * @param {string} value - Value to sign
 * @returns {string} Hex-encoded signature
 */
export function signValue(secret, value) {
  return createHash("sha256")
    .update(`${secret}:${value}`)
    .digest("hex");
}

/**
 * Constant-time comparison to prevent timing attacks.
 *
 * @param {string | Buffer} a - First value
 * @param {string | Buffer} b - Second value
 * @returns {boolean} True if values are equal
 */
export function safeCompare(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
