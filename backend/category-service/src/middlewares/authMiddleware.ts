import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UserPayload } from "../types/express.js";
import { env } from "../config/env.js";

export const verifyToken = (req: Request, res: Response, next: NextFunction): any => {
    // get token from cookie or authorization header
    const token = req.cookies?.jwt || req.cookies?.token || req.headers.authorization?.split(" ")[1];

    if (!token) {
        return res.status(401).json({ error: "Access Denied. No token found in cookies." });
    }


    try {
        const verified = jwt.verify(token, env.JWT_SECRET) as UserPayload;
        req.user = verified;
        next();
    } catch (error) {
        res.status(403).json({ error: "Invalid or Expired Token" });
    }
};

export const isAdmin = (req: Request, res: Response, next: NextFunction): any => {
    try {
        const allowedRoles = ["admin", "superadmin"];
        if (req.user && allowedRoles.includes(req.user.role)) {
            next();
        } else {
            // If they are logged in but NOT an admin
            return res.status(403).json({ message: "Access denied. Admin or Superadmin role required." });
        }
    } catch (error) {
        res.status(500).json({ message: "Internal Server Error in Authorization" });
    }    
};
