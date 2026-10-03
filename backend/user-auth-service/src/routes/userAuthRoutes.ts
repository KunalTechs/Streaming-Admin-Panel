import express, { Router } from "express";
import {
  signup,
  login,
  logout,
  getMe,
  createProfile,
  updateProfile,
  deleteProfile,
} from "../controllers/userAuthController.js";
import { verifyUserToken } from "../middleware/verifyUserToken.js";

const router: Router = express.Router();

// Public Consumer Endpoints
router.post("/signup", signup);
router.post("/login", login);
router.post("/logout", logout);

// Protected Consumer Endpoints
router.get("/me", verifyUserToken, getMe);
router.post("/profiles/create", verifyUserToken, createProfile);
router.put("/profiles/update/:profileId", verifyUserToken, updateProfile);
router.delete("/profiles/delete/:profileId", verifyUserToken, deleteProfile);

export default router;
