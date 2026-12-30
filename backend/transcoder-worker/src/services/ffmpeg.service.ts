import ffmpeg, { FfmpegCommand } from "fluent-ffmpeg";
import path from "path";
import fs from "fs-extra";
import { exec } from "child_process";
import util from "util";
import crypto from "crypto";
import { redisClient } from "../config/redis.js";
import { env } from "../config/env.js";

const execPromise = util.promisify(exec);

export const activeJobs = new Map<string, FfmpegCommand>();

export interface AudioTrackMetadata {
  index: number;
  languageCode: string;
  label: string;
  channels: number;
  isDefault: boolean;
}

export interface SubtitleTrackMetadata {
  index: number;
  languageCode: string;
  label: string;
  isDefault: boolean;
  vttFileName: string;
  playlistFileName: string;
}

export interface ExternalSubtitleInput {
  fileKey: string;
  language: string;
  label?: string;
}

export interface LocalExternalSubtitle {
  localPath: string;
  language: string;
  label?: string;
}

export interface TranscodeResult {
  audioTracks: AudioTrackMetadata[];
  subtitleTracks: SubtitleTrackMetadata[];
  durationSeconds: number;
  fps: number | null;
  maxResolution: string;
  hasFallbackPoster: boolean;
  isEncrypted: boolean;
  encoderUsed?: H264EncoderName;
}

export type H264EncoderName = "h264_nvenc" | "h264_qsv" | "libx264";

let cachedEncoderPromise: Promise<H264EncoderName> | null = null;

async function probeEncoder(encoder: H264EncoderName): Promise<boolean> {
  if (encoder === "libx264") return true;
  try {
    await execPromise(
      `ffmpeg -v error -f lavfi -i color=c=black:s=256x144:d=0.2 -c:v ${encoder} -f null -`,
      { timeout: 5000 }
    );
    return true;
  } catch {
    return false;
  }
}

export async function detectBestH264Encoder(): Promise<H264EncoderName> {
  const mode = env.TRANSCODE_HW_ACCEL;
  if (mode === "cpu" || mode === "libx264" || mode === "x264") {
    return "libx264";
  }
  if (mode === "nvenc" || mode === "h264_nvenc") {
    return (await probeEncoder("h264_nvenc")) ? "h264_nvenc" : "libx264";
  }
  if (mode === "qsv" || mode === "h264_qsv") {
    return (await probeEncoder("h264_qsv")) ? "h264_qsv" : "libx264";
  }

  if (!cachedEncoderPromise) {
    cachedEncoderPromise = (async (): Promise<H264EncoderName> => {
      if (await probeEncoder("h264_nvenc")) {
        console.log("🚀 Hardware encoder detected: h264_nvenc (NVIDIA NVENC)");
        return "h264_nvenc";
      }
      if (await probeEncoder("h264_qsv")) {
        console.log("🚀 Hardware encoder detected: h264_qsv (Intel QuickSync)");
        return "h264_qsv";
      }
      console.log("⚙️ Hardware encoder unavailable; using software libx264");
      return "libx264";
    })();
  }
  return cachedEncoderPromise;
}

const LANGUAGE_MAP: Record<string, string> = {
  hin: "Hindi",
  hi: "Hindi",
  eng: "English",
  en: "English",
  jpn: "Japanese",
  ja: "Japanese",
  tam: "Tamil",
  ta: "Tamil",
  tel: "Telugu",
  te: "Telugu",
  mal: "Malayalam",
  ml: "Malayalam",
  kan: "Kannada",
  kn: "Kannada",
  ben: "Bengali",
  bn: "Bengali",
  mar: "Marathi",
  mr: "Marathi",
  guj: "Gujarati",
  gu: "Gujarati",
  pan: "Punjabi",
  pa: "Punjabi",
  kor: "Korean",
  ko: "Korean",
  spa: "Spanish",
  es: "Spanish",
  fre: "French",
  fra: "French",
  fr: "French",
  ger: "German",
  deu: "German",
  de: "German",
  ita: "Italian",
  it: "Italian",
  por: "Portuguese",
  pt: "Portuguese",
  rus: "Russian",
  ru: "Russian",
  ara: "Arabic",
  ar: "Arabic",
  chi: "Chinese",
  zho: "Chinese",
  zh: "Chinese",
};

interface FfprobeStream {
  index?: number;
  codec_name?: string;
  channels?: number;
  disposition?: { default?: number };
  tags?: Record<string, string>;
}

