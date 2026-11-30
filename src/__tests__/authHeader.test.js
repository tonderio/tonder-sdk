import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  coreHeaders,
  fetchCoreBusinessConfig,
  fetchCoreTransaction,
  processCorePayment,
} from "../data/coreApi";
import { fetchCustomerAPMs, fetchSafetyPayBanks } from "../data/apmApi";
import { getVaultToken } from "../data/skyflowApi";
import { registerOrFetchCustomer } from "../data/customerApi";
import { createOrder, createPayment } from "../data/checkoutApi";
import { fetchCustomerCards } from "../data/cardApi";
import { CORE_HOST, jsonResponse } from "./fixtures";

const PK_KEY = "pk_test_123";
const V1_KEY = "v1-api-key";
const MONOLITH = "https://stage.tonder.io";

let headersSeen;

beforeEach(() => {
  headersSeen = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options = {}) => {
      headersSeen.push(options.headers);
      return jsonResponse({ token: "vault", core_payments_enabled: true, items: [] }, 201);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const coreCalls = key => [
  () => fetchCoreBusinessConfig(CORE_HOST, key),
  () => processCorePayment({}, CORE_HOST, key, {}, "req-1"),
  () => fetchCoreTransaction(`${CORE_HOST}/transactions/v1/abc`, key),
  () => fetchCustomerAPMs(CORE_HOST, key),
  () => fetchSafetyPayBanks(CORE_HOST, key),
  () => getVaultToken(CORE_HOST, key),
  () => registerOrFetchCustomer(CORE_HOST, key, { email: "a@b.co" }, null, true),
];

describe("Authorization header of the core calls", () => {
  it("sends Bearer with a pk_ key on every core call", async () => {
    for (const call of coreCalls(PK_KEY)) await call().catch(() => {});

    expect(headersSeen).toHaveLength(coreCalls(PK_KEY).length);
    headersSeen.forEach(headers => {
      expect(headers.Authorization).toBe(`Bearer ${PK_KEY}`);
      expect(headers["X-App-Origin"]).toBe("sdk/web-legacy");
    });
  });

  it("keeps Token with a v1 key on every core call", async () => {
    for (const call of coreCalls(V1_KEY)) await call().catch(() => {});

    expect(headersSeen).toHaveLength(coreCalls(V1_KEY).length);
    headersSeen.forEach(headers => expect(headers.Authorization).toBe(`Token ${V1_KEY}`));
  });

  it("builds the telemetry credential from the same rule", () => {
    expect(coreHeaders(PK_KEY).Authorization).toBe(`Bearer ${PK_KEY}`);
    expect(coreHeaders(V1_KEY).Authorization).toBe(`Token ${V1_KEY}`);
  });

  it("treats only the pk_ prefix as a v2 key", () => {
    expect(coreHeaders("PK_upper").Authorization).toBe("Token PK_upper");
    expect(coreHeaders("sk_secret").Authorization).toBe("Token sk_secret");
    expect(coreHeaders("xpk_1").Authorization).toBe("Token xpk_1");
  });
});

describe("Authorization header of the monolith calls", () => {
  it("keeps Token with a pk_ key", async () => {
    await registerOrFetchCustomer(MONOLITH, PK_KEY, { email: "a@b.co" }).catch(() => {});
    await createOrder({}, MONOLITH, PK_KEY, {}).catch(() => {});
    await createPayment({}, MONOLITH, PK_KEY, { business_pk: 1 }).catch(() => {});

    expect(headersSeen).toHaveLength(3);
    headersSeen.forEach(headers => expect(headers.Authorization).toBe(`Token ${PK_KEY}`));
  });
});

describe("Secure-token routes", () => {
  it("send Bearer secure token and User-Token whatever the API key", async () => {
    await fetchCustomerCards({}, CORE_HOST, "customer-token", "secure-token", 1, null, true);

    expect(headersSeen[0].Authorization).toBe("Bearer secure-token");
    expect(headersSeen[0]["User-Token"]).toBe("customer-token");
  });
});
