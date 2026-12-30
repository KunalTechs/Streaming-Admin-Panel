import express from "express";
import multer from "multer";
import { deleteVideo, getVideos, updateVideo, uploadVideo, streamTranscodeProgress, getHlsDecryptionKey, getVideoById, incrementViewCount, retryTranscode, addVideoSubtitle, deleteVideoSubtitle } from "../controllers/videoController.js";
import { getSeriesList, getSeriesById, createSeries, updateSeries, deleteSeries } from "../controllers/seriesController.js";
import {
  getHomeMerchandising,
  getAdminMerchandisingOverview,
  updateHeroOrder,
  updatePublishSchedule,
  createCollection,
  updateCollection,
  reorderCollections,
  deleteCollection,
} from "../controllers/merchandisingController.js";
import { isAdmin, verifyToken, optionalVerifyToken, verifyStreamKeyToken } from "../middleware/verifyToken.js";

const router = express.Router();

// Merchandising, Hero Spotlight Ordering & Scheduled Collections
router.get('/merchandising/home', optionalVerifyToken, getHomeMerchandising);
router.get('/merchandising/admin', verifyToken, isAdmin, getAdminMerchandisingOverview);
router.put('/merchandising/hero-order', verifyToken, isAdmin, updateHeroOrder);
router.put('/merchandising/schedule', verifyToken, isAdmin, updatePublishSchedule);
router.put('/merchandising/collections/reorder', verifyToken, isAdmin, reorderCollections);
router.post('/merchandising/collections', verifyToken, isAdmin, createCollection);
router.put('/merchandising/collections/:id', verifyToken, isAdmin, updateCollection);
router.delete('/merchandising/collections/:id', verifyToken, isAdmin, deleteCollection);

// Web Series / TV Shows management & catalog routes
router.get('/series', optionalVerifyToken, getSeriesList);
router.get('/series/:id', optionalVerifyToken, getSeriesById);
router.post('/series', verifyToken, isAdmin, createSeries);
router.put('/series/:id', verifyToken, isAdmin, updateSeries);
router.delete('/series/:id', verifyToken, isAdmin, deleteSeries);

// for public & admin get video detail by ID
router.get('/detail/:id', optionalVerifyToken, getVideoById);

// Post-upload external subtitle management
router.post('/:id/subtitles', verifyToken, isAdmin, addVideoSubtitle);
router.delete('/:id/subtitles/:language', verifyToken, isAdmin, deleteVideoSubtitle);

// Retry failed/pending transcode job
router.post('/:id/retry-transcode', verifyToken, isAdmin, retryTranscode);

// Track real playback views
router.post('/:id/view', optionalVerifyToken, incrementViewCount);




// Configure storage
const storage = multer.diskStorage({
  destination: "uploads/videos/",
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({ storage });

// for video upload
router.post("/upload", verifyToken, isAdmin, upload.single("video"), uploadVideo);

// for delete video
router.delete('/:id', verifyToken, isAdmin, deleteVideo);

// for update video
router.put('/:id', verifyToken, isAdmin, updateVideo);

// for public & admin get videos
router.get('/', optionalVerifyToken, getVideos);


// Real-time SSE Transcoding Progress Stream
router.get("/transcode-progress/:videoId", streamTranscodeProgress);

// AES-128 HLS Encryption Key Route for HLS Player (JWT Protected)
router.get("/hls-key/:videoId", verifyStreamKeyToken, getHlsDecryptionKey);

export default router;
