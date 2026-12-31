import path from "path";
import {
  downloadVideoFromS3,
  SegmentUploadPipeline,
  deleteFileFromS3,
  fileExistsInS3,
} from "../services/s3.service.js";
import { redisClient } from "../config/redis.js";
import {
  ExternalSubtitleInput,
  LocalExternalSubtitle,
  transcodeHLS,
  validateVideoFile,
} from "../services/ffmpeg.service.js";
import {
  cleanupJobDirectory,
  createJobDirectory,
} from "../utils/file-system.js";
import { emitTranscoderEvent, emitTranscoderDLQEvent } from "../events/transcoder.producer.js";
import { context, getTracer, propagation } from "../config/tracing.js";

export const processVideoJob = async (
  videoId: string,
  s3Key: string,
  externalSubtitles: ExternalSubtitleInput[] = [],
  traceparent?: string
): Promise<string> => {
  const parentCtx = traceparent
    ? propagation.extract(context.active(), { traceparent })
    : context.active();
  const tracer = getTracer("transcoder-worker");

  return context.with(parentCtx, () =>
    tracer.startActiveSpan(`transcode.video ${videoId}`, async (rootSpan) => {
      try {
        rootSpan.setAttribute("video.id", videoId);
        rootSpan.setAttribute("video.s3_key", s3Key);
        return await executeVideoJob(videoId, s3Key, externalSubtitles);
      } catch (err: any) {
        rootSpan.recordException(err);
        throw err;
      } finally {
        rootSpan.end();
      }
    })
  );
};

const executeVideoJob = async (
  videoId: string,
  s3Key: string,
  externalSubtitles: ExternalSubtitleInput[] = []
): Promise<string> => {
  const destinationFolder = `processed/${videoId}`;
  const masterPlaylistKey = `${destinationFolder}/master.m3u8`;

  // Idempotency guard: skip if already READY in Redis or output manifest already exists in S3
  try {
    const progressRaw = await redisClient.get(`transcode:progress:${videoId}`);
    if (progressRaw) {
      const progress = JSON.parse(progressRaw);
      if (progress?.status === "COMPLETED" || progress?.status === "READY") {
        console.log(`⏭️ Skipping transcode for ${videoId}: already marked ${progress.status}.`);
        return masterPlaylistKey;
      }
    }
  } catch {
    // Non-fatal: continue to S3 check
  }

  if (await fileExistsInS3(masterPlaylistKey)) {
    console.log(`⏭️ Skipping transcode for ${videoId}: ${masterPlaylistKey} already exists in S3.`);
    return masterPlaylistKey;
  }

  console.log(`🎬 Starting Job: ${videoId}`);

  const jobDir = await createJobDirectory(videoId);
  const inputPath = path.join(jobDir, "input.mp4");
  const outputDir = path.join(jobDir, "hls_output");

  try {
    console.log(`Downloading raw video: ${s3Key}...`);
    await downloadVideoFromS3(inputPath, s3Key);

    const isValid = await validateVideoFile(inputPath);
    if (!isValid) {
      const failureReason = "FFprobe validation failed: Not a valid video file.";
      await emitTranscoderEvent("TRANSCODING_FAILED", {
        videoId: videoId,
        reason: failureReason,
      });
      await emitTranscoderDLQEvent({
        videoId: videoId,
        s3Key: s3Key,
        reason: failureReason,
        phase: "VALIDATION",
      }).catch(() => {});
      throw new Error("Invalid video file - aborting job.");
    }

    const localExternalSubtitles: LocalExternalSubtitle[] = [];
    for (let i = 0; i < externalSubtitles.length; i++) {
      const sub = externalSubtitles[i];
      if (!sub?.fileKey) continue;
      const ext = path.extname(sub.fileKey) || ".srt";
      const localSubPath = path.join(jobDir, `ext_sub_${i}${ext}`);
      try {
        console.log(`Downloading external subtitle: ${sub.fileKey}...`);
        await downloadVideoFromS3(localSubPath, sub.fileKey);
        localExternalSubtitles.push({
          localPath: localSubPath,
          language: sub.language || "und",
          label: sub.label,
        });
      } catch (err) {
        const error = err as Error;
        console.warn(`⚠️ Failed to download external subtitle ${sub.fileKey}:`, error.message);
      }
    }

    const uploadPipeline = new SegmentUploadPipeline(outputDir, destinationFolder);
    uploadPipeline.start();

    console.log(
      `Transcoding ${videoId} to source-capped HLS (single-decode + inline sprites + streaming S3 upload)...`
    );
    let transcodeResult;
    try {
      transcodeResult = await transcodeHLS(
        videoId,
        inputPath,
        outputDir,
        localExternalSubtitles
      );
    } catch (err) {
      await uploadPipeline.stop().catch(() => {});
      throw err;
    }

    const {
      audioTracks,
      subtitleTracks,
      durationSeconds,
      fps,
      maxResolution,
      hasFallbackPoster,
      isEncrypted,
    } = transcodeResult;

    console.log(`Flushing remaining HLS manifests & segments to S3: ${destinationFolder}...`);
    const uploadedCount = await uploadPipeline.stopAndFlushRemaining();
    console.log(`✅ Uploaded ${uploadedCount} HLS/sprite asset(s) to S3.`);

    console.log(`Cleaning up S3: Deleting raw video & raw external subtitle files...`);
    await deleteFileFromS3(s3Key);
    for (const sub of externalSubtitles) {
      if (sub?.fileKey) {
        await deleteFileFromS3(sub.fileKey).catch(() => {});
      }
    }

    const fallbackPosterKey = hasFallbackPoster ? `${destinationFolder}/poster.jpg` : null;

    console.log(`📢 Emitting Finish Event for ${videoId}`);

    await emitTranscoderEvent("TRANSCODING_FINISHED", {
      videoId: videoId,
      hlsKey: masterPlaylistKey,
      audioTracks,
      subtitleTracks,
      durationSeconds,
      fps,
      maxResolution,
      fallbackPosterKey,
      isEncrypted: Boolean(isEncrypted),
    });

    console.log(`✅ Success! Video ${videoId} is now available in HLS.`);
    return masterPlaylistKey;
  } catch (error) {
    const err = error as Error;
    console.error(`❌ Job Failed for Video ${videoId}:`, err.message);
    await emitTranscoderDLQEvent({
      videoId: videoId,
      s3Key: s3Key,
      error: err.message,
      phase: "TRANSCODING_OR_UPLOAD",
    }).catch(() => {});
    throw error;
  } finally {
    await cleanupJobDirectory(jobDir);
  }
};