const TEXT_SUBTITLE_CODECS = new Set([
  "subrip",
  "srt",
  "ass",
  "ssa",
  "mov_text",
  "webvtt",
  "text",
]);

const formatStreamLabel = (
  rawLangInput: string | undefined,
  rawTitleInput: string | undefined,
  fallbackPrefix: string,
  position: number,
  usedNames: Set<string>
): { label: string; languageCode: string } => {
  const rawLang = (rawLangInput || "und").trim().toLowerCase();
  const rawTitle = (rawTitleInput || "").trim();

  const mappedLang = LANGUAGE_MAP[rawLang];
  let baseName = mappedLang || (rawLang && rawLang !== "und" ? rawLang.toUpperCase() : "");

  if (rawTitle && !baseName) {
    baseName = rawTitle;
  } else if (rawTitle && baseName && !rawTitle.toLowerCase().includes(baseName.toLowerCase())) {
    baseName = `${baseName} (${rawTitle})`;
  } else if (!baseName) {
    baseName = `${fallbackPrefix} ${position + 1}`;
  }

  let uniqueName = baseName;
  let counter = 2;
  while (usedNames.has(uniqueName)) {
    uniqueName = `${baseName} (${counter})`;
    counter++;
  }
  usedNames.add(uniqueName);

  return {
    label: uniqueName.replace(/"/g, "'"),
    languageCode: rawLang || "und",
  };
};

export const probeAudioStreams = async (inputPath: string): Promise<AudioTrackMetadata[]> => {
  try {
    const command = `ffprobe -v quiet -print_format json -show_streams -select_streams a "${inputPath}"`;
    const { stdout } = await execPromise(command);
    const parsed = JSON.parse(stdout || "{}");
    const streams: FfprobeStream[] = Array.isArray(parsed.streams) ? parsed.streams : [];

    if (streams.length === 0) {
      console.warn("⚠️ No audio streams detected in input video; transcoding video-only HLS.");
      return [];
    }

    const usedNames = new Set<string>();
    const tracks: AudioTrackMetadata[] = streams.map((stream, position) => {
      const tags = stream.tags || {};
      const { label, languageCode } = formatStreamLabel(
        tags.language || tags.LANGUAGE,
        tags.title || tags.TITLE,
        "Audio",
        position,
        usedNames
      );
      return {
        index: position,
        languageCode,
        label,
        channels: stream.channels || 2,
        isDefault: stream.disposition?.default === 1 || position === 0,
      };
    });

    // Guarantee exactly one default audio track
    if (!tracks.some((t) => t.isDefault) && tracks.length > 0) {
      tracks[0].isDefault = true;
    }

    console.log(
      `🔊 Detected ${tracks.length} audio track(s): ${tracks.map((t) => `${t.label} [${t.languageCode}]`).join(", ")}`
    );
    return tracks;
  } catch (err) {
    const error = err as Error;
    console.warn("⚠️ Failed to probe audio streams, falling back to single default audio:", error.message);
    return [{ index: 0, languageCode: "und", label: "Default Audio", channels: 2, isDefault: true }];
  }
};

const getVideoDurationSeconds = async (inputPath: string): Promise<number> => {
  try {
    const command = `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${inputPath}"`;
    const { stdout } = await execPromise(command);
    const parsed = parseFloat((stdout || "").trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 600;
  } catch {
    return 600;
  }
};

const writeSubtitlePlaylist = async (
  outputDir: string,
  playlistFileName: string,
  vttFileName: string,
  durationSeconds: number
): Promise<void> => {
  const targetDuration = Math.max(Math.ceil(durationSeconds), 1);
  const content = [
    "#EXTM3U",
    "#EXT-X-VERSION:4",
    `#EXT-X-TARGETDURATION:${targetDuration}`,
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXT-X-PLAYLIST-TYPE:VOD",
    `#EXTINF:${durationSeconds.toFixed(3)},`,
    vttFileName,
    "#EXT-X-ENDLIST",
  ].join("\n");

  await fs.writeFile(path.join(outputDir, playlistFileName), content, "utf-8");
};

export const extractAndPackageSubtitles = async (
  inputPath: string,
  outputDir: string,
  externalSubtitles: LocalExternalSubtitle[] = []
): Promise<SubtitleTrackMetadata[]> => {
  const subtitleTracks: SubtitleTrackMetadata[] = [];
  const usedNames = new Set<string>();
  const durationSeconds = await getVideoDurationSeconds(inputPath);
  let outputIdx = 0;

  // 1. Extract embedded text-based subtitle streams from video container
  try {
    const probeCmd = `ffprobe -v quiet -print_format json -show_streams -select_streams s "${inputPath}"`;
    const { stdout } = await execPromise(probeCmd);
    const parsed = JSON.parse(stdout || "{}");
    const streams: FfprobeStream[] = Array.isArray(parsed.streams) ? parsed.streams : [];

    for (let position = 0; position < streams.length; position++) {
      const stream = streams[position];
      const codec = (stream.codec_name || "").toLowerCase();
      if (codec && !TEXT_SUBTITLE_CODECS.has(codec)) {
        console.warn(`⚠️ Skipping non-text subtitle stream #${position} (codec: ${codec})`);
        continue;
      }

      const tags = stream.tags || {};
      const { label, languageCode } = formatStreamLabel(
        tags.language || tags.LANGUAGE,
        tags.title || tags.TITLE,
        "Subtitle",
        outputIdx,
        usedNames
      );

      const vttFileName = `sub_${outputIdx}.vtt`;
      const playlistFileName = `sub_${outputIdx}.m3u8`;
      const vttPath = path.join(outputDir, vttFileName);

      try {
        await execPromise(`ffmpeg -y -i "${inputPath}" -map 0:s:${position} -c:s webvtt "${vttPath}"`);
        await writeSubtitlePlaylist(outputDir, playlistFileName, vttFileName, durationSeconds);
        subtitleTracks.push({
          index: outputIdx,
          languageCode,
          label,
          isDefault: stream.disposition?.default === 1 && subtitleTracks.length === 0,
          vttFileName,
          playlistFileName,
        });
        outputIdx++;
      } catch (err) {
        const error = err as Error;
        console.warn(`⚠️ Failed to extract embedded subtitle stream #${position}:`, error.message);
      }
    }
  } catch (err) {
    const error = err as Error;
    console.warn("⚠️ Embedded subtitle probe skipped:", error.message);
  }

  // 2. Package any external .srt / .vtt / .ass subtitles uploaded alongside the video
  for (const extSub of externalSubtitles) {
    const { label, languageCode } = formatStreamLabel(
      extSub.language,
      extSub.label,
      "Subtitle",
      outputIdx,
      usedNames
    );

    const vttFileName = `sub_${outputIdx}.vtt`;
    const playlistFileName = `sub_${outputIdx}.m3u8`;
    const vttPath = path.join(outputDir, vttFileName);

    try {
      await execPromise(`ffmpeg -y -i "${extSub.localPath}" -c:s webvtt "${vttPath}"`);
      await writeSubtitlePlaylist(outputDir, playlistFileName, vttFileName, durationSeconds);
      subtitleTracks.push({
        index: outputIdx,
        languageCode,
        label,
        isDefault: false,
        vttFileName,
        playlistFileName,
      });
      outputIdx++;
    } catch (err) {
      const error = err as Error;
      console.warn(`⚠️ Failed to convert external subtitle (${extSub.label || extSub.language}):`, error.message);
    }
  }

  if (subtitleTracks.length > 0) {
    console.log(
      `💬 Packaged ${subtitleTracks.length} subtitle track(s): ${subtitleTracks.map((t) => `${t.label} [${t.languageCode}]`).join(", ")}`
    );
  }

  return subtitleTracks;
};

const VIDEO_VARIANTS = [
  { name: "360p", height: 360, width: 640, bandwidth: 800000, bitrate: "800k", maxrate: "856k", bufsize: "1200k" },
  { name: "480p", height: 480, width: 854, bandwidth: 1400000, bitrate: "1400k", maxrate: "1498k", bufsize: "2100k" },
  { name: "720p", height: 720, width: 1280, bandwidth: 2800000, bitrate: "2800k", maxrate: "2996k", bufsize: "4200k" },
  { name: "1080p", height: 1080, width: 1920, bandwidth: 5000000, bitrate: "5000k", maxrate: "5350k", bufsize: "7500k" },
];

const selectActiveVariants = (effectiveHeight: number) => {
  const capped = VIDEO_VARIANTS.filter((v) => v.height <= effectiveHeight);
  return capped.length > 0 ? capped : [VIDEO_VARIANTS[0]];
};

const buildEncoderOptions = (
  encoder: H264EncoderName,
  variant: (typeof VIDEO_VARIANTS)[number],
  gopFrames: number,
  encryptionKeyInfoPath: string | null,
  outputDir: string,
  mapLabel: string
): string[] => {
  const common = [
    "-map", mapLabel,
    "-pix_fmt", "yuv420p",
    "-g", String(gopFrames),
    "-b:v", variant.bitrate,
    "-maxrate", variant.maxrate,
    "-bufsize", variant.bufsize,
    "-hls_time", "10",
    "-hls_list_size", "0",
    ...(encryptionKeyInfoPath ? ["-hls_key_info_file", encryptionKeyInfoPath] : []),
    "-hls_segment_filename", path.join(outputDir, `${variant.name}_%03d.ts`),
  ];

  if (encoder === "h264_nvenc") {
    return ["-preset", "p4", "-rc", "vbr", "-cq", "23", "-forced-idr", "1", "-no-scenecut", "1", ...common];
  }
  if (encoder === "h264_qsv") {
    return ["-preset", "faster", "-look_ahead", "0", ...common];
  }
  return ["-preset", "veryfast", "-keyint_min", String(gopFrames), "-sc_threshold", "0", ...common];
};

const writeThumbnailsVtt = async (
  outputDir: string,
  durationSeconds: number,
  intervalSeconds: number
): Promise<void> => {
  try {
    const cols = 10;
    const rows = 10;
    const cellW = 160;
    const cellH = 90;
    const cellsPerSheet = cols * rows;

    const generatedFiles = (await fs.readdir(outputDir))
      .filter((f) => /^sprites_\d+\.jpg$/i.test(f))
      .sort();

    if (generatedFiles.length === 0) {
      console.warn("⚠️ No inline sprite sheets were generated.");
      return;
    }

    const safeDuration = Math.max(1, Math.round(durationSeconds || 120));
    const formatVttTime = (secs: number): string => {
      const clamped = Math.max(0, secs);
      const hrs = Math.floor(clamped / 3600);
      const mins = Math.floor((clamped % 3600) / 60);
      const s = Math.floor(clamped % 60);
      const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
    };

    const totalFrames = Math.max(1, Math.ceil(safeDuration / intervalSeconds));
    let vttContent = "WEBVTT\n\n";

    for (let i = 0; i < totalFrames; i++) {
      const sheetIdx = Math.floor(i / cellsPerSheet);
      if (sheetIdx >= generatedFiles.length) break;
      const posInSheet = i % cellsPerSheet;
      const row = Math.floor(posInSheet / cols);
      const col = posInSheet % cols;

      const startSec = i * intervalSeconds;
      const endSec = Math.min(safeDuration, (i + 1) * intervalSeconds);
      const x = col * cellW;
      const y = row * cellH;

      vttContent += `${formatVttTime(startSec)} --> ${formatVttTime(endSec)}\n${generatedFiles[sheetIdx]}#xywh=${x},${y},${cellW},${cellH}\n\n`;
    }

    await fs.writeFile(path.join(outputDir, "thumbnails.vtt"), vttContent);
    console.log(
      `✅ Generated ${generatedFiles.length} inline sprite sheet(s) & thumbnails.vtt (${totalFrames} cues).`
    );
  } catch (err) {
    const error = err as Error;
    console.warn("⚠️ Scrubbing VTT generation skipped:", error.message);
  }
};

const cleanupPartialHlsArtifacts = async (outputDir: string): Promise<void> => {
  const files = await fs.readdir(outputDir).catch(() => []);
  await Promise.all(
    files
      .filter((f) => /\.(ts|m3u8)$/i.test(f) && !/^sub_/i.test(f) || /^sprites_\d+\.jpg$/i.test(f))
      .map((f) => fs.remove(path.join(outputDir, f)).catch(() => {}))
  );
};

const runSinglePassEncode = (
  videoId: string,
  inputPath: string,
  outputDir: string,
  encoder: H264EncoderName,
  activeVariants: typeof VIDEO_VARIANTS,
  audioTracks: AudioTrackMetadata[],
  gopFrames: number,
  intervalSeconds: number,
  encryptionKeyInfoPath: string | null
): Promise<void> => {
  return new Promise((resolve, reject) => {
    const command = ffmpeg(inputPath);
    activeJobs.set(videoId, command);

    const splitCount = activeVariants.length + 1;
    const splitLabels = activeVariants.map((v) => `[v_${v.name}]`).join("");
    const filterParts: string[] = [
      `[0:v:0]split=${splitCount}${splitLabels}[v_sprite]`,
    ];

    for (const variant of activeVariants) {
      filterParts.push(
        `[v_${variant.name}]scale=w='if(gt(iw/ih,${variant.width}/${variant.height})\\,min(iw\\,${variant.width})\\,-2)':h='if(gt(iw/ih,${variant.width}/${variant.height})\\,-2\\,min(ih\\,${variant.height}))':flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2[out_${variant.name}]`
      );
    }

    filterParts.push(
      `[v_sprite]fps=1/${intervalSeconds},scale=160:90:force_original_aspect_ratio=decrease,pad=160:90:(ow-iw)/2:(oh-ih)/2,format=yuv420p,tile=10x10[out_sprites]`
    );

    command.complexFilter(filterParts.join(";"));

    for (const variant of activeVariants) {
      command
        .output(path.join(outputDir, `${variant.name}.m3u8`))
        .noAudio()
        .videoCodec(encoder)
        .outputOptions(
          ...buildEncoderOptions(
            encoder,
            variant,
            gopFrames,
            encryptionKeyInfoPath,
            outputDir,
            `[out_${variant.name}]`
          )
        );
    }

    // Inline scrubbing preview sprite sheets in the exact same decode pass
    command
      .output(path.join(outputDir, "sprites_%03d.jpg"))
      .noAudio()
      .outputOptions("-map", "[out_sprites]", "-q:v", "4", "-fps_mode", "vfr");

    for (const track of audioTracks) {
      command
        .output(path.join(outputDir, `audio_${track.index}.m3u8`))
        .noVideo()
        .audioCodec("aac")
        .outputOptions(
          "-map", `0:a:${track.index}`,
          "-b:a", "128k",
          "-ac", "2",
          "-ar", "48000",
          "-hls_time", "10",
          "-hls_list_size", "0",
          "-hls_segment_filename", path.join(outputDir, `audio_${track.index}_%03d.ts`)
        );
    }

    command
      .on("start", (cmd: string) => console.log(`FFmpeg (${encoder}) started:`, cmd))
      .on("progress", (progress: { percent?: number }) => {
        if (progress.percent) {
          const pct = Math.min(97, Math.max(1, Math.round(progress.percent)));
          console.log(` processing ${videoId} [${encoder}]: ${pct}% done`);
          const payload = JSON.stringify({ videoId, percent: pct, status: "TRANSCODING" });
          redisClient.set(`transcode:progress:${videoId}`, payload, "EX", 3600).catch(() => {});
          redisClient.publish("transcode-progress", payload);
        }
      })
      .on("end", () => {
        activeJobs.delete(videoId);
        resolve();
      })
      .on("error", (err: Error) => {
        activeJobs.delete(videoId);
        reject(err);
      })
      .run();
  });
};

export const transcodeHLS = async (
  videoId: string,
  inputPath: string,
  outputDir: string,
  externalSubtitles: LocalExternalSubtitle[] = []
): Promise<TranscodeResult> => {
  await fs.ensureDir(outputDir);
  const [audioTracks, subtitleTracks, videoTechSpecs, preferredEncoder] = await Promise.all([
    probeAudioStreams(inputPath),
    extractAndPackageSubtitles(inputPath, outputDir, externalSubtitles),
    probeVideoTechnicalSpecs(inputPath),
    detectBestH264Encoder(),
  ]);

  const hasFallbackPoster = await generateFallbackPosterFrame(
    inputPath,
    outputDir,
    videoTechSpecs.durationSeconds
  );

  let encryptionKeyInfoPath: string | null = null;
  if (env.ENABLE_HLS_ENCRYPTION) {
    try {
      const encInfo = await createEncryptionKeyInfo(videoId, outputDir);
      encryptionKeyInfoPath = encInfo.keyInfoPath;
    } catch {
      encryptionKeyInfoPath = null;
    }
  }

  const activeVariants = selectActiveVariants(videoTechSpecs.effectiveHeight);
  const safeDuration = Math.max(1, Math.round(videoTechSpecs.durationSeconds || 120));
  const intervalSeconds = safeDuration <= 180 ? 2 : safeDuration <= 1800 ? 5 : 10;
  const gopFrames = Math.max(24, Math.min(120, Math.round((videoTechSpecs.fps || 24) * 2)));

  let encoderUsed: H264EncoderName = preferredEncoder;
  try {
    await runSinglePassEncode(
      videoId,
      inputPath,
      outputDir,
      preferredEncoder,
      activeVariants,
      audioTracks,
      gopFrames,
      intervalSeconds,
      encryptionKeyInfoPath
    );
  } catch (err: any) {
    if (preferredEncoder !== "libx264") {
      console.warn(
        `⚠️ Hardware encoder ${preferredEncoder} failed (${err?.message || err}). Falling back to libx264...`
      );
      await cleanupPartialHlsArtifacts(outputDir);
      encoderUsed = "libx264";
      await runSinglePassEncode(
        videoId,
        inputPath,
        outputDir,
        "libx264",
        activeVariants,
        audioTracks,
        gopFrames,
        intervalSeconds,
        encryptionKeyInfoPath
      );
    } else {
      const failPayload = JSON.stringify({
        videoId,
        percent: 0,
        status: "FAILED",
        error: err?.message || "Transcoding failed",
      });
      redisClient.set(`transcode:progress:${videoId}`, failPayload, "EX", 3600).catch(() => {});
      redisClient.publish("transcode-progress", failPayload);
      throw err;
    }
  }

  console.log(` Individual video, audio & inline sprites generated (${encoderUsed}). Creating master playlist...`);
  await fs.remove(path.join(outputDir, "enc.key")).catch(() => {});
  await fs.remove(path.join(outputDir, "enc.keyinfo")).catch(() => {});
  await createMasterPlaylist(outputDir, audioTracks, subtitleTracks, activeVariants);
  await writeThumbnailsVtt(outputDir, videoTechSpecs.durationSeconds, intervalSeconds);

  const uploadingPayload = JSON.stringify({ videoId, percent: 98, status: "UPLOADING" });
  redisClient.set(`transcode:progress:${videoId}`, uploadingPayload, "EX", 3600).catch(() => {});
  redisClient.publish("transcode-progress", uploadingPayload);

  return {
    audioTracks,
    subtitleTracks,
    durationSeconds: videoTechSpecs.durationSeconds,
    fps: videoTechSpecs.fps,
    maxResolution: videoTechSpecs.maxResolution,
    hasFallbackPoster,
    isEncrypted: Boolean(encryptionKeyInfoPath),
    encoderUsed,
  };
};

const createMasterPlaylist = async (
  outputDir: string,
  audioTracks: AudioTrackMetadata[] = [],
  subtitleTracks: SubtitleTrackMetadata[] = [],
  variants: typeof VIDEO_VARIANTS = VIDEO_VARIANTS
): Promise<void> => {
  const hasAudio = audioTracks.length > 0;
  const hasSubtitles = subtitleTracks.length > 0;
  const lines: string[] = [
    "#EXTM3U",
    hasAudio || hasSubtitles ? "#EXT-X-VERSION:4" : "#EXT-X-VERSION:3",
  ];

  if (hasAudio) {
    let defaultAssigned = false;
    for (const track of audioTracks) {
      const isDefault = track.isDefault && !defaultAssigned;
      if (isDefault) defaultAssigned = true;

      lines.push(
        `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio-tracks",NAME="${track.label}",LANGUAGE="${track.languageCode}",DEFAULT=${isDefault ? "YES" : "NO"},AUTOSELECT=YES,URI="audio_${track.index}.m3u8"`
      );
    }
  }

  if (hasSubtitles) {
    for (const sub of subtitleTracks) {
      lines.push(
        `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${sub.label}",LANGUAGE="${sub.languageCode}",DEFAULT=${sub.isDefault ? "YES" : "NO"},AUTOSELECT=YES,FORCED=NO,URI="${sub.playlistFileName}"`
      );
    }
  }

  for (const variant of variants) {
    const attrs = [
      `BANDWIDTH=${variant.bandwidth}`,
      `RESOLUTION=${variant.width}x${variant.height}`,
    ];
    if (hasAudio) attrs.push(`AUDIO="audio-tracks"`);
    if (hasSubtitles) attrs.push(`SUBTITLES="subs"`);

    lines.push(`#EXT-X-STREAM-INF:${attrs.join(",")}`, `${variant.name}.m3u8`);
  }

  await fs.writeFile(path.join(outputDir, "master.m3u8"), lines.join("\n"));
};

export const deriveHlsEncryptionKey = (videoId: string): Buffer => {
  return crypto.createHmac("sha256", env.HLS_DRM_SECRET).update(videoId).digest().subarray(0, 16);
};

export const createEncryptionKeyInfo = async (
  videoId: string,
  outputDir: string
): Promise<{ keyInfoPath: string; keyBytes: Buffer }> => {
  try {
    const keyPath = path.join(outputDir, "enc.key");
    const keyInfoPath = path.join(outputDir, "enc.keyinfo");
    const keyBytes = deriveHlsEncryptionKey(videoId);
    await fs.writeFile(keyPath, keyBytes);

    const keyUri = `${env.API_GATEWAY_URL}/api/videos/hls-key/${videoId}`;
    const keyInfoContent = `${keyUri}\n${keyPath}`;
    await fs.writeFile(keyInfoPath, keyInfoContent);

    console.log(`🔐 AES-128 HLS Encryption Key Info created for video ${videoId}`);
    return { keyInfoPath, keyBytes };
  } catch (err) {
    const error = err as Error;
    console.error("AES-128 HLS Key Generation Error:", error.message);
    throw error;
  }
};

export const validateVideoFile = async (filePath: string): Promise<boolean> => {
  try {
    const command = `ffprobe -v error -select_streams v:0 -show_entries stream=codec_type -show_format "${filePath}"`;
    const { stdout } = await execPromise(command);

    const hasVideo = stdout.includes("codec_type=video");
    const hasDuration = stdout.includes("duration=");

    if (!hasVideo || !hasDuration) {
      throw new Error("File is missing a valid video stream or duration.");
    }

    console.log("🔍 File Validation Passed.");
    return true;
  } catch (error) {
    const err = error as Error;
    console.error("❌ FFprobe Validation Failed:", err.message);
    return false;
  }
};

const parseFpsRatio = (rateStr?: string): number | null => {
  if (!rateStr) return null;
  const parts = rateStr.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num / den)) {
      return Math.round(num / den);
    }
  }
  const direct = Number(rateStr);
  return Number.isFinite(direct) && direct > 0 ? Math.round(direct) : null;
};

