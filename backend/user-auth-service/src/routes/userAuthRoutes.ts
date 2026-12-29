import express, { Router } from "express";
import {
  signup,
  login,
  logout,
  refreshToken,
  logoutAllDevices,
  getActiveSessions,
  getMe,
  createProfile,
  updateProfile,
  deleteProfile,
  verifyProfilePin,
  getAdminConsumerOverview,
  getAdminConsumerUsers,
  updateConsumerStatus,
  forceLogoutConsumer,
} from "../controllers/userAuthController.js";
import { verifyUserToken } from "../middleware/verifyUserToken.js";

const router: Router = express.Router();

// Public Consumer Endpoints
router.post("/signup", signup);
router.post("/register", signup);
router.post("/login", login);
router.post("/refresh", refreshToken);
router.post("/logout", logout);

// Protected Consumer Endpoints
router.post("/logout-all", verifyUserToken, logoutAllDevices);
router.get("/active-sessions", verifyUserToken, getActiveSessions);
router.get("/me", verifyUserToken, getMe);
router.post("/profile", verifyUserToken, createProfile);
router.post("/profiles/create", verifyUserToken, createProfile);
router.put("/profiles/update/:profileId", verifyUserToken, updateProfile);
router.post("/profiles/:profileId/verify-pin", verifyUserToken, verifyProfilePin);
router.delete("/profile/:profileId", verifyUserToken, deleteProfile);
router.delete("/profiles/delete/:profileId", verifyUserToken, deleteProfile);

// Admin Studio Overview & Moderation Endpoints (verify Admin JWT internally)
router.get("/admin/overview", getAdminConsumerOverview);
router.get("/admin/users", getAdminConsumerUsers);
router.patch("/admin/users/:userId/status", updateConsumerStatus);
router.post("/admin/users/:userId/logout-all", forceLogoutConsumer);

export default router;
