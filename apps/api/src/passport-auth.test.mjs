import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { globSync, readFileSync } from "node:fs";
import { Hono } from "hono";
import { authenticateRequest, verifyLogin } from "./auth-service.ts";
import { createSelfHostedStorageAdapter } from "./self-hosted-storage-adapter.ts";
import { hashPassword } from "./auth-crypto.ts";
import { sha256 } from "./hash-utils.ts";
import { passport } from "./passport-auth.ts";
import { hasScopes } from "./request-auth.ts";
import { canAccessPassportPath, resolvePassportPermission } from "./passport-permissions.ts";
import { fetchEdgeEverApp } from "./index.ts";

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
    let current = { id: "stable-subject", appId: "edgeever", username: "new-name", displayName: "Owner", avatar: null, role: "admin", permissions: ["admin"], sessionExpiresAt: Math.floor(Date.now()/1000)+3600 };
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
    current = { ...current, role: "user", permissions: ["user", "admin"] };
    const member = await app.request(url, { headers: cookie }, env);
    expect(await member.json()).toMatchObject({ role: "member" });
    current = { ...current, id: "unknown-subject", username: "old-name", role: "admin" };
    expect((await app.request(url, { headers: cookie }, env)).status).toBe(403);
    expect(sqlite.query("SELECT user_id FROM passport_identities").get()).toEqual({ user_id: "legacy-owner" });
  } finally { sqlite.close(); }
});

