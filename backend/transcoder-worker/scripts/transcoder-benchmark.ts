import os from "os";
import path from "path";
import util from "util";
import { exec } from "child_process";
import fs from "fs-extra";
import { transcodeHLS } from "../src/services/ffmpeg.service.js";
import { redisClient } from "../src/config/redis.js";

const execPromise = util.promisify(exec);

const CLIP_DURATION_SEC = 10;

async function main(): Promise<void> {
  const benchRoot = path.join(os.tmpdir(), `velorix-transcoder-bench-${Date.now()}`);
  const inputPath = path.join(benchRoot, "sample_1080p_10s.mp4");
  const outSingle = path.join(benchRoot, "out_single");
  const outPar1 = path.join(benchRoot, "out_par_1");
  const outPar2 = path.join(benchRoot, "out_par_2");

  console.log("=== Velorix Transcoder Worker CPU & Concurrency Benchmark ===");
  console.log(`Host CPUs: ${os.cpus().length} logical cores (${os.cpus()[0]?.model || "unknown"})`);
  console.log(`Source clip: ${CLIP_DURATION_SEC}s 1920x1080 @ 30fps + stereo AAC audio -> 4 ABR variants (360p/480p/720p/1080p)`);

  try {
    await fs.ensureDir(benchRoot);

    console.log("\n[0/3] Generating synthetic 1080p sample input via FFmpeg...");
    const genStart = Date.now();
    await execPromise(
      `ffmpeg -y -f lavfi -i testsrc2=size=1920x1080:rate=30:duration=${CLIP_DURATION_SEC} -f lavfi -i sine=frequency=440:duration=${CLIP_DURATION_SEC} -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -b:a 128k "${inputPath}"`
    );
    const stat = await fs.stat(inputPath);
    console.log(
      `Generated ${(stat.size / (1024 * 1024)).toFixed(2)} MB input in ${((Date.now() - genStart) / 1000).toFixed(2)}s`
    );

    // 1. Concurrency = 1 (Default production TRANSCODER_CONCURRENCY=1)
    console.log("\n[1/3] Running Concurrency=1 ABR transcode (10s source)...");
    const t1Start = Date.now();
    const res1 = await transcodeHLS(`bench-single-${Date.now()}`, inputPath, outSingle);
    const t1Sec = (Date.now() - t1Start) / 1000;
    const speed1 = CLIP_DURATION_SEC / t1Sec;
    const out1Files = await fs.readdir(outSingle);
    let out1Bytes = 0;
    for (const f of out1Files) {
      out1Bytes += (await fs.stat(path.join(outSingle, f))).size;
    }

    console.log(
      `Concurrency=1 Result: wall=${t1Sec.toFixed(2)}s | encode_speed=${speed1.toFixed(2)}x realtime | output=${(
        out1Bytes /
        (1024 * 1024)
      ).toFixed(2)} MB (${out1Files.length} HLS files) | maxRes=${res1.maxResolution}`
    );

    // 2. Concurrency = 2 (Parallel FFmpeg jobs)
    console.log("\n[2/3] Running Concurrency=2 parallel ABR transcodes (2 x 10s sources)...");
    const t2Start = Date.now();
    await Promise.all([
      transcodeHLS(`bench-par1-${Date.now()}`, inputPath, outPar1),
      transcodeHLS(`bench-par2-${Date.now()}`, inputPath, outPar2),
    ]);
    const t2Sec = (Date.now() - t2Start) / 1000;
    const combinedSpeed2 = (CLIP_DURATION_SEC * 2) / t2Sec;
    const speedupVsSeq = (t1Sec * 2) / t2Sec;

    console.log(
      `Concurrency=2 Result: wall=${t2Sec.toFixed(2)}s for 2 jobs | aggregate_speed=${combinedSpeed2.toFixed(
        2
      )}x realtime | throughput_gain=${speedupVsSeq.toFixed(2)}x vs serial`
    );

    console.log("\n[3/3] Summary Estimate for 1-Hour (3600s) 1080p Movie:");
    console.log(`- At Concurrency=1: ~${(3600 / speed1 / 60).toFixed(1)} min per movie`);
    console.log(`- At Concurrency=2: ~${(3600 / (combinedSpeed2 / 2) / 60).toFixed(1)} min per movie (~${combinedSpeed2.toFixed(2)}x aggregate realtime across 2 parallel jobs)`);
  } finally {
    await fs.remove(benchRoot).catch(() => {});
    await redisClient.quit().catch(() => {});
    console.log("\nCleaned up temporary benchmark directory.");
  }
}

main().catch((err) => {
  console.error("Transcoder benchmark failed:", err);
  process.exit(1);
});
