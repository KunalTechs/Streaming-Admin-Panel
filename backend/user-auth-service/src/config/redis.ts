import { Redis } from "ioredis";

const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";

export const userAuthRedis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: 1,
  enableReadyCheck: false,
  lazyConnect: true,
});

userAuthRedis.on("error", (err: Error) => {
  console.warn("[user-auth-service] Redis warning:", err.message);
});

const USER_ME_TTL_SEC = 300; // 5 minutes
const REVOCATION_TTL_SEC = 3600; // covers max access token lifetime
const SUSPENSION_TTL_SEC = 86400; // 24h fast-block cache

const meKey = (userId: string) => `user:me:${userId}`;
const revokedBeforeKey = (userId: string) => `user:revoked_before:${userId}`;
const suspendedKey = (userId: string) => `user:suspended:${userId}`;

export interface CachedUserMe {
  user: any;
  profiles: any[];
}

export const getUserMeCache = async (userId: string): Promise<CachedUserMe | null> => {
  try {
    if (userAuthRedis.status !== "ready") {
      await userAuthRedis.connect().catch(() => {});
    }
    const raw = await userAuthRedis.get(meKey(userId));
    return raw ? (JSON.parse(raw) as CachedUserMe) : null;
  } catch {
    return null;
  }
};

export const setUserMeCache = async (userId: string, payload: CachedUserMe): Promise<void> => {
  try {
    await userAuthRedis.set(meKey(userId), JSON.stringify(payload), "EX", USER_ME_TTL_SEC);
  } catch {
    // Non-fatal cache write failure
  }
};

export const invalidateUserMeCache = async (userId: string): Promise<void> => {
  try {
    await userAuthRedis.del(meKey(userId));
  } catch {
    // Ignore
  }
};

export const setUserSuspendedCache = async (
  userId: string,
  isSuspended: boolean,
  reason?: string | null
): Promise<void> => {
  try {
    await userAuthRedis.del(meKey(userId));
    if (isSuspended) {
      await userAuthRedis.set(
        suspendedKey(userId),
        JSON.stringify({ reason: reason || null }),
        "EX",
        SUSPENSION_TTL_SEC
      );
      await userAuthRedis.set(
        revokedBeforeKey(userId),
        String(Math.floor(Date.now() / 1000)),
        "EX",
        REVOCATION_TTL_SEC
      );
    } else {
      await userAuthRedis.del(suspendedKey(userId));
    }
  } catch {
    // Ignore
  }
};

export const revokeUserAccessTokens = async (userId: string): Promise<void> => {
  try {
    await userAuthRedis.del(meKey(userId));
    await userAuthRedis.set(
      revokedBeforeKey(userId),
      String(Math.floor(Date.now() / 1000)),
      "EX",
      REVOCATION_TTL_SEC
    );
  } catch {
    // Ignore
  }
};

export const checkUserSessionGuard = async (
  userId: string,
  tokenIat?: number
): Promise<{ blocked: boolean; status?: number; error?: string }> => {
  try {
    if (userAuthRedis.status !== "ready") {
      await userAuthRedis.connect().catch(() => {});
    }
    const [suspendedRaw, revokedBeforeRaw] = await userAuthRedis.mget(
      suspendedKey(userId),
      revokedBeforeKey(userId)
    );

    if (suspendedRaw) {
      const parsed = JSON.parse(suspendedRaw) as { reason?: string | null };
      return {
        blocked: true,
        status: 403,
        error: parsed.reason
          ? `Account suspended: ${parsed.reason}`
          : "Your account has been suspended by an administrator.",
      };
    }

    if (revokedBeforeRaw && typeof tokenIat === "number") {
      const revokedBefore = Number(revokedBeforeRaw);
      if (Number.isFinite(revokedBefore) && tokenIat <= revokedBefore) {
        return {
          blocked: true,
          status: 401,
          error: "Session revoked. Please sign in again.",
        };
      }
    }
  } catch {
    // Fail open to JWT verification if Redis is unreachable
  }

  return { blocked: false };
};
