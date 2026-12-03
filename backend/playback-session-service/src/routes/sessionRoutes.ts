import express, { Router } from "express";
import { startSession, heartbeat, endSession, generateStreamToken } from "../controllers/sessionController.js";

const router: Router = express.Router();

router.post("/start", startSession);
router.post("/heartbeat", heartbeat);
router.post("/end", endSession);
router.post("/token", generateStreamToken);

export default router;
