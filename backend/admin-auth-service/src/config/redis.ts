import { Redis } from "ioredis";

const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";

export const adminAuthRedis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: 1,
  enableReadyCheck: false,
  lazyConnect: true,
});

adminAuthRedis.on("error", (err: Error) => {
  console.warn("[admin-auth-service] Redis warning:", err.message);
});

const ADMIN_PROFILE_TTL_SEC = 300; // 5 minutes
const ADMIN_REVOCATION_TTL_SEC = 3600; // matches 1h admin access token TTL

const profileKey = (adminId: string) => `admin:profile:${adminId}`;
const revokedBeforeKey = (adminId: string) => `admin:revoked_before:${adminId}`;
const deletedKey = (adminId: string) => `admin:deleted:${adminId}`;

export const getAdminProfileCache = async (adminId: string): Promise<any | null> => {
  try {
    if (adminAuthRedis.status !== "ready") {
      await adminAuthRedis.connect().catch(() => {});
    }
    const raw = await adminAuthRedis.get(profileKey(adminId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setAdminProfileCache = async (adminId: string, adminObj: any): Promise<void> => {
  try {
    await adminAuthRedis.set(profileKey(adminId), JSON.stringify(adminObj), "EX", ADMIN_PROFILE_TTL_SEC);
  } catch {
    // Non-fatal
  }
};

export const invalidateAdminProfileCache = async (adminId: string): Promise<void> => {
  try {
    await adminAuthRedis.del(profileKey(adminId));
  } catch {
    // Ignore
  }
};

export const revokeAdminSessions = async (adminId: string, markDeleted = false): Promise<void> => {
  try {
    await adminAuthRedis.del(profileKey(adminId));
    await adminAuthRedis.set(
      revokedBeforeKey(adminId),
      String(Math.floor(Date.now() / 1000)),
      "EX",
      ADMIN_REVOCATION_TTL_SEC
    );
    if (markDeleted) {
      await adminAuthRedis.set(deletedKey(adminId), "1", "EX", ADMIN_REVOCATION_TTL_SEC);
    }
  } catch {
    // Ignore
  }
};

export const checkAdminSessionGuard = async (
  adminId: string,
  tokenIat?: number
): Promise<{ blocked: boolean; message?: string }> => {
  try {
    if (adminAuthRedis.status !== "ready") {
      await adminAuthRedis.connect().catch(() => {});
    }
    const [isDeleted, revokedBeforeRaw] = await adminAuthRedis.mget(
      deletedKey(adminId),
      revokedBeforeKey(adminId)
    );
    if (isDeleted) {
      return { blocked: true, message: "The admin belonging to this token no longer exists" };
    }
    if (revokedBeforeRaw && typeof tokenIat === "number") {
      const revokedBefore = Number(revokedBeforeRaw);
      if (Number.isFinite(revokedBefore) && tokenIat <= revokedBefore) {
        return { blocked: true, message: "Admin session invalidated. Please sign in again." };
      }
    }
  } catch {
    // Fail open if Redis is down
  }
  return { blocked: false };
};
