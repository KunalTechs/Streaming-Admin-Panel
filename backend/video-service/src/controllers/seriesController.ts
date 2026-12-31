import { Request, Response } from "express";
import prisma from "../config/prisma.js";
import { invalidateVideoCache, withVideoReadCache } from "../config/redis.js";
import {
  buildLiveVisibilityWhere,
  isRecordLive,
  normalizePublishStatus,
  parseOptionalDate,
} from "../utils/publishFilter.js";
import { isStaffCaller, sanitizeSeriesForCaller } from "../utils/sanitizeVideo.js";

const normalizeTags = (tags: unknown): string[] => {
  if (Array.isArray(tags)) {
    return tags.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof tags === "string") {
    return tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
};

const resolveThumbnailUrl = (thumbnailKey?: string | null, thumbnailUrl?: string | null): string | null => {
  const base = process.env.CLOUDFRONT_URL || "";
  if (thumbnailKey && base) {
    return `${base}/${thumbnailKey}`;
  }
  return thumbnailUrl || null;
};

const parseOptionalInt = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const VALID_MATURITY_RATINGS = new Set(["U", "U/A 7+", "U/A 13+", "U/A 16+", "A 18+"]);

const normalizeMaturityRating = (value: unknown): string => {
  const str = String(value || "").trim().toUpperCase();
  return VALID_MATURITY_RATINGS.has(str) ? str : "U/A 13+";
};

/**
 * List Web Series / TV Shows with ordered episodes.
 */
export const getSeriesList = async (req: Request, res: Response): Promise<any> => {
  try {
    const { categoryId, search = "", publishedOnly } = req.query;
    const isStaff = isStaffCaller(req);
    const enforcePublished = !isStaff || publishedOnly === "true";
    const fetchList = async () => {
      const liveWhere = buildLiveVisibilityWhere();
      const whereFilter: any = {
        ...(search ? { title: { contains: search as string } } : {}),
        ...(categoryId ? { categoryId: categoryId as string } : {}),
        ...(enforcePublished ? liveWhere : {}),
      };

      const rawSeries = await prisma.series.findMany({
        where: whereFilter,
        include: {
          author: { select: { username: true } },
          episodes: {
            ...(enforcePublished ? { where: liveWhere } : {}),
            orderBy: [
              { seasonNumber: "asc" },
              { episodeNumber: "asc" },
              { createdAt: "asc" },
            ],
            select: {
              id: true,
              title: true,
              description: true,
              ...(isStaff ? { filename: true } : {}),
              url: true,
              hlsUrl: true,
              thumbnailUrl: true,
              backdropUrl: true,
              releaseYear: true,
              maturityRating: true,
              status: true,
              tags: true,
              contentType: true,
              durationLabel: true,
              durationSeconds: true,
              maxResolution: true,
              fps: true,
              audioLanguages: true,
              subtitleLanguages: true,
              isEncrypted: true,
              seasonNumber: true,
              episodeNumber: true,
              views: true,
              createdAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      return rawSeries.map((s) => sanitizeSeriesForCaller(s, isStaff));
    };

    const series =
      enforcePublished && !isStaff
        ? await withVideoReadCache(
            `series:list:c${String(categoryId || "")}:s${String(search || "")}`,
            20,
            fetchList
          )
        : await fetchList();

    res.json({ series });
  } catch (error) {
    console.error("Get Series List Error:", error);
    res.status(500).json({ error: "Failed to fetch series catalog" });
  }
};

/**
 * Fetch a single Web Series along with its seasons and episodes.
 */
export const getSeriesById = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const isStaff = isStaffCaller(req);
    const enforcePublished = !isStaff || req.query.publishedOnly === "true";
    const liveWhere = buildLiveVisibilityWhere();

    const rawSeries = await prisma.series.findUnique({
      where: { id },
      include: {
        author: { select: { username: true } },
        episodes: {
          ...(enforcePublished ? { where: liveWhere } : {}),
          orderBy: [
            { seasonNumber: "asc" },
            { episodeNumber: "asc" },
            { createdAt: "asc" },
          ],
        },
      },
    });

    const series = rawSeries ? sanitizeSeriesForCaller(rawSeries, isStaff) : null;

    if (!series) {
      return res.status(404).json({ error: "Series not found" });
    }

    if (enforcePublished && !isRecordLive(series)) {
      return res.status(404).json({ error: "Series is currently unavailable or outside its release window" });
    }

    res.json({ series });
  } catch (error) {
    console.error("Get Series By Id Error:", error);
    res.status(500).json({ error: "Failed to fetch series details" });
  }
};

/**
 * Create a new Web Series container for grouping Seasons & Episodes.
 */
export const createSeries = async (req: Request, res: Response): Promise<any> => {
  try {
    const {
      title,
      description,
      thumbnailKey,
      thumbnailUrl,
      backdropKey,
      backdropUrl,
      releaseYear,
      maturityRating,
      categoryId,
      tags,
      isFeatured,
      heroOrder,
      heroExpireAt,
      publishStatus,
      publishAt,
      expireAt,
      adminId,
      adminEmail,
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: "Series title is required" });
    }

    const rawAdminId = adminId || req.user?.id || "admin_1";
    const cleanedAdminId = String(rawAdminId).replace(/"/g, "");
    const resolvedEmail = adminEmail || req.user?.email || "admin@velorix.io";

    const series = await prisma.series.create({
      data: {
        title: String(title).trim(),
        description: description || "",
        thumbnailUrl: resolveThumbnailUrl(thumbnailKey, thumbnailUrl),
        backdropUrl: resolveThumbnailUrl(backdropKey, backdropUrl),
        releaseYear: parseOptionalInt(releaseYear) || new Date().getFullYear(),
        maturityRating: normalizeMaturityRating(maturityRating),
        categoryId: categoryId || null,
        tags: normalizeTags(tags),
        isFeatured: Boolean(isFeatured),
        heroOrder: parseOptionalInt(heroOrder),
        heroExpireAt: parseOptionalDate(heroExpireAt),
        publishStatus: normalizePublishStatus(publishStatus),
        publishAt: parseOptionalDate(publishAt),
        expireAt: parseOptionalDate(expireAt),
        author: {
          connectOrCreate: {
            where: { id: cleanedAdminId },
            create: {
              id: cleanedAdminId,
              username: req.body.adminUsername || "Staff",
              email: resolvedEmail,
            },
          },
        },
      },
      include: {
        author: { select: { username: true } },
        episodes: true,
      },
    });

    await invalidateVideoCache();
    res.status(201).json({ message: "Series created successfully", series });
  } catch (error) {
    console.error("Create Series Error:", error);
    res.status(500).json({ error: "Failed to create series" });
  }
};

/**
 * Update Web Series metadata.
 */
export const updateSeries = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const {
      title,
      description,
      thumbnailKey,
      thumbnailUrl,
      backdropKey,
      backdropUrl,
      releaseYear,
      maturityRating,
      categoryId,
      tags,
      isFeatured,
      heroOrder,
      heroExpireAt,
      publishStatus,
      publishAt,
      expireAt,
    } = req.body;

    const existing = await prisma.series.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: "Series not found" });
    }

    const updatedSeries = await prisma.series.update({
      where: { id },
      data: {
        title: title !== undefined ? String(title).trim() : existing.title,
        description: description !== undefined ? description : existing.description,
        categoryId: categoryId !== undefined ? categoryId || null : existing.categoryId,
        tags: tags !== undefined ? normalizeTags(tags) : (existing.tags as any),
        isFeatured: isFeatured !== undefined ? Boolean(isFeatured) : existing.isFeatured,
        heroOrder: heroOrder !== undefined ? parseOptionalInt(heroOrder) : existing.heroOrder,
        heroExpireAt:
          heroExpireAt !== undefined ? parseOptionalDate(heroExpireAt) : existing.heroExpireAt,
        publishStatus:
          publishStatus !== undefined
            ? normalizePublishStatus(publishStatus)
            : existing.publishStatus,
        publishAt: publishAt !== undefined ? parseOptionalDate(publishAt) : existing.publishAt,
        expireAt: expireAt !== undefined ? parseOptionalDate(expireAt) : existing.expireAt,
        releaseYear: releaseYear !== undefined ? parseOptionalInt(releaseYear) : existing.releaseYear,
        maturityRating:
          maturityRating !== undefined
            ? normalizeMaturityRating(maturityRating)
            : existing.maturityRating,
        ...(thumbnailKey || thumbnailUrl !== undefined
          ? { thumbnailUrl: resolveThumbnailUrl(thumbnailKey, thumbnailUrl) }
          : {}),
        ...(backdropKey || backdropUrl !== undefined
          ? { backdropUrl: resolveThumbnailUrl(backdropKey, backdropUrl) }
          : {}),
      },
      include: {
        author: { select: { username: true } },
        episodes: {
          orderBy: [
            { seasonNumber: "asc" },
            { episodeNumber: "asc" },
            { createdAt: "asc" },
          ],
        },
      },
    });

    await invalidateVideoCache();
    res.json({ message: "Series updated successfully", series: updatedSeries });
  } catch (error) {
    console.error("Update Series Error:", error);
    res.status(500).json({ error: "Failed to update series" });
  }
};

/**
 * Delete a Web Series container (linked episodes remain intact with seriesId cleared).
 */
export const deleteSeries = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const userId = req.user?.id;
    const role = req.user?.role;

    const existing = await prisma.series.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: "Series not found" });
    }

    if (role !== "superadmin" && existing.authorId !== userId) {
      return res.status(403).json({ error: "Permission denied. You can only delete your own series." });
    }

    await prisma.series.delete({ where: { id } });
    await invalidateVideoCache();
    res.json({ message: "Series deleted successfully" });
  } catch (error) {
    console.error("Delete Series Error:", error);
    res.status(500).json({ error: "Failed to delete series" });
  }
};
