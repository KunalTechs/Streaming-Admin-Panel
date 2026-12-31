import mysql from "mysql2/promise";
import { env } from "./env.js";

export const dbPool = env.DATABASE_URL
    ? mysql.createPool(env.DATABASE_URL)
    : mysql.createPool({
          host: env.MYSQL_HOST,
          port: env.MYSQL_PORT,
          user: env.MYSQL_USER,
          password: env.MYSQL_PASSWORD,
          database: env.MYSQL_DATABASE,
          waitForConnections: true,
          connectionLimit: 10,
          queueLimit: 0,
      });

export const initDB = async (): Promise<void> => {
    try {
        await dbPool.query(`
            CREATE TABLE IF NOT EXISTS video_progress (
                user_id VARCHAR(255) NOT NULL,
                video_id VARCHAR(255) NOT NULL,
                progress_seconds INT NOT NULL DEFAULT 0,
                duration_seconds INT NOT NULL DEFAULT 0,
                last_event_ts BIGINT NOT NULL DEFAULT 0,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, video_id)
            );
        `);
        const [cols] = await dbPool.query<any[]>(
            "SHOW COLUMNS FROM video_progress LIKE 'duration_seconds'"
        );
        if (!Array.isArray(cols) || cols.length === 0) {
            await dbPool.query(
                "ALTER TABLE video_progress ADD COLUMN duration_seconds INT NOT NULL DEFAULT 0"
            );
        }
        const [tsCols] = await dbPool.query<any[]>(
            "SHOW COLUMNS FROM video_progress LIKE 'last_event_ts'"
        );
        if (!Array.isArray(tsCols) || tsCols.length === 0) {
            await dbPool.query(
                "ALTER TABLE video_progress ADD COLUMN last_event_ts BIGINT NOT NULL DEFAULT 0"
            );
        }
        console.log("✅ video_progress table initialized in MySQL");

        await dbPool.query(`
            CREATE TABLE IF NOT EXISTS user_watchlist (
                profile_id VARCHAR(255) NOT NULL,
                video_id VARCHAR(255) NOT NULL,
                title VARCHAR(500) NULL,
                description TEXT NULL,
                thumbnail_url TEXT NULL,
                hls_url TEXT NULL,
                url TEXT NULL,
                tags JSON NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (profile_id, video_id)
            );
        `);
        console.log("✅ user_watchlist table initialized in MySQL");

        await dbPool.query(`
            CREATE TABLE IF NOT EXISTS video_reactions (
                video_id VARCHAR(255) NOT NULL,
                profile_id VARCHAR(255) NOT NULL,
                emoji_key VARCHAR(32) NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (video_id, profile_id)
            );
        `);
        console.log("✅ video_reactions table initialized in MySQL");
    } catch (err) {
        const error = err as Error;
        console.error("❌ Failed to initialize engagement DB tables:", error.message);
    }
};
