import { Request, Response, NextFunction } from "express";
import Admin, { IAdmin } from "../models/Admin.js"; 
import jwt, { JwtPayload } from "jsonwebtoken";
import {
  checkAdminSessionGuard,
  getAdminProfileCache,
  setAdminProfileCache,
} from "../config/redis.js";

interface DecodedToken extends JwtPayload {
    id: string;
}

export const protect = async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
  try {
    let token: string | undefined;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer")
    ) {
      token = req.headers.authorization.split(" ")[1];
    } else if (req.cookies && req.cookies.jwt) {
      token = req.cookies.jwt;
    }

    if (!token) {
      return res.status(401).json({ message: "Not authorized, no token found" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || "jwt_secret") as DecodedToken;

    const guard = await checkAdminSessionGuard(decoded.id, decoded.iat);
    if (guard.blocked) {
      return res.status(401).json({ message: guard.message || "Admin session revoked" });
    }

    let currentAdmin = await getAdminProfileCache(decoded.id);
    if (!currentAdmin) {
      const adminDoc = await Admin.findById(decoded.id).select("-password").lean();
      if (!adminDoc) {
        return res.status(401).json({ message: "The admin belonging to this token no longer exists" });
      }
      currentAdmin = adminDoc;
      await setAdminProfileCache(decoded.id, adminDoc);
    }

    req.admin = currentAdmin as IAdmin; 
    next();

  } catch (error) {
    const err = error as Error & { name?: string; expiredAt?: Date };
    console.error("Protect middleware error:", err.message);

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Token expired", expiredAt: err.expiredAt });
    }

    return res.status(401).json({ message: "Not authorized, token failed" });
  }
};

export const optionalProtect = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    let token: string | undefined;
    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
      token = req.headers.authorization.split(" ")[1];
    } else if (req.cookies && req.cookies.jwt) {
      token = req.cookies.jwt;
    }

    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || "jwt_secret") as DecodedToken;
      const currentAdmin = await Admin.findById(decoded.id).select("-password");
      if (currentAdmin) {
        req.admin = currentAdmin as IAdmin;
      }
    }
  } catch (error) {
    // Optional check: ignore token verification errors
  }
  next();
};
