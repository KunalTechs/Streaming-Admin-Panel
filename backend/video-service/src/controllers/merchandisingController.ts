import { Request, Response } from "express";
import prisma from "../config/prisma.js";
import { invalidateVideoCache, withVideoReadCache } from "../config/redis.js";
import {
  buildHeroVisibilityWhere,
  buildLiveVisibilityWhere,
  normalizePublishStatus,
  parseOptionalDate,
} from "../utils/publishFilter.js";
import { omitFilename } from "../utils/sanitizeVideo.js";

const buildHeroOrderRank = (heroOrder?: number | null) =>
  typeof heroOrder === "number" ? heroOrder : 999999;

const formatSeriesAsSlide = (s: any) => {
  const episodes = Array.isArray(s.episodes) ? s.episodes : [];
  const leadEp = episodes.find((e: any) => e.status === "READY") || episodes[0];
  if (!leadEp) return null;
  const epCount = episodes.length;
  const seasonsCount = new Set(episodes.map((e: any) => e.seasonNumber || 1)).size;

  return {
    id: leadEp.id,
    targetId: s.id,
    kind: "SERIES" as const,
    title: s.title,
    description: s.description || leadEp.description,
    url: leadEp.hlsUrl || leadEp.url,
    hlsUrl: leadEp.hlsUrl,
    thumbnailUrl: s.thumbnailUrl || leadEp.thumbnailUrl,
    backdropUrl: s.backdropUrl || leadEp.backdropUrl,
    releaseYear: s.releaseYear || leadEp.releaseYear,
    maturityRating: s.maturityRating || leadEp.maturityRating,
    maxResolution: leadEp.maxResolution,
    audioLanguages: leadEp.audioLanguages,
    durationLabel: `${seasonsCount} Season${seasonsCount > 1 ? "s" : ""} • ${epCount} Ep`,
    categoryId: s.categoryId || leadEp.categoryId,
    contentType: "SERIES" as const,
    isFeatured: s.isFeatured,
    heroOrder: s.heroOrder,
    heroExpireAt: s.heroExpireAt,
    publishStatus: s.publishStatus,
    publishAt: s.publishAt,
    expireAt: s.expireAt,
    seriesId: s.id,
    tags: Array.isArray(s.tags) && s.tags.length > 0 ? s.tags : ["Web Series"],
    status: leadEp.status,
    views: episodes.reduce((acc: number, e: any) => acc + (e.views || 0), 0),
    createdAt: s.createdAt,
  };
};

/**
 * Public Consumer Endpoint: ordered Hero Banner slides + scheduled Collections
 */
