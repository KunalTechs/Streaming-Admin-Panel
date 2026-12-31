import { consumer, ensureVideoTopics } from "../config/kafka.js";
import prisma from "../config/prisma.js";
import { invalidateVideoCache, videoRedis } from "../config/redis.js";
import { claimEvent } from "../utils/claimEvent.js";
import { emitVideoDLQEvent } from "./videoservice.producer.js";
import { logger } from "../utils/logger.js";

export interface AdminDeletionPayload {
    deletedAdminId: string;
    newOwnerId?: string;
}

const handleAdminDeletion = async (data: AdminDeletionPayload): Promise<void> => {
  const { deletedAdminId, newOwnerId } = data;

  if (newOwnerId) {
    try {
      await prisma.video.updateMany({
        where: { authorId: deletedAdminId },
        data: { authorId: newOwnerId },
      });
      console.log(`Videos reassigned to ${newOwnerId}`);
    } catch (error) {
      const err = error as Error;
      console.warn("delete admin transfer error:", err.message);
    }
  } else {
    try {
      await prisma.video.updateMany({
        where: { authorId: deletedAdminId },
        data: {
          adminDeletedAt: new Date(),
        },
      });
      console.log(`Videos marked for deletion after 5 days.`);
    } catch (error) {
      const err = error as Error;
      console.warn("delete admin content error:", err.message);
    }
  }
};

