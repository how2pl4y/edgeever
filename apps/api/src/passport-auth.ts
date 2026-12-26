import { AuthError, create1017Key } from "./1017k.js";
import type { AppContext, AuthContext, Bindings } from "./api-context";
import { AppError } from "./app-error";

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

export const passportSession = async (context: AppContext): Promise<AuthContext | null> => {
  const request = context.req.raw;
  if (new URL(request.url).origin !== context.env.APP_ORIGIN) return null;
  try {
    const key = passport(context.env);
    const user = await key.getUser(request);
    if (!user) return null;
    if (user.role !== "admin" && user.role !== "member") {
      throw new AuthError("forbidden");
    }
    const row = await context.env.storage.db.prepare(
      `SELECT u.id, wm.workspace_id, wm.role FROM passport_identities p
       JOIN users u ON u.id = p.user_id
       JOIN workspace_members wm ON wm.user_id = u.id
       WHERE p.subject_id = ? AND u.is_disabled = 0`,
    ).bind(user.id).first<{ id: string; workspace_id: string; role: "owner" | "member" }>();
    if (!row) throw new AuthError("forbidden");
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !(await key.verifyCsrf(request))) {
      throw new AuthError("forbidden");
    }
    return {
      kind: "user", actorType: "user", actorId: row.id,
      username: user.username, displayName: user.displayName,
      scopes: [], workspaceId: row.workspace_id,
      role: user.role === "admin" && row.role === "owner" ? "owner" : "member",
    };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.status === 401) return null;
      throw new AppError(error.code, "1017K authentication or authorization failed.", error.status);
    }
    throw error;
  }
};