const probeVideoTechnicalSpecs = async (
  inputPath: string
): Promise<{ durationSeconds: number; fps: number | null; effectiveHeight: number; maxResolution: string }> => {
  try {
    const command = `ffprobe -v quiet -print_format json -show_streams -select_streams v:0 -show_format "${inputPath}"`;
    const { stdout } = await execPromise(command);
    const parsed = JSON.parse(stdout || "{}");
    const stream = Array.isArray(parsed.streams) ? parsed.streams[0] || {} : {};
    const durationSeconds = Math.max(0, Math.round(Number(parsed.format?.duration) || 0));
    const fps = parseFpsRatio(stream.avg_frame_rate || stream.r_frame_rate);
    const srcWidth = Number(stream.width) || 1920;
    const srcHeight = Number(stream.height) || 1080;

    // Account for 2.39:1 cinemascope crops (e.g. 1920x800) so widescreen 1080p stays 1080p
    const widthMappedHeight =
      srcWidth >= 1900 ? 1080 : srcWidth >= 1260 ? 720 : srcWidth >= 840 ? 480 : 360;
    const effectiveHeight = Math.max(srcHeight, widthMappedHeight);

    const maxResolution =
      effectiveHeight >= 1080
        ? "1080p"
        : effectiveHeight >= 720
        ? "720p"
        : effectiveHeight >= 480
        ? "480p"
        : "360p";

    return { durationSeconds, fps, effectiveHeight, maxResolution };
  } catch {
    return { durationSeconds: 0, fps: null, effectiveHeight: 1080, maxResolution: "1080p" };
  }
};

const generateFallbackPosterFrame = async (
  inputPath: string,
  outputDir: string,
  durationSeconds: number
): Promise<boolean> => {
  try {
    const posterPath = path.join(outputDir, "poster.jpg");
    const captureAt = durationSeconds > 12 ? Math.min(Math.floor(durationSeconds * 0.15), 25) : 1;
    await execPromise(
      `ffmpeg -y -ss ${captureAt} -i "${inputPath}" -vframes 1 -vf "scale='min(1280,iw)':-2" -q:v 3 "${posterPath}"`
    );
    return await fs.pathExists(posterPath);
  } catch (err) {
    const error = err as Error;
    console.warn("⚠️ Fallback poster frame generation skipped:", error.message);
    return false;
  }
};