test("the three passport roles require the matching grant and guests never provision workspaces", async () => {
  const sqlite = new Database(":memory:");
  try {
    for (const file of globSync("migrations/*.sql").sort()) sqlite.exec(readFileSync(file, "utf8"));
    const legacyNotebookCount = sqlite.query("SELECT COUNT(*) n FROM notebooks WHERE workspace_id='ws_default'").get().n;
    let current = { id: "new-subject", appId: "edgeever", username: "new-user", displayName: "New user", avatar: null, role: "guest", permissions: ["guest"], sessionExpiresAt: Math.floor(Date.now()/1000)+3600 };
    const origin = "https://notes.example.test";
    const env = { storage: createSelfHostedStorageAdapter(sqlite, "/tmp/edgeever-passport-roles-test"), APP_ID: "edgeever", APP_ORIGIN: origin, AUTH_ORIGIN: "https://key.example.test", APP_SECRET: "A".repeat(43), TX_SECRET: "B".repeat(43), AUTH: { verifySession: async () => ({ ok: true, data: { user: current } }) } };
    const app = new Hono();
    app.all("*", async (c) => c.json(await authenticateRequest(c, false)));
    app.onError((error, c) => c.json({ code: error.code, message: error.message }, error.status ?? 500));
    const cookie = { Cookie: "__Host-1017s=" + "C".repeat(43) };
    const csrf = await passport(env).getCsrfToken(new Request(origin + "/api/v1/notebooks", { headers: cookie }));
    const request = (url, method = "GET") => app.request(origin + url, { method, headers: { ...cookie, Origin: origin, "X-CSRF-Token": csrf } }, env);
    for (const url of ["/api/v1/auth/session","/api/v1/notebooks","/api/v1/ai/settings","/api/v1/api-tokens","/mcp"]) {
      const response = await request(url);
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe("passport_guest");
    }
    expect(sqlite.query("SELECT COUNT(*) n FROM users").get().n).toBe(0);
    expect(sqlite.query("SELECT COUNT(*) n FROM passport_identities").get().n).toBe(0);
    current = { ...current, role: "user", permissions: ["admin"] };
    expect((await request("/api/v1/notebooks")).status).toBe(403);
    current = { ...current, permissions: ["user", "admin"] };
    const results = await Promise.all([request("/api/v1/auth/session"), request("/api/v1/notebooks")]);
    const [first, second] = await Promise.all(results.map((response) => response.json()));
    expect(first.actorId).toBe(second.actorId);
    expect(first.workspaceId).toBe(second.workspaceId);
    expect(first.workspaceId).not.toBe("ws_default");
    expect(first.role).toBe("member");
    expect(first.passportPermissions).toEqual(["user"]);
    expect(sqlite.query("SELECT COUNT(*) n FROM users").get().n).toBe(1);
    expect(sqlite.query("SELECT COUNT(*) n FROM workspace_members WHERE workspace_id='ws_default'").get().n).toBe(0);
    expect(sqlite.query("SELECT COUNT(*) n FROM notebooks WHERE workspace_id='ws_default'").get().n).toBe(legacyNotebookCount);
    expect(sqlite.query("SELECT COUNT(*) n FROM notebooks WHERE workspace_id=?").get(first.workspaceId).n).toBe(5);
    expect(hasScopes(first, ["read:memos", "write:memos"])).toBe(true);
    for (const url of ["/api/v1/ai/settings","/api/v1/api-tokens","/api/v1/exports/markdown","/api/v1/workspace-extensions","/api/v1/memos/x/share"]) {
      expect((await request(url)).status).toBe(200);
    }
    expect((await request("/mcp", "POST")).status).toBe(200);
    expect((await request("/api/v1/memos", "POST")).status).toBe(200);
    expect((await request("/api/v1/instance/object-storage")).status).toBe(403);
    expect((await request("/api/v1/users")).status).toBe(403);
    current = { ...current, role: "admin", permissions: ["user"] };
    expect((await request("/api/v1/instance/object-storage")).status).toBe(403);
    current = { ...current, permissions: ["admin"] };
    const admin = await (await request("/api/v1/instance/object-storage")).json();
    expect(admin).toMatchObject({ role: "owner", workspaceId: first.workspaceId, passportPermissions: ["admin"] });
    expect(sqlite.query("SELECT role FROM workspace_members WHERE user_id=?").get(first.actorId)).toEqual({ role: "member" });
    current = { ...current, role: "guest", permissions: ["guest"] };
    expect((await request("/api/v1/notebooks")).status).toBe(403);
    expect(sqlite.query("SELECT COUNT(*) n FROM workspaces WHERE id=?").get(first.workspaceId).n).toBe(1);
    current = { ...current, id: "different-subject", role: "user", permissions: ["user"] };
    expect((await request("/api/v1/auth/session")).status).toBe(403);
    expect(sqlite.query("SELECT COUNT(*) n FROM users").get().n).toBe(1);
  } finally { sqlite.close(); }
});

test("only the matching three roles authorize access", () => {
  expect(resolvePassportPermission("admin", ["admin", "workspace.read"])).toBe("admin");
  expect(resolvePassportPermission("user", ["admin", "user"])).toBe("user");
  expect(resolvePassportPermission("guest", ["guest"])).toBe("guest");
  expect(resolvePassportPermission("user", ["admin"])).toBeNull();
  expect(resolvePassportPermission("admin", ["user"])).toBeNull();
  expect(resolvePassportPermission("user", [])).toBeNull();
  expect(resolvePassportPermission("member", ["user"])).toBeNull();
  expect(canAccessPassportPath("guest", "/api/v1/notebooks")).toBe(false);
  expect(canAccessPassportPath("user", "/api/v1/memos")).toBe(true);
  expect(canAccessPassportPath("user", "/api/v1/instance/object-storage")).toBe(false);
  expect(canAccessPassportPath("admin", "/api/v1/instance/object-storage")).toBe(true);
});

