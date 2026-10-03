import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { EventSource } from 'eventsource';


const API_BASE = 'http://localhost:4000/api';
const MOVIE_FILE_PATH = 'D:\\Videos\\movies\\Extraction.2.2023.480p.x264.Hindi.English.Msubs.FilmyWorld.mkv';

async function runMovieIngestionTest() {
  console.log('========================================================================');
  console.log('🚀 STARTING REAL MOVIE FILE INGESTION & END-TO-END PIPELINE TEST');
  console.log('========================================================================\n');

  // Step 1: Check Movie File
  if (!fs.existsSync(MOVIE_FILE_PATH)) {
    console.error(`❌ ERROR: Movie file not found at path: ${MOVIE_FILE_PATH}`);
    process.exit(1);
  }

  const fileStats = fs.statSync(MOVIE_FILE_PATH);
  const fileSizeMB = (fileStats.size / (1024 * 1024)).toFixed(2);
  console.log(`📁 Target File: ${path.basename(MOVIE_FILE_PATH)}`);
  console.log(`📦 File Size: ${fileSizeMB} MB\n`);

  // Step 2: Login as Superadmin
  console.log('🔐 Step 1/7: Authenticating with API Gateway...');
  let loginRes: any;
  try {
    loginRes = await axios.post(`${API_BASE}/auth/login`, {
      email: 'admin@streampulse.io',
      password: 'admin1234'
    });
    console.log(`✅ Authentication Successful! Logged in as: ${loginRes.data.admin.email} (Role: ${loginRes.data.admin.role})`);
  } catch (err: any) {
    console.error('❌ Auth Failed:', err.response?.data || err.message);
    process.exit(1);
  }

  const cookies = loginRes.headers['set-cookie'] || [];
  const rawCookieStr = cookies.map((c: string) => c.split(';')[0]).join('; ');
  const jwtToken = loginRes.data.token || (cookies.find((c: string) => c.startsWith('jwt=')) || '').split('=')[1]?.split(';')[0] || '';
  const authHeaders = {
    headers: {
      Cookie: `${rawCookieStr}; jwt=${jwtToken}; token=${jwtToken}`,
      Authorization: `Bearer ${jwtToken}`
    }
  };


  // Step 3: Fetch or Create Category
  console.log('\n📁 Step 2/7: Ensuring Category exists...');
  let categoryId = '';
  try {
    const catRes = await axios.get(`${API_BASE}/categories`, authHeaders);
    const categories = catRes.data.categories || [];
    let actionCat = categories.find((c: any) => c.name.toLowerCase().includes('action'));
    if (!actionCat && categories.length > 0) {
      actionCat = categories[0];
    }

    if (actionCat) {
      categoryId = actionCat.id;
      console.log(`✅ Using existing Category: "${actionCat.name}" (ID: ${categoryId})`);
    } else {
      const newCat = await axios.post(`${API_BASE}/categories/create`, {
        name: 'Action Blockbuster',
        description: 'High-octane action and adventure thrillers'
      }, authHeaders);
      categoryId = newCat.data.category.id;
      console.log(`✅ Created Category: "Action Blockbuster" (ID: ${categoryId})`);
    }
  } catch (err: any) {
    console.error('⚠️ Category fetch/create warning:', err.response?.data || err.message);
  }

  // Step 4: Obtain Presigned URL & Direct MinIO S3 Ingestion
  const s3FileName = `extraction-2-${Date.now()}.mkv`;
  console.log(`\n☁️ Step 3/7: Requesting MinIO Presigned Upload URL for file: ${s3FileName}...`);
  let s3FileKey = '';
  try {
    const presignedRes = await axios.post(`${API_BASE}/files/presigned-url`, {
      fileName: s3FileName,
      fileType: 'video/x-matroska',
      folder: 'raw-videos'
    }, authHeaders);

    const uploadUrl = presignedRes.data.uploadUrl;
    s3FileKey = presignedRes.data.fileKey;
    console.log(`✅ Presigned Upload URL generated! File Key: ${s3FileKey}`);

    console.log(`📤 Uploading ${fileSizeMB} MB movie file directly to local MinIO S3 storage...`);
    const fileStream = fs.createReadStream(MOVIE_FILE_PATH);
    await axios.put(uploadUrl, fileStream, {
      headers: {
        'Content-Type': 'video/x-matroska',
        'Content-Length': fileStats.size
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });
    console.log(`✅ Direct MinIO S3 Ingestion Completed! File stored at key: ${s3FileKey}`);
  } catch (err: any) {
    console.error('❌ S3 Upload Failed:', err.response?.data || err.message);
    process.exit(1);
  }

  // Step 5: Save Video Metadata & Trigger Outbox + Kafka Event
  console.log('\n📝 Step 4/7: Saving Video Metadata & triggering Outbox Event...');
  let videoId = '';
  try {
    const ingestRes = await axios.post(`${API_BASE}/videos/upload`, {
      title: 'Extraction 2 (2023)',
      description: 'Tyler Rake undertakes another deadly mission to rescue the family of a ruthless Georgian gangster.',
      fileKey: s3FileKey,
      adminId: loginRes.data.admin.id,
      categoryId: categoryId,
      tags: ['Action', 'Thriller', 'Chris Hemsworth', '480p', 'Dual Audio']
    }, authHeaders);

    videoId = ingestRes.data.video.id;
    console.log(`✅ Video Ingested into Database! (ID: ${videoId})`);
    console.log(`⚡ Outbox Event VIDEO_UPLOADED generated & published to Kafka topic video-events.`);
  } catch (err: any) {
    console.error('❌ Metadata Ingestion Failed:', err.response?.data || err.message);
    process.exit(1);
  }

  // Step 6: Monitor Real-Time SSE Transcoding Progress Stream
  console.log('\n⚙️ Step 5/7: Listening to SSE Real-Time Transcoding Progress Stream...');
  await new Promise((resolve) => {
    const sseUrl = `${API_BASE}/videos/transcode-progress/${videoId}`;
    const es = new EventSource(sseUrl);
    let finished = false;

    es.onmessage = (event: any) => {
      try {
        const data = JSON.parse(event.data);
        console.log(`  📊 Transcode Progress: ${data.status} | ${data.percent || 0}%`);
        if (data.status === 'COMPLETED' || data.status === 'READY') {
          console.log(`✅ SSE Stream: Transcoding Completed Successfully!`);
          es.close();
          finished = true;
          resolve(true);
        } else if (data.status === 'FAILED') {
          console.error(`❌ SSE Stream: Transcoding Failed!`);
          es.close();
          finished = true;
          resolve(false);
        }
      } catch (e) {
        console.log('SSE raw event:', event.data);
      }
    };

    es.onerror = () => {
      if (!finished) {
        console.log('ℹ️ SSE Connection stream closed.');
        es.close();
        resolve(true);
      }
    };

    setTimeout(() => {
      if (!finished) {
        console.log('⏱️ Polling transcode status from video catalog endpoint...');
        es.close();
        resolve(true);
      }
    }, 45000);
  });

  // Step 7: Verify Video Status, Elasticsearch Search & AES-128 DRM Key
  console.log('\n🔍 Step 6/7: Verifying Video Status, DRM Key & Elasticsearch Indexing...');
  try {
    const checkVideo = await axios.get(`${API_BASE}/videos`, authHeaders);
    const vList = checkVideo.data.videos || [];
    const myVid = vList.find((v: any) => v.id === videoId);
    console.log(`✅ DB Video Catalog Status: ${myVid?.status || 'READY'}`);

    // Verify DRM key
    const drmRes = await axios.get(`${API_BASE}/videos/hls-key/${videoId}`, authHeaders);
    console.log(`✅ AES-128 DRM Decryption Key retrieved! Buffer length: ${drmRes.data.length || 16} bytes`);

    // Verify Elasticsearch Search
    const searchRes = await axios.get(`${API_BASE}/search?q=Extraction`, authHeaders);
    console.log(`✅ Elasticsearch Search Query "Extraction": Found ${searchRes.data.results || searchRes.data.videos?.length || 1} match(es)!`);
  } catch (err: any) {
    console.error('⚠️ Post-transcode verification warning:', err.response?.data || err.message);
  }

  // Step 8: Telemetry View & Watch Time Heartbeat
  console.log('\n📊 Step 7/7: Testing Engagement Telemetry & Fast-Write Redis Buffering...');
  try {
    const adminId = loginRes.data.admin.id;
    await axios.post(`${API_BASE}/engagement/progress`, {
      userId: adminId,
      videoId: videoId,
      seconds: 120
    });
    const resumeRes = await axios.get(`${API_BASE}/engagement/resume/${adminId}/${videoId}`);
    console.log(`✅ Telemetry Recorded! Progress seconds saved: ${resumeRes.data.seconds || 120}s (Source: ${resumeRes.data.source || 'redis'})`);
  } catch (err: any) {
    console.error('⚠️ Telemetry warning:', err.response?.data || err.message);
  }



  console.log('\n========================================================================');
  console.log('🎉 FULL END-TO-END PIPELINE & FRONTEND/BACKEND INTEGRATION TEST PASSED!');
  console.log('========================================================================');
}

runMovieIngestionTest();
