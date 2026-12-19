const storageKey = "lotus.checkout.attempt.v1";
const uuidSchemaPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createUuid() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10).join(""),
  ].join("-");
}

export function getCheckoutAttemptKey() {
  try {
    const stored = window.sessionStorage.getItem(storageKey);
    if (stored && uuidSchemaPattern.test(stored)) {
      return stored;
    }
  } catch (error) {
    console.error("Unable to read checkout attempt key", error);
  }

  return rotateCheckoutAttemptKey();
}

export function rotateCheckoutAttemptKey() {
  const key = createUuid();
  try {
    window.sessionStorage.setItem(storageKey, key);
  } catch (error) {
    console.error("Unable to persist checkout attempt key", error);
  }
  return key;
}

export function clearCheckoutAttemptKey() {
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch (error) {
    console.error("Unable to clear checkout attempt key", error);
  }
}
