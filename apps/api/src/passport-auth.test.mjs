import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { globSync, readFileSync } from "node:fs";
import { Hono } from "hono";
import { authenticateRequest, verifyLogin } from "./auth-service.ts";
import { createSelfHostedStorageAdapter } from "./self-hosted-storage-adapter.ts";
import { hashPassword } from "./auth-crypto.ts";
import { sha256 } from "./hash-utils.ts";
import { passport } from "./passport-auth.ts";

test("existing workspaces retain their identities and old human sessions cannot bypass 1017K", async () => {
  const sqlite = new Database(":memory:");
  try {
    for (const file of globSync("migrations/*.sql").sort().filter((file) => !file.includes("0060_"))) {
      sqlite.exec(readFileSync(file, "utf8"));
    }
    const hash = await hashPassword("old-password");
    sqlite.query("INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)").run("legacy-owner", "old-name", hash);
    sqlite.query("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)").run("ws_default", "legacy-owner", "owner");
    sqlite.query("INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
      .run("old-session", "legacy-owner", await sha256("old-token"), new Date(Date.now() + 86400000).toISOString());
    const oldEnv = { storage: createSelfHostedStorageAdapter(sqlite, "/tmp/edgeever-passport-test") };
    const app = new Hono();
    app.all("/test", async (c) => c.json(await authenticateRequest(c, false)));
    app.onError((error, c) => c.json({ code: error.code }, error.status ?? 500));
    const url = "https://notes.example.test/test";
    const old = await app.request(url, { headers: { Cookie: "edgeever_session=old-token" } }, oldEnv);
    expect(await old.json()).toMatchObject({ actorId: "legacy-owner", workspaceId: "ws_default", role: "owner" });
    sqlite.exec(readFileSync("migrations/0060_1017k_identity.sql", "utf8"));
    sqlite.query("INSERT INTO passport_identities VALUES (?, ?)").run("stable-subject", "legacy-owner");
    let current = { id: "stable-subject", appId: "edgeever", username: "new-name", displayName: "Owner", avatar: null, role: "admin", permissions: [], sessionExpiresAt: Math.floor(Date.now()/1000)+3600 };
    const env = { ...oldEnv, APP_ID: "edgeever", APP_ORIGIN: "https://notes.example.test", AUTH_ORIGIN: "https://key.example.test", APP_SECRET: "A".repeat(43), TX_SECRET: "B".repeat(43), AUTH: { verifySession: async () => ({ ok: true, data: { user: current } }) } };
    const oldCookie = await app.request(url, { headers: { Cookie: "edgeever_session=old-token" } }, env);
    expect(await oldCookie.json()).toBeNull();
    const oldBearer = await app.request(url, { headers: { Authorization: "Bearer old-token" } }, env);
    expect(await oldBearer.json()).toBeNull();
    expect(await verifyLogin(env, "old-name", "old-password")).toBeNull();
    const cookie = { Cookie: "__Host-1017s=" + "C".repeat(43) };
    const response = await app.request(url, { headers: cookie }, env);
    expect(await response.json()).toMatchObject({ actorId: "legacy-owner", workspaceId: "ws_default", role: "owner", username: "new-name" });
    const csrf = await passport(env).getCsrfToken(new Request(url, { headers: cookie }));
    expect((await app.request(url, { method: "POST", headers: cookie }, env)).status).toBe(403);
    const write = await app.request(url, { method: "POST", headers: { ...cookie, Origin: env.APP_ORIGIN, "X-CSRF-Token": csrf } }, env);
    expect(write.status).toBe(200);
    current = { ...current, role: "member" };
    const member = await app.request(url, { headers: cookie }, env);
    expect(await member.json()).toMatchObject({ role: "member" });
    current = { ...current, id: "unknown-subject", username: "old-name", role: "admin" };
    expect((await app.request(url, { headers: cookie }, env)).status).toBe(403);
    expect(sqlite.query("SELECT user_id FROM passport_identities").get()).toEqual({ user_id: "legacy-owner" });
  } finally { sqlite.close(); }
});
