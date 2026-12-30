import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, getAccessToken, saveTokens } from "../src/lib/api";
import { json } from "./helpers";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("API client", () => {
  it("refreshes an expired session once, even for parallel requests", async () => {
    saveTokens("old", "refresh-1");
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith("/auth/refresh")) return json({ access_token: "new", refresh_token: "refresh-2" });
      return (init.headers as Record<string, string>).Authorization === "Bearer new" ? json({ ok: true }) : json({ detail: "expired" }, 401);
    });
    expect(await Promise.all([api.get("/orders"), api.get("/cart")])).toEqual([{ ok: true }, { ok: true }]);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"))).toHaveLength(1);
    expect(getAccessToken()).toBe("new");
  });

  it("signs out and tells the app when the session cannot be refreshed", async () => {
    saveTokens("old", "used");
    fetchMock.mockImplementation(async () => json({ detail: "Please sign in again" }, 401));
    const signedOut = vi.fn();
    window.addEventListener("luxora:signed-out", signedOut);
    await expect(api.get("/orders")).rejects.toThrow("Please sign in again");
    expect(getAccessToken()).toBeNull();
    expect(signedOut).toHaveBeenCalledOnce();
  });

  it("turns validation and network errors into readable messages", async () => {
    fetchMock.mockResolvedValueOnce(json({ detail: [{ loc: ["body", "postal_code"], msg: "Value error, must be six digits" }] }, 422));
    await expect(api.post("/users/addresses", {})).rejects.toThrow("Postal code: must be six digits");
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(api.get("/catalog/products")).rejects.toThrow("can't reach the store");
  });
});