export const initVideoServiceConsumers = async (): Promise<void> => {
  const topics = [
    "admin-events",
    "category-events",
    "video-events",
  ];
  await ensureVideoTopics(topics);
  await consumer.connect();

  await consumer.subscribe({
    topics,
    fromBeginning: false,
  });

  logger.info("Video Service Consumer listening on separate topics");

  await consumer.run({
    eachMessage: async ({ topic, message }) => {
      if (!message.value) return;

      let payload: any;
      try {
        payload = JSON.parse(message.value.toString());
      } catch (parseErr) {
        const err = parseErr as Error;
        logger.error({ topic, err: err.message }, "Invalid JSON in video-service consumer");
        await emitVideoDLQEvent({
          topic,
          reason: "INVALID_JSON",
          error: err.message,
          rawMessage: message.value.toString().slice(0, 1000),
        }).catch(() => {});
        return;
      }

      const eventName = payload.event || payload.type;
      const data = payload.data || payload;
      const headerEventId =
        message.headers?.eventId && Buffer.isBuffer(message.headers.eventId)
          ? message.headers.eventId.toString()
          : typeof message.headers?.eventId === "string"
          ? message.headers.eventId
          : undefined;
      const eventId: string =
        payload.eventId ||
        data?.eventId ||
        headerEventId ||
        `${topic}:${eventName}:${data?.videoId || data?.id || message.offset}`;

      const processMessage = async () => {
        if (topic === "admin-events") {
          if (eventName === "ADMIN_CREATED" || eventName === "ADMIN_REGISTERED") {
            await prisma.admin.upsert({
              where: { id: data.id },
              update: {
                username: data.username,
                email: data.email,
              },
              create: {
                id: data.id,
                username: data.username,
                email: data.email,
              },
            });
            console.log(`👤 Admin Synced from admin-events: ${data.username}`);
          } else if (eventName === "ADMIN_DELETED") {
            await handleAdminDeletion(data as AdminDeletionPayload);
          }
        }
        else if (topic === "category-events") {
          if (eventName === "CATEGORY_DELETED") {
            await prisma.video.updateMany({
              where: { categoryId: data.id },
              data: { categoryId: null },
            });
            console.log(`✅ Unlinked videos from deleted category: ${data.id}`);
          }
        }
        else if (topic === "video-events") {
          if (eventName === "TRANSCODING_FINISHED") {
            const {
              videoId,
              hlsKey,
              durationSeconds,
              fps,
              maxResolution,
              audioTracks,
              subtitleTracks,
              fallbackPosterKey,
              isEncrypted,
            } = data;

            if (!videoId) return;

            console.log(`🎬 Transcoding complete for ${videoId}. Updating URL & technical specs...`);
            const storageBase = process.env.CLOUDFRONT_URL || "http://localhost:9000/videos";
            const hlsUrl = `${storageBase}/${hlsKey}`;
            const existingVideo = await prisma.video.findUnique({ where: { id: videoId } });
            if (!existingVideo) {
              console.warn(`⚠️ Skipping TRANSCODING_FINISHED for deleted/missing video ${videoId}`);
              return;
            }

            const formatAutoDuration = (secs?: number): string | null => {
              if (!secs || secs <= 0) return null;
              const h = Math.floor(secs / 3600);
              const m = Math.floor((secs % 3600) / 60);
              const s = secs % 60;
              if (h > 0) return `${h}h ${m}m`;
              if (m > 0) return `${m}m${s > 0 && m < 10 ? ` ${s}s` : ""}`;
              return `${s}s`;
            };

            const audioLanguages = Array.isArray(audioTracks)
              ? audioTracks.map((t: any) => t?.label).filter(Boolean)
              : undefined;
            const subtitleLanguages = Array.isArray(subtitleTracks)
              ? subtitleTracks.map((t: any) => t?.label).filter(Boolean)
              : undefined;
            const parsedDuration =
              typeof durationSeconds === "number" && durationSeconds > 0
                ? Math.round(durationSeconds)
                : undefined;

            const updated = await prisma.video.updateMany({
              where: { id: videoId },
              data: {
                url: hlsUrl,
                hlsUrl: hlsUrl,
                status: "READY",
                isProcessed: true,
                ...(parsedDuration ? { durationSeconds: parsedDuration } : {}),
                ...(!existingVideo.durationLabel && parsedDuration
                  ? { durationLabel: formatAutoDuration(parsedDuration) }
                  : {}),
                ...(typeof fps === "number" && fps > 0 ? { fps: Math.round(fps) } : {}),
                ...(maxResolution ? { maxResolution: String(maxResolution) } : {}),
                ...(audioLanguages ? { audioLanguages } : {}),
                ...(subtitleLanguages ? { subtitleLanguages } : {}),
                ...(typeof isEncrypted === "boolean" ? { isEncrypted } : {}),
                ...(!existingVideo.thumbnailUrl && fallbackPosterKey
                  ? { thumbnailUrl: `${storageBase}/${fallbackPosterKey}` }
                  : {}),
              },
            });
            if (updated.count === 0) {
              console.warn(`⚠️ Video ${videoId} was deleted before TRANSCODING_FINISHED could apply.`);
              return;
            }
            await invalidateVideoCache();
            if (videoRedis.status === "ready") {
              const doneMsg = JSON.stringify({
                videoId,
                percent: 100,
                status: "COMPLETED",
                resolution: maxResolution || "1080p",
              });
              await videoRedis.set(`transcode:progress:${videoId}`, doneMsg, "EX", 3600).catch(() => {});
              await videoRedis.publish("transcode-progress", doneMsg).catch(() => {});
            }
            logger.info({ videoId }, "Video is now LIVE");

          } else if (eventName === "TRANSCODING_FAILED") {
            const { videoId, reason } = data;
            if (!videoId) return;
            logger.error({ videoId, reason }, "Video failed processing");

            const updated = await prisma.video.updateMany({
              where: { id: videoId },
              data: {
                status: "FAILED",
                description: `Error: ${reason}`,
              },
            });
            if (updated.count === 0) {
              console.warn(`⚠️ Skipping TRANSCODING_FAILED for deleted/missing video ${videoId}`);
              return;
            }
            if (videoRedis.status === "ready") {
              const failMsg = JSON.stringify({
                videoId,
                percent: 0,
                status: "FAILED",
                error: reason,
              });
              await videoRedis.set(`transcode:progress:${videoId}`, failMsg, "EX", 3600).catch(() => {});
              await videoRedis.publish("transcode-progress", failMsg).catch(() => {});
            }
            console.log(`❌ Updated status to FAILED for video ${videoId}`);
          }
        }
      };

      try {
        if (videoRedis.status === "ready") {
          const { claimed } = await claimEvent(videoRedis, "video-service", eventId, 300, processMessage);
          if (!claimed) {
            console.log(`🔒 Duplicate event ${eventId} skipped in video-service.`);
          }
        } else {
          await processMessage();
        }
      } catch (error) {
        const err = error as Error;
        console.warn(`⚠️ Sync skipped or failed for topic ${topic}:`, err.message);
      }
    },
  });
};
