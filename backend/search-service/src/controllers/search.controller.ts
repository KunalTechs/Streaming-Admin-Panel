import { Request, Response } from "express";
import { redisClient } from "../config/redis.js";
import { executeSearch, getSuggestions } from "../services/search.service.js";
import { syncDatabaseToElasticsearch } from "../services/indexing.service.js";

export const getSearchResults = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const q = req.query.q as string | undefined;
    const category = req.query.category as string | undefined;

    if (!q || !q.trim()) {
      return res.status(400).json({ success: false, message: "Search Query is Required", results: [] });
    }

    const cacheKey = `search:${q.trim().toLowerCase()}:${category || "all"}`;

    if (redisClient && redisClient.isOpen) {
      const cachedData = await redisClient.get(cacheKey);
      if (cachedData) {
        return res.json(JSON.parse(cachedData));
      }
    }

    const results = await executeSearch(q.trim(), { category });

    const payload = {
      success: true,
      count: results.length,
      results,
    };

    if (redisClient && redisClient.isOpen) {
      await redisClient.setEx(cacheKey, 1200, JSON.stringify(payload));
    }

    return res.json(payload);
  } catch (error) {
    console.error("Search Controller Error:", error);
    return res.status(500).json({ success: false, error: "Internal Server Error", results: [] });
  }
};

export const getSuggestionsController = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const q = req.query.q as string | undefined;
    if (!q || !q.trim()) {
      return res.json({ success: true, suggestions: [] });
    }

    const suggestions = await getSuggestions(q.trim());
    return res.json({ success: true, suggestions });
  } catch (error) {
    return res.json({ success: true, suggestions: [] });
  }
};

export const syncSearchController = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const result = await syncDatabaseToElasticsearch();
    if (redisClient && redisClient.isOpen) {
      const keys = await redisClient.keys("search:*");
      if (keys.length > 0) {
        await redisClient.del(keys);
      }
    }
    return res.json({ success: true, message: "Search database sync triggered successfully", ...result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
