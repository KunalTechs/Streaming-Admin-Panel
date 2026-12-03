const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { S3Client, PutObjectCommand } = require('./backend/file-service/node_modules/@aws-sdk/client-s3');
const mysql = require('./backend/engagement-service/node_modules/mysql2/promise');

const VIDEO_ID = 'b7f31687-b63c-4de0-b05b-edbbd5b9bc9d';
const INPUT_PATH = path.resolve(__dirname, `backend/transcoder-worker/temp/${VIDEO_ID}/input.mp4`);
const OUTPUT_DIR = path.resolve(__dirname, `backend/transcoder-worker/temp/${VIDEO_ID}/hls_output`);

const s3 = new S3Client({
  region: 'us-east-1',
  endpoint: 'http://localhost:9000',
  forcePathStyle: true,
  credentials: {
    accessKeyId: 'minioadmin',
    secretAccessKey: 'minioadmin',
  },
});

async function main() {
  console.log('🎬 1. Preparing HLS output directory...');
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  // 10 minutes of high quality video for quick transcoding & testing
  const DURATION = 600; 

  console.log('🎥 2. Encoding 360p HLS variant...');
  execSync(
    `ffmpeg -i "${INPUT_PATH}" -t ${DURATION} -y -map 0:v:0 -map 0:a:0 ` +
    `-vf "scale=-2:360" -c:v libx264 -preset veryfast -b:v 800k -c:a aac -b:a 128k ` +
    `-hls_time 6 -hls_list_size 0 "${path.join(OUTPUT_DIR, '360p.m3u8')}"`,
    { stdio: 'inherit' }
  );

  console.log('🎥 3. Encoding 480p HLS variant...');
  execSync(
    `ffmpeg -i "${INPUT_PATH}" -t ${DURATION} -y -map 0:v:0 -map 0:a:0 ` +
    `-vf "scale=-2:480" -c:v libx264 -preset veryfast -b:v 1400k -c:a aac -b:a 128k ` +
    `-hls_time 6 -hls_list_size 0 "${path.join(OUTPUT_DIR, '480p.m3u8')}"`,
    { stdio: 'inherit' }
  );

  console.log('🎥 4. Encoding 720p HD HLS variant...');
  execSync(
    `ffmpeg -i "${INPUT_PATH}" -t ${DURATION} -y -map 0:v:0 -map 0:a:0 ` +
    `-vf "scale=-2:720" -c:v libx264 -preset veryfast -b:v 2500k -c:a aac -b:a 128k ` +
    `-hls_time 6 -hls_list_size 0 "${path.join(OUTPUT_DIR, '720p.m3u8')}"`,
    { stdio: 'inherit' }
  );

  console.log('📝 5. Writing master.m3u8 playlist...');
  const masterContent = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
360p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=854x480
480p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720
720p.m3u8
`;
  await fs.promises.writeFile(path.join(OUTPUT_DIR, 'master.m3u8'), masterContent);

  console.log('☁️ 6. Uploading HLS chunks & playlists to MinIO...');
  const files = await fs.promises.readdir(OUTPUT_DIR);
  for (const file of files) {
    const filePath = path.join(OUTPUT_DIR, file);
    const fileBuffer = await fs.promises.readFile(filePath);
    const key = `processed/${VIDEO_ID}/${file}`;
    const contentType = file.endsWith('.m3u8') ? 'application/x-mpegURL' : 'video/MP2T';

    await s3.send(
      new PutObjectCommand({
        Bucket: 'videos',
        Key: key,
        Body: fileBuffer,
        ContentType: contentType,
      })
    );
  }
  console.log(`✅ Uploaded ${files.length} HLS files to MinIO bucket 'videos'!`);

  console.log('🗄️ 7. Updating MySQL database record to READY...');
  const connection = await mysql.createConnection({
    host: 'localhost',
    port: 3307,
    user: 'root',
    password: 'rootpassword',
    database: 'stream_video_db',
  });

  const hlsUrl = `http://localhost:9000/videos/processed/${VIDEO_ID}/master.m3u8`;
  const thumbnailUrl = 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=1600&q=80';

  await connection.execute(
    'UPDATE Video SET status = "READY", isProcessed = 1, hlsUrl = ?, url = ?, thumbnailUrl = ? WHERE id = ?',
    [hlsUrl, hlsUrl, thumbnailUrl, VIDEO_ID]
  );
  await connection.end();

  console.log(`\n🎉 Success! Video ${VIDEO_ID} is now LIVE with HLS at:`);
  console.log(`   ${hlsUrl}`);
}

main().catch(console.error);