test("real application guest sessions are public-only and user accounts keep their own workspaces", async () => {
  const sqlite = new Database(":memory:");
  try {
    for (const file of globSync("migrations/*.sql").sort()) sqlite.exec(readFileSync(file, "utf8"));
    let current = { id: "route-subject", appId: "edgeever", username: "route-user", displayName: "Route User", avatar: null, role: "guest", permissions: ["guest"], sessionExpiresAt: Math.floor(Date.now()/1000)+3600 };
    const origin = "https://notes.example.test";
    const env = { storage: createSelfHostedStorageAdapter(sqlite, "/tmp/edgeever-passport-route-test"), APP_ID: "edgeever", APP_ORIGIN: origin, AUTH_ORIGIN: "https://key.example.test", APP_SECRET: "A".repeat(43), TX_SECRET: "B".repeat(43), AUTH: { verifySession: async () => ({ ok: true, data: { user: current } }) } };
    const cookie = { Cookie: "__Host-1017s=" + "C".repeat(43) };
    const csrf = await passport(env).getCsrfToken(new Request(origin + "/api/v1/notebooks", { headers: cookie }));
    const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };
    const request = (url, method = "GET", body, guestCookie = cookie) => fetchEdgeEverApp(new Request(origin + url, { method, headers: { ...guestCookie, Origin: origin, "X-CSRF-Token": csrf, "Content-Type": "application/json" }, ...(body ? {body: JSON.stringify(body)} : {}) }), env, ctx);
    const guest = await request("/api/v1/auth/session");
    expect(guest.status).toBe(200);
    expect(await guest.json()).toMatchObject({ authenticated: false, guest: true, user: null });
    expect((await request("/api/v1/notebooks")).status).toBe(403);
    expect((await request("/api/v1/notebooks", "POST", { name: "Rejected" })).status).toBe(403);
    expect(sqlite.query("SELECT COUNT(*) n FROM users").get().n).toBe(0);
    expect(sqlite.query("SELECT COUNT(*) n FROM passport_identities").get().n).toBe(0);
    // Guests receive the same public-route results as anonymous visitors.
    const publicShare = "/api/public/shares/unknown-token";
    expect((await request(publicShare)).status).toBe((await request(publicShare, "GET", undefined, {})).status);
    const me = await request("/auth/me");
    expect(await me.json()).toMatchObject({ ok: true, data: { user: { role: "guest", permissions: ["guest"] } } });
    current = { ...current, role: "user", permissions: ["user"] };
    const login = await request("/api/v1/auth/session");
    const session = await login.json();
    expect(session).toMatchObject({ authenticated: true, user: { role: "member", passportPermissions: ["user"] } });
    const workspaceId = sqlite.query("SELECT workspace_id FROM workspace_members WHERE user_id=?").get(session.user.id).workspace_id;
    expect(workspaceId).not.toBe("ws_default");
    expect((await request("/api/v1/notebooks")).status).toBe(200);
    expect((await request("/api/v1/users")).status).toBe(403);
    expect((await request("/api/v1/instance/object-storage")).status).toBe(403);
    expect((await request("/api/v1/ai/settings")).status).toBe(200);
    expect((await request("/api/v1/notebooks", "POST", { name: "User-only note book" })).status).toBe(201);
    expect(sqlite.query("SELECT workspace_id FROM notebooks WHERE name=?").get("User-only note book")).toEqual({ workspace_id: workspaceId });
    current = { ...current, role: "guest", permissions: ["guest"] };
    expect(await (await request("/api/v1/auth/session")).json()).toMatchObject({ guest: true, authenticated: false, user: null });
    expect((await request("/api/v1/notebooks")).status).toBe(403);
    expect(sqlite.query("SELECT workspace_id FROM notebooks WHERE name=?").get("User-only note book")).toEqual({ workspace_id: workspaceId });
    current = { ...current, role: "admin", permissions: ["admin"] };
    expect((await request("/api/v1/users")).status).toBe(200);
    expect((await request("/api/v1/instance/object-storage")).status).toBe(200);
    expect((await (await request("/api/v1/auth/session")).json()).user).toMatchObject({ id: session.user.id, role: "owner", passportPermissions: ["admin"] });
  } finally { sqlite.close(); }
});
