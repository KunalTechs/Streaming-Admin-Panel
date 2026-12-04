import { Request, Response } from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import UserRefreshToken from "../models/UserRefreshToken.js";

const getSecret = (): string => {
  return process.env.USER_JWT_SECRET || process.env.JWT_SECRET || "user_jwt_secret_key_84920482_consumer_isolated";
};

// Generate Short-Lived Access Token (15 Minutes)
const generateAccessToken = (userId: string, email: string): string => {
  return jwt.sign(
    { id: userId, email, role: "consumer" },
    getSecret(),
    { expiresIn: "15m" }
  );
};

// Generate Long-Lived Refresh Token (30 Days) & Persist to DB
const createRefreshTokenSession = async (userId: string, req: Request): Promise<string> => {
  const tokenString = crypto.randomBytes(40).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 Days

  const deviceInfo = (req.headers["user-agent"] as string) || "Unknown Device";
  const ipAddress = (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "Unknown IP";

  await UserRefreshToken.create({
    userId,
    token: tokenString,
    deviceInfo,
    ipAddress,
    expiresAt,
  });

  return tokenString;
};

// Set Secure HttpOnly Cookies
const setAuthCookies = (res: Response, accessToken: string, refreshToken: string) => {
  res.cookie("user_jwt", accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 15 * 60 * 1000, // 15 minutes
    path: "/",
  });

  res.cookie("user_refresh_token", refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    path: "/",
  });
};

export const signup = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "An account with this email already exists" });
    }

    const newUser = await User.create({ email, password });

    // Auto-create default primary profile
    const defaultProfileName = name && name.trim() ? name.trim() : "Primary Profile";
    const primaryProfile = await Profile.create({
      userId: newUser._id,
      name: defaultProfileName,
      isKids: false,
      avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80",
    });

    const accessToken = generateAccessToken(newUser._id.toString(), newUser.email);
    const refreshToken = await createRefreshTokenSession(newUser._id.toString(), req);

    setAuthCookies(res, accessToken, refreshToken);

    return res.status(201).json({
      success: true,
      message: "Consumer account created successfully",
      token: accessToken,
      refreshToken,
      user: {
        id: newUser._id,
        email: newUser.email,
        profiles: [primaryProfile],
        createdAt: newUser.createdAt,
      },
      profiles: [primaryProfile],
    });
  } catch (error: any) {
    console.error("User Signup Error:", error);
    return res.status(500).json({ message: "Signup failed", error: error.message });
  }
};

export const login = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const profiles = await Profile.find({ userId: user._id }).sort("createdAt");

    const accessToken = generateAccessToken(user._id.toString(), user.email);
    const refreshToken = await createRefreshTokenSession(user._id.toString(), req);

    setAuthCookies(res, accessToken, refreshToken);

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token: accessToken,
      refreshToken,
      user: {
        id: user._id,
        email: user.email,
        profiles,
        createdAt: user.createdAt,
      },
      profiles,
    });
  } catch (error: any) {
    console.error("User Login Error:", error);
    return res.status(500).json({ message: "Login failed", error: error.message });
  }
};

// Silent Refresh Token Endpoint
export const refreshToken = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const tokenInput =
      req.cookies?.user_refresh_token ||
      req.body?.refreshToken ||
      req.headers["x-refresh-token"];

    if (!tokenInput) {
      return res.status(401).json({ message: "Refresh token missing" });
    }

    const session = await UserRefreshToken.findOne({ token: tokenInput });
    if (!session || session.expiresAt < new Date()) {
      if (session) await UserRefreshToken.deleteOne({ _id: session._id });
      return res.status(403).json({ message: "Invalid or expired refresh token. Please sign in again." });
    }

    const user = await User.findById(session.userId);
    if (!user) {
      await UserRefreshToken.deleteOne({ _id: session._id });
      return res.status(404).json({ message: "User account not found" });
    }

    // Refresh Token Rotation: Delete old refresh token & issue new pair
    await UserRefreshToken.deleteOne({ _id: session._id });

    const newAccessToken = generateAccessToken(user._id.toString(), user.email);
    const newRefreshToken = await createRefreshTokenSession(user._id.toString(), req);

    setAuthCookies(res, newAccessToken, newRefreshToken);

    return res.status(200).json({
      message: "Token refreshed successfully",
      token: newAccessToken,
      refreshToken: newRefreshToken,
    });
  } catch (error: any) {
    console.error("Refresh Token Error:", error);
    return res.status(500).json({ message: "Failed to refresh token", error: error.message });
  }
};

export const logout = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const tokenInput = req.cookies?.user_refresh_token || req.body?.refreshToken;
    if (tokenInput) {
      await UserRefreshToken.deleteOne({ token: tokenInput });
    }
  } catch (e) {}

  res.clearCookie("user_jwt", { httpOnly: true, sameSite: "lax", path: "/" });
  res.clearCookie("user_refresh_token", { httpOnly: true, sameSite: "lax", path: "/" });

  return res.status(200).json({ message: "Logged out successfully" });
};

