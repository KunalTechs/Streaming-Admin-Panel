import express, { Router } from "express";
import { trackProgress, getResumeProgress, getContinueWatching, getEngagementAnalytics } from "../controllers/engagement.controller.js";
import { getWatchlist, toggleWatchlist, removeFromWatchlist } from "../controllers/watchlist.controller.js";
import { getVideoReactions, toggleVideoReaction, getAllReactionSummaries } from "../controllers/reaction.controller.js";
import { getPersonalizedRecommendations, getRelatedRecommendations } from "../controllers/recommendation.controller.js";

const router: Router = express.Router();

// Playback Progress, Continue Watching & Admin Analytics
router.get("/analytics", getEngagementAnalytics);
router.post("/progress", trackProgress);
router.get("/continue-watching/:userId", getContinueWatching);
router.get("/resume/:userId/:videoId", getResumeProgress);
router.get("/progress/:userId/:videoId", getResumeProgress);

// Watchlist Endpoints
router.get("/watchlist/:profileId", getWatchlist);
router.post("/watchlist/toggle", toggleWatchlist);
router.delete("/watchlist/:profileId/:videoId", removeFromWatchlist);

// Emoji Reactions Endpoints (register /reactions/summary before /reactions/:videoId)
router.get("/reactions/summary", getAllReactionSummaries);
router.get("/reactions/:videoId", getVideoReactions);
router.post("/reactions/toggle", toggleVideoReaction);

// Personalized 2-Stage Recommendations Engine
router.get("/recommendations/related/:videoId", getRelatedRecommendations);
router.get("/recommendations/:profileId", getPersonalizedRecommendations);

export default router;
