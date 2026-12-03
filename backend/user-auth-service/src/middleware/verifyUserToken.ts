import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface ConsumerUserPayload {
  id: string;
  email: string;
  role: "consumer";
}

declare global {
  namespace Express {
    interface Request {
      consumerUser?: ConsumerUserPayload;
    }
  }
}

export const verifyUserToken = (req: Request, res: Response, next: NextFunction): Response | void => {
  const token =
    req.cookies?.user_jwt ||
    req.cookies?.token ||
    req.headers.authorization?.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Access Denied. Consumer authentication required." });
  }

  try {
    const verified = jwt.verify(
      token,
      process.env.USER_JWT_SECRET || process.env.JWT_SECRET || "user_jwt_secret_key_84920482_consumer_isolated"
    ) as ConsumerUserPayload;

    req.consumerUser = verified;
    next();
  } catch (error) {
    return res.status(403).json({ error: "Invalid or expired consumer session." });
  }
};
