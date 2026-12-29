import fs from "fs-extra";
import path from "path";

export const createJobDirectory = async (videoId: string): Promise<string> => {
    const jobDir = path.join(process.cwd(), "temp", videoId);
    await fs.ensureDir(jobDir);
    return jobDir;
};

export const cleanupJobDirectory = async (jobDir: string): Promise<void> => {
    try {
        if (jobDir && jobDir.includes("temp")) {
            await fs.remove(jobDir);
            console.log(`✅ Cleaned up temp directory: ${jobDir}`);
        }
    } catch (error) {
        const err = error as Error;
        console.error(`❌ Failed to cleanup ${jobDir}:`, err.message);
    }
};