export const getHomeMerchandising = async (_req: Request, res: Response): Promise<any> => {
  try {
    const payload = await withVideoReadCache("merch:home", 20, async () => {
      const now = new Date();
      const liveWhere = buildLiveVisibilityWhere(now);
      const heroWhere = buildHeroVisibilityWhere(now);

      const [featuredVideos, featuredSeries, collectionsRaw] = await Promise.all([
        prisma.video.findMany({
          where: { isFeatured: true, ...heroWhere },
          orderBy: [{ heroOrder: "asc" }, { createdAt: "desc" }],
        }),
        prisma.series.findMany({
          where: { isFeatured: true, ...heroWhere },
          include: {
            episodes: {
              where: liveWhere,
              orderBy: [{ seasonNumber: "asc" }, { episodeNumber: "asc" }, { createdAt: "asc" }],
            },
          },
          orderBy: [{ heroOrder: "asc" }, { createdAt: "desc" }],
        }),
        prisma.collection.findMany({
          where: {
            isActive: true,
            AND: [
              { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
              { OR: [{ expireAt: null }, { expireAt: { gt: now } }] },
            ],
          },
          include: {
            items: {
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            },
          },
          orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
        }),
      ]);

      const mergedHero = [
        ...featuredVideos.map((v) => ({ ...omitFilename(v), kind: "VIDEO" as const, targetId: v.id })),
        ...featuredSeries.map(formatSeriesAsSlide).filter((x): x is NonNullable<typeof x> => x !== null),
      ].sort((a, b) => {
        const diff = buildHeroOrderRank(a.heroOrder) - buildHeroOrderRank(b.heroOrder);
        if (diff !== 0) return diff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const videoIds = new Set<string>();
      const seriesIds = new Set<string>();
      for (const col of collectionsRaw) {
        for (const item of col.items) {
          if (item.videoId) videoIds.add(item.videoId);
          if (item.seriesId) seriesIds.add(item.seriesId);
        }
      }

      const [resolvedVideos, resolvedSeries] = await Promise.all([
        videoIds.size > 0
          ? prisma.video.findMany({ where: { id: { in: Array.from(videoIds) }, ...liveWhere } })
          : Promise.resolve([]),
        seriesIds.size > 0
          ? prisma.series.findMany({
              where: { id: { in: Array.from(seriesIds) }, ...liveWhere },
              include: {
                episodes: {
                  where: liveWhere,
                  orderBy: [{ seasonNumber: "asc" }, { episodeNumber: "asc" }, { createdAt: "asc" }],
                },
              },
            })
          : Promise.resolve([]),
      ]);

      const videoMap = new Map(resolvedVideos.map((v) => [v.id, omitFilename(v)]));
      const seriesMap = new Map(
        resolvedSeries
          .map((s) => [s.id, formatSeriesAsSlide(s)] as const)
          .filter((pair): pair is [string, NonNullable<ReturnType<typeof formatSeriesAsSlide>>] => pair[1] !== null)
      );

      const collections = collectionsRaw
        .map((col) => {
          const resolvedItems = col.items
            .map((item) => {
              if (item.seriesId) return seriesMap.get(item.seriesId) || null;
              if (item.videoId) return videoMap.get(item.videoId) || null;
              return null;
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);

          return {
            id: col.id,
            title: col.title,
            subtitle: col.subtitle,
            badge: col.badge,
            layout: col.layout,
            displayOrder: col.displayOrder,
            videos: resolvedItems,
          };
        })
        .filter((col) => col.videos.length > 0);

      return {
        success: true,
        heroSlides: mergedHero,
        collections,
      };
    });

    res.json(payload);
  } catch (error) {
    console.error("Home Merchandising Error:", error);
    res.status(500).json({ error: "Failed to load merchandising layout" });
  }
};

/**
 * Admin Endpoint: full view of hero slides, all collections (draft/scheduled/active), and schedules
 */
export const getAdminMerchandisingOverview = async (_req: Request, res: Response): Promise<any> => {
  try {
    const [allVideos, allSeries, collections] = await Promise.all([
      prisma.video.findMany({
        include: { series: { select: { id: true, title: true } } },
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.series.findMany({
        include: {
          episodes: {
            orderBy: [{ seasonNumber: "asc" }, { episodeNumber: "asc" }],
          },
        },
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.collection.findMany({
        include: { items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } },
        orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
      }),
    ]);

    const heroSlides = [
      ...allVideos
        .filter((v) => v.isFeatured)
        .map((v) => ({
          kind: "VIDEO" as const,
          id: v.id,
          title: v.title,
          contentType: v.contentType,
          thumbnailUrl: v.backdropUrl || v.thumbnailUrl,
          heroOrder: v.heroOrder,
          heroExpireAt: v.heroExpireAt,
          publishStatus: v.publishStatus,
          publishAt: v.publishAt,
          expireAt: v.expireAt,
          status: v.status,
        })),
      ...allSeries
        .filter((s) => s.isFeatured)
        .map((s) => ({
          kind: "SERIES" as const,
          id: s.id,
          title: s.title,
          contentType: "SERIES" as const,
          thumbnailUrl: s.backdropUrl || s.thumbnailUrl || s.episodes[0]?.thumbnailUrl || null,
          heroOrder: s.heroOrder,
          heroExpireAt: s.heroExpireAt,
          publishStatus: s.publishStatus,
          publishAt: s.publishAt,
          expireAt: s.expireAt,
          status: `${s.episodes.length} Ep`,
        })),
    ].sort((a, b) => buildHeroOrderRank(a.heroOrder) - buildHeroOrderRank(b.heroOrder));

    res.json({
      success: true,
      heroSlides,
      collections,
      videos: allVideos,
      series: allSeries,
    });
  } catch (error) {
    console.error("Admin Merchandising Overview Error:", error);
    res.status(500).json({ error: "Failed to load merchandising studio data" });
  }
};

/**
 * Admin Endpoint: Persist exact ordered Hero Banner slides (videos & series)
 */
export const updateHeroOrder = async (req: Request, res: Response): Promise<any> => {
  try {
    const slides = Array.isArray(req.body?.slides) ? req.body.slides : [];

    await prisma.$transaction(async (tx) => {
      await tx.video.updateMany({
        where: { isFeatured: true },
        data: { isFeatured: false, heroOrder: null },
      });
      await tx.series.updateMany({
        where: { isFeatured: true },
        data: { isFeatured: false, heroOrder: null },
      });

      for (let i = 0; i < slides.length; i++) {
        const slide = slides[i];
        if (!slide?.id) continue;
        const order = i + 1;
        const heroExpiryPatch =
          slide.heroExpireAt !== undefined
            ? { heroExpireAt: parseOptionalDate(slide.heroExpireAt) }
            : {};
        if (slide.kind === "SERIES") {
          await tx.series.updateMany({
            where: { id: String(slide.id) },
            data: { isFeatured: true, heroOrder: order, ...heroExpiryPatch },
          });
        } else {
          await tx.video.updateMany({
            where: { id: String(slide.id) },
            data: { isFeatured: true, heroOrder: order, ...heroExpiryPatch },
          });
        }
      }
    });

    await invalidateVideoCache();
    res.json({ success: true, message: "Hero spotlight order saved", count: slides.length });
  } catch (error) {
    console.error("Update Hero Order Error:", error);
    res.status(500).json({ error: "Failed to save hero banner order" });
  }
};

/**
 * Admin Endpoint: Update publishStatus (DRAFT/SCHEDULED/PUBLISHED) + schedule window
 */
export const updatePublishSchedule = async (req: Request, res: Response): Promise<any> => {
  try {
    const { kind, id, publishStatus, publishAt, expireAt } = req.body;
    if (!id) {
      return res.status(400).json({ error: "Item id is required" });
    }

    const data = {
      publishStatus: normalizePublishStatus(publishStatus),
      publishAt: parseOptionalDate(publishAt),
      expireAt: parseOptionalDate(expireAt),
    };

    const updated =
      kind === "SERIES"
        ? await prisma.series.update({ where: { id: String(id) }, data })
        : await prisma.video.update({ where: { id: String(id) }, data });

    await invalidateVideoCache();
    res.json({ success: true, message: "Release schedule updated", item: updated });
  } catch (error) {
    console.error("Update Publish Schedule Error:", error);
    res.status(500).json({ error: "Failed to update release schedule" });
  }
};

/**
 * Admin Endpoint: Create Editorial Collection
 */
export const createCollection = async (req: Request, res: Response): Promise<any> => {
  try {
    const { title, subtitle, badge, layout, displayOrder, isActive, publishAt, expireAt, items } =
      req.body;
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: "Collection title is required" });
    }

    const itemsArr = Array.isArray(items) ? items : [];
    const collection = await prisma.collection.create({
      data: {
        title: String(title).trim(),
        subtitle: subtitle ? String(subtitle).trim() : null,
        badge: badge ? String(badge).trim() : null,
        layout: layout === "LANDSCAPE" ? "LANDSCAPE" : "PORTRAIT",
        displayOrder: Number.isFinite(Number(displayOrder)) ? Number(displayOrder) : 0,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
        publishAt: parseOptionalDate(publishAt),
        expireAt: parseOptionalDate(expireAt),
        items: {
          create: itemsArr.map((it: any, idx: number) => ({
            videoId: it.kind === "SERIES" ? null : it.videoId || it.id || null,
            seriesId: it.kind === "SERIES" ? it.seriesId || it.id || null : null,
            sortOrder: idx + 1,
          })),
        },
      },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });

    await invalidateVideoCache();
    res.status(201).json({ success: true, collection });
  } catch (error) {
    console.error("Create Collection Error:", error);
    res.status(500).json({ error: "Failed to create collection" });
  }
};

/**
 * Admin Endpoint: Update Editorial Collection & its ordered items
 */
export const updateCollection = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const { title, subtitle, badge, layout, displayOrder, isActive, publishAt, expireAt, items } =
      req.body;

    const existing = await prisma.collection.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: "Collection not found" });
    }

    const itemsArr = Array.isArray(items) ? items : null;

    const updated = await prisma.$transaction(async (tx) => {
      if (itemsArr !== null) {
        await tx.collectionItem.deleteMany({ where: { collectionId: id } });
      }

      return tx.collection.update({
        where: { id },
        data: {
          title: title !== undefined ? String(title).trim() : existing.title,
          subtitle: subtitle !== undefined ? (subtitle ? String(subtitle).trim() : null) : existing.subtitle,
          badge: badge !== undefined ? (badge ? String(badge).trim() : null) : existing.badge,
          layout: layout !== undefined ? (layout === "LANDSCAPE" ? "LANDSCAPE" : "PORTRAIT") : existing.layout,
          displayOrder:
            displayOrder !== undefined && Number.isFinite(Number(displayOrder))
              ? Number(displayOrder)
              : existing.displayOrder,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
          publishAt: publishAt !== undefined ? parseOptionalDate(publishAt) : existing.publishAt,
          expireAt: expireAt !== undefined ? parseOptionalDate(expireAt) : existing.expireAt,
          ...(itemsArr !== null
            ? {
                items: {
                  create: itemsArr.map((it: any, idx: number) => ({
                    videoId: it.kind === "SERIES" ? null : it.videoId || it.id || null,
                    seriesId: it.kind === "SERIES" ? it.seriesId || it.id || null : null,
                    sortOrder: idx + 1,
                  })),
                },
              }
            : {}),
        },
        include: { items: { orderBy: { sortOrder: "asc" } } },
      });
    });

    await invalidateVideoCache();
    res.json({ success: true, collection: updated });
  } catch (error) {
    console.error("Update Collection Error:", error);
    res.status(500).json({ error: "Failed to update collection" });
  }
};

/**
 * Admin Endpoint: Reorder editorial collections
 */
export const reorderCollections = async (req: Request, res: Response): Promise<any> => {
  try {
    const orderedIds: string[] = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];

    await prisma.$transaction(
      orderedIds.map((colId, idx) =>
        prisma.collection.updateMany({
          where: { id: String(colId) },
          data: { displayOrder: idx + 1 },
        })
      )
    );

    await invalidateVideoCache();
    res.json({ success: true, message: "Collections reordered" });
  } catch (error) {
    console.error("Reorder Collections Error:", error);
    res.status(500).json({ error: "Failed to reorder collections" });
  }
};

/**
 * Admin Endpoint: Delete Editorial Collection
 */
export const deleteCollection = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    await prisma.collection.delete({ where: { id } });
    await invalidateVideoCache();
    res.json({ success: true, message: "Collection deleted" });
  } catch (error) {
    console.error("Delete Collection Error:", error);
    res.status(500).json({ error: "Failed to delete collection" });
  }
};
