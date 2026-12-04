import express, { Router } from "express";
import {
  startSession,
  heartbeat,
  endSession,
  generateStreamToken,
  listActiveSessionsAdmin,
  forceTerminateSessionAdmin,
} from "../controllers/sessionController.js";

const router: Router = express.Router();

router.post("/start", startSession);
router.post("/heartbeat", heartbeat);
router.post("/end", endSession);
router.post("/token", generateStreamToken);

// Admin Operations Endpoints
router.get("/admin/active", listActiveSessionsAdmin);
router.delete("/admin/:userId/:sessionId", forceTerminateSessionAdmin);

export default router;
