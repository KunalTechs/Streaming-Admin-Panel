import express, { Router } from "express";
import { trackProgress, getResumeProgress } from "../controllers/engagement.controller.js";
import { getWatchlist, toggleWatchlist, removeFromWatchlist } from "../controllers/watchlist.controller.js";
import { getVideoReactions, toggleVideoReaction } from "../controllers/reaction.controller.js";

const router: Router = express.Router();

// Playback Progress
router.post("/progress", trackProgress);
router.get("/resume/:userId/:videoId", getResumeProgress);
router.get("/progress/:userId/:videoId", getResumeProgress);

// Watchlist Endpoints
router.get("/watchlist/:profileId", getWatchlist);
router.post("/watchlist/toggle", toggleWatchlist);
router.delete("/watchlist/:profileId/:videoId", removeFromWatchlist);

// Emoji Reactions Endpoints
router.get("/reactions/:videoId", getVideoReactions);
router.post("/reactions/toggle", toggleVideoReaction);

export default router;
