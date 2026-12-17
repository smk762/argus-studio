import { describe, expect, it } from "vitest";

import {
  QUARRY_TOKEN_KEY,
  QuarryTokenRequired,
  forgetQuarryToken,
  quarryAuthHeaders,
  readQuarryToken,
  saveQuarryToken,
  type TokenStore,
} from "@/lib/quarryToken";

function memoryStore(): TokenStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const throwing: TokenStore = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

describe("quarry service token", () => {
  it("is kept trimmed and read back", () => {
    const store = memoryStore();
    saveQuarryToken("  abc123  ", store);
    expect(store.data.get(QUARRY_TOKEN_KEY)).toBe("abc123");
    expect(readQuarryToken(store)).toBe("abc123");
  });

  it("reads as none when nothing, or only whitespace, is kept", () => {
    const store = memoryStore();
    expect(readQuarryToken(store)).toBeNull();
    store.data.set(QUARRY_TOKEN_KEY, "   ");
    expect(readQuarryToken(store)).toBeNull();
  });

  it("forgets the stored token when a blank one is saved", () => {
    const store = memoryStore();
    saveQuarryToken("abc", store);
    saveQuarryToken("  ", store);
    expect(store.data.has(QUARRY_TOKEN_KEY)).toBe(false);
  });

  it("is forgotten on request", () => {
    const store = memoryStore();
    saveQuarryToken("abc", store);
    forgetQuarryToken(store);
    expect(readQuarryToken(store)).toBeNull();
  });

  it("survives storage that refuses access, or none at all", () => {
    expect(readQuarryToken(throwing)).toBeNull();
    expect(() => saveQuarryToken("abc", throwing)).not.toThrow();
    expect(() => forgetQuarryToken(throwing)).not.toThrow();
    expect(readQuarryToken(null)).toBeNull();
  });

  it("becomes a bearer header only when there is one", () => {
    expect(quarryAuthHeaders("abc")).toEqual({ Authorization: "Bearer abc" });
    expect(quarryAuthHeaders(null)).toEqual({});
  });

  it("says whether a sent token was refused or none was kept", () => {
    expect(new QuarryTokenRequired(true).rejected).toBe(true);
    expect(new QuarryTokenRequired(true).message).toMatch(/refused/);
    expect(new QuarryTokenRequired(false).message).toMatch(/ARGUS_QUARRY_API_TOKEN/);
  });
});
