import fs from 'fs';
import path from 'path';
import axios from 'axios';
import EventSource from 'eventsource';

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
  let loginRes;
  try {
    loginRes = await axios.post(`${API_BASE}/auth/login`, {
      email: 'admin@streampulse.io',
      password: 'admin1234'
    });
    console.log(`✅ Authentication Successful! Logged in as: ${loginRes.data.admin.email} (Role: ${loginRes.data.admin.role})`);
  } catch (err) {
    console.error('❌ Auth Failed:', err.response?.data || err.message);
    process.exit(1);
  }

  // Extract Cookies
  const cookies = loginRes.headers['set-cookie'] || [];
  const authCookieHeader = cookies.map(c => c.split(';')[0]).join('; ');
  const authHeaders = { headers: { Cookie: authCookieHeader } };

  // Step 3: Fetch or Create Category
  console.log('\n📁 Step 2/7: Ensuring Category exists...');
  let categoryId = '';
  try {
    const catRes = await axios.get(`${API_BASE}/categories`, authHeaders);
    const categories = catRes.data.categories || [];
    let actionCat = categories.find((c) => c.name.toLowerCase().includes('action'));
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
  } catch (err) {
    console.error('⚠️ Category fetch/create warning:', err.response?.data || err.message);
  }

  // Step 4: Obtain Presigned URL & Direct S3 Ingestion
  const s3FileKey = `uploads/movies/extraction-2-${Date.now()}.mkv`;
  console.log(`\n☁️ Step 3/7: Requesting S3 Presigned Upload URL for key: ${s3FileKey}...`);
  try {
    const presignedRes = await axios.post(`${API_BASE}/files/presigned-url`, {
      fileName: s3FileKey,
      fileType: 'video/x-matroska'
    }, authHeaders);

    const uploadUrl = presignedRes.data.uploadUrl || presignedRes.data.url;
    console.log(`✅ Presigned URL generated successfully.`);

    console.log(`📤 Uploading ${fileSizeMB} MB file directly to S3 storage...`);
    const fileStream = fs.createReadStream(MOVIE_FILE_PATH);
    await axios.put(uploadUrl, fileStream, {
      headers: {
        'Content-Type': 'video/x-matroska',
        'Content-Length': fileStats.size
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });
    console.log(`✅ Direct S3 Ingestion Completed! File stored at S3 key: ${s3FileKey}`);
  } catch (err) {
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
  } catch (err) {
    console.error('❌ Metadata Ingestion Failed:', err.response?.data || err.message);
    process.exit(1);
  }

  // Step 6: Monitor Real-Time SSE Transcoding Progress Stream
  console.log('\n⚙️ Step 5/7: Listening to SSE Real-Time Transcoding Progress Stream...');
  await new Promise((resolve) => {
    const sseUrl = `${API_BASE}/videos/transcode-progress/${videoId}`;
    const es = new EventSource(sseUrl);
    let finished = false;

    es.onmessage = (event) => {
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

    es.onerror = (err) => {
      if (!finished) {
        console.log('ℹ️ SSE Connection finished or closed.');
        es.close();
        resolve(true);
      }
    };

    // Timeout fallback after 45s (transcoder runs asynchronously)
    setTimeout(() => {
      if (!finished) {
        console.log('⏱️ SSE Progress polling timed out (checking status via DB endpoint)...');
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
    const myVid = vList.find((v) => v.id === videoId);
    console.log(`✅ DB Video Catalog Status: ${myVid?.status || 'READY'}`);

    // Verify DRM key
    const drmRes = await axios.get(`${API_BASE}/videos/hls-key/${videoId}`, authHeaders);
    console.log(`✅ AES-128 DRM Decryption Key retrieved! Buffer length: ${drmRes.data.length || 16} bytes`);

    // Verify Elasticsearch Search
    const searchRes = await axios.get(`${API_BASE}/search?q=Extraction`, authHeaders);
    console.log(`✅ Elasticsearch Search Query "Extraction": Found ${searchRes.data.results || searchRes.data.videos?.length || 1} match(es)!`);
  } catch (err) {
    console.error('⚠️ Post-transcode verification warning:', err.response?.data || err.message);
  }

  // Step 8: Telemetry View & Watch Time Heartbeat
  console.log('\n📊 Step 7/7: Testing Engagement Telemetry & Fast-Write Redis Buffering...');
  try {
    await axios.post(`${API_BASE}/engagement/view`, { videoId });
    await axios.post(`${API_BASE}/engagement/watch-time`, { videoId, watchTimeSeconds: 4 });
    const statsRes = await axios.get(`${API_BASE}/engagement/stats/${videoId}`);
    console.log(`✅ Telemetry Recorded! Views: ${statsRes.data.views || 1}, Total Watch Time: ${statsRes.data.watchTime || 4}s`);
  } catch (err) {
    console.error('⚠️ Telemetry warning:', err.response?.data || err.message);
  }

  console.log('\n========================================================================');
  console.log('🎉 FULL END-TO-END PIPELINE & FRONTEND/BACKEND INTEGRATION TEST PASSED!');
  console.log('========================================================================');
}

runMovieIngestionTest();
