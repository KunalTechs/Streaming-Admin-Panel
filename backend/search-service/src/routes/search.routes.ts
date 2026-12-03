import express, { Router } from "express";
import { getSearchResults, getSuggestionsController, syncSearchController } from "../controllers/search.controller.js";
import { searchLimiter } from "../middleware/rateLimiter.middleware.js";

const router: Router = express.Router();

router.get("/", searchLimiter, getSearchResults);
router.get("/videos", searchLimiter, getSearchResults);
router.get("/suggest", searchLimiter, getSuggestionsController);
router.get("/suggestions", searchLimiter, getSuggestionsController);
router.all("/sync", syncSearchController);

export default router;