export const logoutAllDevices = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) return res.status(401).json({ message: "Unauthorized" });

    await UserRefreshToken.deleteMany({ userId: req.consumerUser.id });

    res.clearCookie("user_jwt", { httpOnly: true, sameSite: "lax", path: "/" });
    res.clearCookie("user_refresh_token", { httpOnly: true, sameSite: "lax", path: "/" });

    return res.status(200).json({ message: "Successfully logged out from all active devices" });
  } catch (error: any) {
    return res.status(500).json({ message: "Logout all failed", error: error.message });
  }
};

export const getActiveSessions = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) return res.status(401).json({ message: "Unauthorized" });

    const sessions = await UserRefreshToken.find({ userId: req.consumerUser.id })
      .select("deviceInfo ipAddress createdAt expiresAt")
      .sort("-createdAt");

    return res.status(200).json({ sessions });
  } catch (error: any) {
    return res.status(500).json({ message: "Failed to fetch active sessions", error: error.message });
  }
};

export const getMe = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const user = await User.findById(req.consumerUser.id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User account not found" });
    }

    const profiles = await Profile.find({ userId: user._id }).sort("createdAt");

    return res.status(200).json({
      success: true,
      user,
      profiles,
    });
  } catch (error: any) {
    return res.status(500).json({ message: "Error fetching user profile", error: error.message });
  }
};

export const createProfile = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) return res.status(401).json({ message: "Unauthorized" });

    const { name, isKids, avatarUrl, pinCode } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Profile name is required" });
    }

    const count = await Profile.countDocuments({ userId: req.consumerUser.id });
    if (count >= 5) {
      return res.status(400).json({ message: "Maximum 5 profiles allowed per account" });
    }

    const newProfile = await Profile.create({
      userId: req.consumerUser.id,
      name: name.trim(),
      isKids: !!isKids,
      avatarUrl: avatarUrl || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80",
      pinCode: pinCode || null,
    });

    return res.status(201).json({
      message: "Profile created successfully",
      profile: newProfile,
    });
  } catch (error: any) {
    return res.status(500).json({ message: "Failed to create profile", error: error.message });
  }
};

export const updateProfile = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) return res.status(401).json({ message: "Unauthorized" });

    const { profileId } = req.params;
    const { name, isKids, avatarUrl, pinCode } = req.body;

    const updated = await Profile.findOneAndUpdate(
      { _id: profileId, userId: req.consumerUser.id },
      { name, isKids, avatarUrl, pinCode },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Profile not found" });
    }

    return res.status(200).json({ message: "Profile updated", profile: updated });
  } catch (error: any) {
    return res.status(500).json({ message: "Failed to update profile", error: error.message });
  }
};

export const deleteProfile = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) return res.status(401).json({ message: "Unauthorized" });

    const { profileId } = req.params;

    const count = await Profile.countDocuments({ userId: req.consumerUser.id });
    if (count <= 1) {
      return res.status(400).json({ message: "Cannot delete the last remaining profile on account" });
    }

    const deleted = await Profile.findOneAndDelete({ _id: profileId, userId: req.consumerUser.id });
    if (!deleted) {
      return res.status(404).json({ message: "Profile not found" });
    }

    return res.status(200).json({ message: "Profile deleted successfully" });
  } catch (error: any) {
    return res.status(500).json({ message: "Failed to delete profile", error: error.message });
  }
};

export const getAdminConsumerOverview = async (req: Request, res: Response): Promise<Response | void> => {
  const token = req.cookies?.jwt || req.cookies?.token || req.headers.authorization?.split(" ")[1];
  if (!token) {
    return res.status(401).json({ success: false, error: "Admin authorization token required" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "jwt_secret") as any;
    if (!decoded || (decoded.role !== "admin" && decoded.role !== "superadmin")) {
      return res.status(403).json({ success: false, error: "Admin or Superadmin role required" });
    }
  } catch {
    return res.status(403).json({ success: false, error: "Invalid or expired admin token" });
  }

  try {
    const [totalUsers, totalProfiles, kidsProfiles, activeDeviceTokens, recentUsersRaw] =
      await Promise.all([
        User.countDocuments(),
        Profile.countDocuments(),
        Profile.countDocuments({ isKids: true }),
        UserRefreshToken.countDocuments({ expiresAt: { $gt: new Date() } }),
        User.find().select("-password").sort({ createdAt: -1 }).limit(8).lean(),
      ]);

    const userIds = recentUsersRaw.map((u) => u._id);
    const profileCounts = await Profile.aggregate([
      { $match: { userId: { $in: userIds } } },
      { $group: { _id: "$userId", count: { $sum: 1 } } },
    ]);
    const countMap = new Map(profileCounts.map((c) => [String(c._id), c.count]));

    const recentUsers = recentUsersRaw.map((u) => ({
      id: String(u._id),
      email: u.email,
      profileCount: countMap.get(String(u._id)) || 0,
      createdAt: u.createdAt,
    }));

    return res.status(200).json({
      success: true,
      totalUsers,
      totalProfiles,
      kidsProfiles,
      activeDeviceTokens,
      recentUsers,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || "Failed to fetch consumer overview" });
  }
};
