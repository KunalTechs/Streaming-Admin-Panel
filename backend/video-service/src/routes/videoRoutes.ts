import express from "express";
import multer from "multer";
import { deleteVideo, getVideos, updateVideo, uploadVideo, streamTranscodeProgress, getHlsDecryptionKey, getVideoById } from "../controllers/videoController.js";
import { getSeriesList, getSeriesById, createSeries, updateSeries, deleteSeries } from "../controllers/seriesController.js";
import { isSuperAdmin, verifyToken, optionalVerifyToken } from "../middleware/verifyToken.js";

const router = express.Router();

// Web Series / TV Shows management & catalog routes
router.get('/series', optionalVerifyToken, getSeriesList);
router.get('/series/:id', optionalVerifyToken, getSeriesById);
router.post('/series', verifyToken, createSeries);
router.put('/series/:id', verifyToken, updateSeries);
router.delete('/series/:id', verifyToken, deleteSeries);

// for public & admin get video detail by ID
router.get('/detail/:id', optionalVerifyToken, getVideoById);




// Configure storage
const storage = multer.diskStorage({
  destination: "uploads/videos/",
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({ storage });

// for video upload
router.post("/upload", verifyToken, upload.single("video"), uploadVideo);

// for delete video
router.delete('/:id', verifyToken, deleteVideo);

// for update video
router.put('/:id', verifyToken, updateVideo);

// for public & admin get videos
router.get('/', optionalVerifyToken, getVideos);


// Real-time SSE Transcoding Progress Stream
router.get("/transcode-progress/:videoId", streamTranscodeProgress);

// AES-128 DRM Decryption Key Route for HLS Player
router.get("/hls-key/:videoId", getHlsDecryptionKey);

export default router;
