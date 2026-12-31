import { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/appError.js";
import { logger } from "../utils/logger.js";

export const errorHandler = (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
): Response | void => {
    if (res.headersSent) {
        return;
    }

    if (err instanceof AppError) {
        if (err.statusCode >= 500) {
            logger.error({ err, statusCode: err.statusCode, code: err.code }, err.message);
        }
        return res.status(err.statusCode).json({ error: err.message });
    }

    const prismaErr = err as { code?: string; message?: string };
    if (prismaErr?.code === "P2002") {
        return res.status(409).json({ error: "This file has already been uploaded." });
    }
    if (prismaErr?.code === "P2025") {
        return res.status(404).json({ error: "Record not found" });
    }

    logger.error({ err }, prismaErr?.message || "Unhandled error");
    return res.status(500).json({ error: "Internal Server Error" });
};
