import { AuthError, create1017Key, type User } from "./1017k.js";
import type { AppContext, AuthContext, Bindings } from "./api-context";
import { AppError } from "./app-error";
import { createId, isoNow } from "./entity-utils";
import { effectivePassportPermissions, isPassportRole, requiredPassportPermissions } from "./passport-permissions";
import { ALL_TOKEN_SCOPES } from "./request-auth";
import type { DatabaseAdapter } from "./storage-contract";
import { createPersonalWorkspaceStatements } from "./workspace-provisioning";

export const passportEnabled = (env: Bindings) => Boolean(env.APP_ID || env.AUTH || env.APP_ORIGIN || env.AUTH_ORIGIN || env.APP_SECRET || env.TX_SECRET);

export const passport = (env: Bindings) => {
  if (!env.AUTH) throw new AuthError("invalid_client");
  return create1017Key({
    AUTH: env.AUTH,
    APP_ID: env.APP_ID ?? "",
    APP_ORIGIN: env.APP_ORIGIN ?? "",
    AUTH_ORIGIN: env.AUTH_ORIGIN ?? "",
    APP_SECRET: env.APP_SECRET ?? "",
    TX_SECRET: env.TX_SECRET ?? "",
  });
};

type LinkedIdentity = { id: string; workspace_id: string | null; is_disabled: number };

const getLinkedIdentity = (db: DatabaseAdapter, subjectId: string) => db.prepare(
  `SELECT u.id, wm.workspace_id, u.is_disabled FROM passport_identities p
   JOIN users u ON u.id = p.user_id
   LEFT JOIN workspace_members wm ON wm.user_id = u.id
   WHERE p.subject_id = ?`,
).bind(subjectId).first<LinkedIdentity>();

const usernameExists = (db: DatabaseAdapter, username: string) => db.prepare(
  "SELECT id FROM users WHERE username = ?",
).bind(username).first<{ id: string }>();

const resolveIdentity = async (context: AppContext, user: User): Promise<LinkedIdentity> => {
  const db = context.env.storage.db;
  const linked = await getLinkedIdentity(db, user.id);
  if (linked) return linked;

  // New, explicitly authorized users receive an isolated workspace. A name
  // collision with an old account requires an operator-verified ID mapping.
  if (await usernameExists(db, user.username)) {
    const concurrent = await getLinkedIdentity(db, user.id);
    if (concurrent) return concurrent;
    throw new AuthError("forbidden");
  }
  const userId = createId("usr");
  const workspaceId = createId("ws");
  const now = isoNow();
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO users (id, username, password_hash, display_name, created_at, updated_at)
         VALUES (?, ?, '', ?, ?, ?)`,
      ).bind(userId, user.username, user.displayName, now, now),
      ...createPersonalWorkspaceStatements(db, userId, workspaceId, user.username, now, context.req.header("accept-language")),
      db.prepare("INSERT INTO passport_identities (subject_id, user_id) VALUES (?, ?)").bind(user.id, userId),
    ]);
  } catch (error) {
    // Two first requests may race. The stable ID and username unique indexes
    // make the failed batch atomic; reuse a concurrently established mapping.
    const concurrent = await getLinkedIdentity(db, user.id);
    if (concurrent) return concurrent;
    if (await usernameExists(db, user.username)) {
      const concurrent = await getLinkedIdentity(db, user.id);
      if (concurrent) return concurrent;
      throw new AuthError("forbidden");
    }
    throw error;
  }
  return { id: userId, workspace_id: workspaceId, is_disabled: 0 };
};

export const passportSession = async (context: AppContext): Promise<AuthContext | null> => {
  const request = context.req.raw;
  if (new URL(request.url).origin !== context.env.APP_ORIGIN) return null;
  try {
    const key = passport(context.env);
    const user = await key.getUser(request);
    if (!user) return null;
    if (!isPassportRole(user.role)) throw new AuthError("forbidden");

    const permissions = effectivePassportPermissions(user.role, user.permissions);
    let pathname: string;
    try { pathname = decodeURIComponent(context.req.path); } catch { throw new AuthError("invalid_request"); }
    const required = requiredPassportPermissions(pathname, request.method);
    const missing = required.filter((permission) => !permissions.includes(permission));
    if (missing.length) throw new AppError("forbidden", `Missing 1017K permission: ${missing.join(", ")}`, 403);

    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !(await key.verifyCsrf(request))) {
      throw new AuthError("forbidden");
    }

    const row = await resolveIdentity(context, user);
    if (row.is_disabled || !row.workspace_id) throw new AuthError("forbidden");

    const scopes = ALL_TOKEN_SCOPES.filter((scope) => scope.startsWith("read:") || permissions.includes("workspace.write"));
    return {
      kind: "user", actorType: "user", actorId: row.id,
      username: user.username, displayName: user.displayName,
      scopes, workspaceId: row.workspace_id,
      passportPermissions: permissions,
      role: permissions.includes("instance.manage") ? "owner" : "member",
    };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.status === 401) return null;
      throw new AppError(error.code, "1017K authentication or authorization failed.", error.status);
    }
    throw error;
  }
};
