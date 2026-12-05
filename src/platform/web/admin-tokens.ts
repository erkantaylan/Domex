import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Route } from "../feature";
import { db } from "../db";
import { adminTokens } from "../db/schema";
import { readBody } from "./read-body";
import { done, methodNotAllowed, privateJson } from "./respond";

// Admin tokens let an agent use the routes marked "admin-or-token" for 7 days. Only the
// password login can make or revoke them: these routes are "admin".
const TOKEN_PREFIX = "lj_";
const TOKEN_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TOKEN_NAME = 40;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

// One update finds the token and marks it used, so a revoked or expired token never counts.
export async function tokenName(token: string) {
  const now = new Date();
  const [row] = await db
    .update(adminTokens)
    .set({ lastUsedAt: now })
    .where(and(eq(adminTokens.tokenHash, hashOf(token)), isNull(adminTokens.revokedAt), gt(adminTokens.expiresAt, now)))
    .returning({ name: adminTokens.name });
  return row?.name ?? null;
}

function tokenStatus(row: { revokedAt: Date | null; expiresAt: Date }) {
  if (row.revokedAt) return "revoked";
  return row.expiresAt.getTime() > Date.now() ? "active" : "expired";
}

async function listTokens() {
  const rows = await db.select().from(adminTokens).orderBy(desc(adminTokens.createdAt)).limit(100);
  return privateJson({
    tokens: rows.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.createdAt,
      lastUsedAt: row.lastUsedAt,
      expiresAt: row.expiresAt,
      status: tokenStatus(row),
    })),
  });
}

// A name to tell tokens apart in the list and the log: some text, no control characters.
// The length is checked with .length, the way the rest of the code counts.
const newToken = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .refine((name) => name.length <= MAX_TOKEN_NAME && !/[\p{Cc}]/u.test(name)),
});

// Ids outside Postgres's integer range would make the query fail, so they're a bad request too.
const revokedToken = z.object({ id: z.int32().min(1) });

async function makeToken(request: Request) {
  const form = newToken.safeParse(await readBody(request));
  if (!form.success) {
    return privateJson({ error: `Give the token a name of up to ${MAX_TOKEN_NAME} characters.` }, 400);
  }
  const { name } = form.data;

  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(adminTokens)
    .values({ name, tokenHash: hashOf(token), expiresAt: new Date(Date.now() + TOKEN_MS) })
    .returning({ id: adminTokens.id, expiresAt: adminTokens.expiresAt });
  if (!row) throw new Error("Couldn't save the token");
  console.log(`The admin made a token named "${name}".`);
  // The only time the token itself leaves the server.
  return privateJson({ id: row.id, name, expiresAt: row.expiresAt, token }, 201);
}

async function revokeToken(request: Request) {
  const form = revokedToken.safeParse(await readBody(request));
  if (!form.success) return privateJson({ error: "Bad request" }, 400);
  const { id } = form.data;
  // The row stays, so the list and old log lines still show the name.
  const [row] = await db
    .update(adminTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(adminTokens.id, id), isNull(adminTokens.revokedAt)))
    .returning({ name: adminTokens.name });
  if (!row) return privateJson({ error: "No such token, or it's already revoked." }, 404);
  console.log(`The admin revoked the token named "${row.name}".`);
  return done();
}

export const adminTokenRoutes: Route[] = [
  { method: "GET", path: "/api/admin/tokens", who: "admin", handle: listTokens },
  { method: "POST", path: "/api/admin/tokens", who: "admin", handle: makeToken },
  { method: "ANY", path: "/api/admin/tokens", who: "admin", handle: methodNotAllowed },
  { method: "POST", path: "/api/admin/tokens/revoke", who: "admin", handle: revokeToken },
  { method: "ANY", path: "/api/admin/tokens/revoke", who: "admin", handle: methodNotAllowed },
];
