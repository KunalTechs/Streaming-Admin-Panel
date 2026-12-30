import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { checkUserSessionGuard } from "../config/redis.js";

export interface ConsumerUserPayload {
  id: string;
  email: string;
  role: "consumer";
  iat?: number;
}

declare global {
  namespace Express {
    interface Request {
      consumerUser?: ConsumerUserPayload;
    }
  }
}

export const verifyUserToken = async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
  const bearer = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.split(" ")[1]
    : undefined;
  const token = bearer || req.cookies?.user_jwt;

  if (!token) {
    return res.status(401).json({ error: "Access Denied. Consumer authentication required." });
  }

  try {
    const verified = jwt.verify(
      token,
      env.USER_JWT_SECRET
    ) as ConsumerUserPayload;

    const guard = await checkUserSessionGuard(String(verified.id), verified.iat);
    if (guard.blocked) {
      return res.status(guard.status || 403).json({ error: guard.error || "Consumer session denied." });
    }

    req.consumerUser = verified;
    next();
  } catch (error) {
    return res.status(401).json({ error: "Invalid or expired consumer session." });
  }
};
