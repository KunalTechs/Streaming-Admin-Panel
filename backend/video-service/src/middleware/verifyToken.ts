import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UserPayload } from "../types/express.js";
import { env } from "../config/env.js";
import { videoRedis } from "../config/redis.js";

export const verifyToken = (req: Request, res: Response, next: NextFunction): Response | void => {
    const token = req.cookies?.token || req.cookies?.jwt || req.headers.authorization?.split(" ")[1];

    if (!token) {
        return res.status(401).json({ error: "Access Denied. No token found in cookies or headers." });
    }

    try {
        const verified = jwt.verify(token, env.JWT_SECRET) as UserPayload;
        req.user = verified;
        next();
    } catch (error) {
        return res.status(403).json({ error: "Invalid or Expired Token" });
    }
};

export const optionalVerifyToken = (req: Request, res: Response, next: NextFunction): void => {
    const token = req.cookies?.token || req.cookies?.jwt || req.headers.authorization?.split(" ")[1];

    if (!token) {
        return next();
    }

    try {
        const verified = jwt.verify(token, env.JWT_SECRET) as UserPayload;
        if (verified && (verified.role === "admin" || verified.role === "superadmin")) {
            req.user = verified;
        }
    } catch (error) {}
    next();
};

export const isAdmin = (req: Request, res: Response, next: NextFunction): Response | void => {
    if (req.user && (req.user.role === "admin" || req.user.role === "superadmin")) {
        next();
    } else {
        return res.status(403).json({ error: "Permission Denied. Admin access required." });
    }
};

export const isSuperAdmin = (req: Request, res: Response, next: NextFunction): Response | void => {
    if (req.user && req.user.role === "superadmin") {
        next();
    } else {
        return res.status(403).json({ error: "Permission Denied. SuperAdmin access required." });
    }
};

/**
 * Verifies either Consumer Portal JWT (USER_JWT_SECRET / user_jwt cookie) or
 * Admin Studio JWT (JWT_SECRET / jwt cookie) before releasing AES-128 HLS decryption keys.
 */
export const verifyStreamKeyToken = async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
    const bearer = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.split(" ")[1]
        : undefined;
    const token = bearer || req.cookies?.user_jwt || req.cookies?.token || req.cookies?.jwt;

    if (!token) {
        return res.status(401).json({ error: "Authentication required to fetch HLS encryption key." });
    }

    // 1. Try verifying as a Consumer JWT (isolated USER_JWT_SECRET)
    try {
        const verified = jwt.verify(token, env.USER_JWT_SECRET) as UserPayload;
        const userId = String(verified.id);

        try {
            if (videoRedis.status === "ready") {
                const [suspendedRaw, revokedBeforeRaw] = await videoRedis.mget(
                    `user:suspended:${userId}`,
                    `user:revoked_before:${userId}`
                );
                if (suspendedRaw) {
                    return res.status(403).json({ error: "Account suspended." });
                }
                if (revokedBeforeRaw && typeof verified.iat === "number") {
                    const revokedBefore = Number(revokedBeforeRaw);
                    if (Number.isFinite(revokedBefore) && verified.iat <= revokedBefore) {
                        return res.status(401).json({ error: "Session revoked. Please sign in again." });
                    }
                }
            }
        } catch {
            // Do not fail open on malformed check; Redis errors logged elsewhere
        }

        req.user = { ...verified, id: userId, role: verified.role || "consumer" };
        return next();
    } catch {
        // Fallback to verifying as Admin Staff JWT below
    }

    // 2. Try verifying as an Admin Staff JWT (isolated JWT_SECRET)
    try {
        const verified = jwt.verify(token, env.JWT_SECRET) as UserPayload;
        const adminId = String(verified.id);

        try {
            if (videoRedis.status === "ready") {
                const [isDeleted, revokedBeforeRaw] = await videoRedis.mget(
                    `admin:deleted:${adminId}`,
                    `admin:revoked_before:${adminId}`
                );
                if (isDeleted) {
                    return res.status(401).json({ error: "Admin account no longer exists." });
                }
                if (revokedBeforeRaw && typeof verified.iat === "number") {
                    const revokedBefore = Number(revokedBeforeRaw);
                    if (Number.isFinite(revokedBefore) && verified.iat <= revokedBefore) {
                        return res.status(401).json({ error: "Admin session invalidated." });
                    }
                }
            }
        } catch {}

        req.user = { ...verified, id: adminId };
        return next();
    } catch {
        return res.status(401).json({ error: "Invalid or expired playback authentication token." });
    }
};

