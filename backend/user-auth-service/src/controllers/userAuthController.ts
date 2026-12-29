import { Request, Response } from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import UserRefreshToken from "../models/UserRefreshToken.js";
import {
  getUserMeCache,
  setUserMeCache,
  invalidateUserMeCache,
  setUserSuspendedCache,
  revokeUserAccessTokens,
} from "../config/redis.js";

const getSecret = (): string => {
  return process.env.USER_JWT_SECRET || process.env.JWT_SECRET || "user_jwt_secret_key_84920482_consumer_isolated";
};

const serializeProfile = (p: any) => ({
  _id: String(p._id),
  id: String(p._id),
  userId: String(p.userId),
  name: p.name,
  avatar: p.avatarUrl || "/avatars/avatar-1.svg",
  avatarUrl: p.avatarUrl || "/avatars/avatar-1.svg",
  isKids: Boolean(p.isKids),
  hasPin: Boolean(p.pinCode),
  languagePreference: p.languagePreference || "en",
  createdAt: p.createdAt,
});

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

    if (user.isSuspended) {
      return res.status(403).json({
        message: user.suspendedReason
          ? `Account suspended: ${user.suspendedReason}`
          : "Your account has been suspended by an administrator.",
      });
    }

    const profiles = (await Profile.find({ userId: user._id }).sort("createdAt")).map(serializeProfile);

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

    if (user.isSuspended) {
      await UserRefreshToken.deleteMany({ userId: user._id });
      return res.status(403).json({
        message: "Account has been suspended. Please contact support.",
      });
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

    const userId = String(req.consumerUser.id);
    const cached = await getUserMeCache(userId);
    if (cached) {
      return res.status(200).json({
        success: true,
        user: cached.user,
        profiles: cached.profiles,
      });
    }

    const user = await User.findById(userId).select("-password").lean();
    if (!user) {
      return res.status(404).json({ message: "User account not found" });
    }

    const profilesRaw = await Profile.find({ userId: user._id }).sort("createdAt").lean();
    const profiles = profilesRaw.map(serializeProfile);
    await setUserMeCache(userId, { user, profiles });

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

    const { name, isKids, avatarUrl, avatar, pinCode } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Profile name is required" });
    }

    const count = await Profile.countDocuments({ userId: req.consumerUser.id });
    if (count >= 5) {
      return res.status(400).json({ message: "Maximum 5 profiles allowed per account" });
    }

    const resolvedAvatar =
      avatarUrl ||
      avatar ||
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80";
    const cleanPin = pinCode && /^\d{4,6}$/.test(String(pinCode).trim()) ? String(pinCode).trim() : undefined;

    const newProfile = await Profile.create({
      userId: req.consumerUser.id,
      name: name.trim(),
      isKids: !!isKids,
      avatarUrl: resolvedAvatar,
      ...(cleanPin ? { pinCode: cleanPin } : {}),
    });

    await invalidateUserMeCache(String(req.consumerUser.id));
    const profiles = (await Profile.find({ userId: req.consumerUser.id }).sort("createdAt")).map(
      serializeProfile
    );

    return res.status(201).json({
      success: true,
      message: "Profile created successfully",
      profile: serializeProfile(newProfile),
      profiles,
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

    const updatePayload: Record<string, unknown> = {};
    if (name !== undefined) updatePayload.name = String(name).trim();
    if (isKids !== undefined) updatePayload.isKids = Boolean(isKids);
    if (avatarUrl !== undefined) updatePayload.avatarUrl = avatarUrl;
    if (pinCode !== undefined) {
      updatePayload.pinCode =
        pinCode && /^\d{4,6}$/.test(String(pinCode).trim()) ? String(pinCode).trim() : null;
    }

    const updated = await Profile.findOneAndUpdate(
      { _id: profileId, userId: req.consumerUser.id },
      updatePayload,
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Profile not found" });
    }

    await invalidateUserMeCache(String(req.consumerUser.id));
    const profiles = (await Profile.find({ userId: req.consumerUser.id }).sort("createdAt")).map(
      serializeProfile
    );

    return res.status(200).json({
      success: true,
      message: "Profile updated",
      profile: serializeProfile(updated),
      profiles,
    });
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

    await invalidateUserMeCache(String(req.consumerUser.id));
    const profiles = (await Profile.find({ userId: req.consumerUser.id }).sort("createdAt")).map(
      serializeProfile
    );

    return res.status(200).json({
      success: true,
      message: "Profile deleted successfully",
      profiles,
    });
  } catch (error: any) {
    return res.status(500).json({ message: "Failed to delete profile", error: error.message });
  }
};

export const verifyProfilePin = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    if (!req.consumerUser) return res.status(401).json({ message: "Unauthorized" });

    const { profileId } = req.params;
    const rawPin = String(req.body?.pin || req.body?.pinCode || "").trim();

    const profile = await Profile.findOne({ _id: profileId, userId: req.consumerUser.id });
    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    if (!profile.pinCode) {
      return res.status(200).json({ success: true, verified: true });
    }

    if (!rawPin || profile.pinCode !== rawPin) {
      return res.status(403).json({ success: false, verified: false, message: "Incorrect Profile PIN" });
    }

    return res.status(200).json({ success: true, verified: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: "PIN verification failed", error: error.message });
  }
};

const verifyAdminJwt = (req: Request, res: Response): boolean => {
  const token = req.cookies?.jwt || req.cookies?.token || req.headers.authorization?.split(" ")[1];
  if (!token) {
    res.status(401).json({ success: false, error: "Admin authorization token required" });
    return false;
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "jwt_secret") as any;
    if (!decoded || (decoded.role !== "admin" && decoded.role !== "superadmin")) {
      res.status(403).json({ success: false, error: "Admin or Superadmin role required" });
      return false;
    }
    return true;
  } catch {
    res.status(403).json({ success: false, error: "Invalid or expired admin token" });
    return false;
  }
};

export const getAdminConsumerOverview = async (req: Request, res: Response): Promise<Response | void> => {
  if (!verifyAdminJwt(req, res)) return;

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

export const getAdminConsumerUsers = async (req: Request, res: Response): Promise<Response | void> => {
  if (!verifyAdminJwt(req, res)) return;

  try {
    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "ALL").toUpperCase();
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "25"), 10) || 25));

    const filter: Record<string, any> = {};
    if (search) {
      filter.email = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    }
    if (status === "SUSPENDED") {
      filter.isSuspended = true;
    } else if (status === "ACTIVE") {
      filter.isSuspended = { $ne: true };
    }

    const [total, usersRaw] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter)
        .select("-password")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const userIds = usersRaw.map((u) => u._id);
    const [profilesRaw, tokenCounts] = await Promise.all([
      Profile.find({ userId: { $in: userIds } }).sort({ createdAt: 1 }).lean(),
      UserRefreshToken.aggregate([
        { $match: { userId: { $in: userIds }, expiresAt: { $gt: new Date() } } },
        { $group: { _id: "$userId", count: { $sum: 1 } } },
      ]),
    ]);

    const profileMap = new Map<string, any[]>();
    for (const p of profilesRaw) {
      const uid = String(p.userId);
      const arr = profileMap.get(uid) || [];
      arr.push({
        _id: String(p._id),
        name: p.name,
        avatar: p.avatarUrl || "/avatars/avatar-1.svg",
        isKids: Boolean(p.isKids),
        languagePreference: "en",
      });
      profileMap.set(uid, arr);
    }

    const deviceMap = new Map(tokenCounts.map((t) => [String(t._id), t.count]));

    const users = usersRaw.map((u: any) => ({
      id: String(u._id),
      email: u.email,
      isSuspended: Boolean(u.isSuspended),
      suspendedAt: u.suspendedAt || null,
      suspendedReason: u.suspendedReason || null,
      createdAt: u.createdAt,
      activeDeviceCount: deviceMap.get(String(u._id)) || 0,
      profiles: profileMap.get(String(u._id)) || [],
    }));

    return res.status(200).json({
      success: true,
      users,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || "Failed to list subscribers" });
  }
};

export const updateConsumerStatus = async (req: Request, res: Response): Promise<Response | void> => {
  if (!verifyAdminJwt(req, res)) return;

  try {
    const userId = String(req.params.userId);
    const isSuspended = Boolean(req.body?.isSuspended);
    const reason = req.body?.reason ? String(req.body.reason).trim() : null;

    const updated = await User.findByIdAndUpdate(
      userId,
      {
        isSuspended,
        suspendedAt: isSuspended ? new Date() : null,
        suspendedReason: isSuspended ? reason : null,
      },
      { new: true }
    )
      .select("-password")
      .lean();

    if (!updated) {
      return res.status(404).json({ success: false, error: "Subscriber account not found" });
    }

    let revokedTokens = 0;
    if (isSuspended) {
      const del = await UserRefreshToken.deleteMany({ userId });
      revokedTokens = del.deletedCount || 0;
    }

    await setUserSuspendedCache(userId, isSuspended, reason);

    return res.status(200).json({
      success: true,
      message: isSuspended ? "Subscriber suspended" : "Subscriber reactivated",
      revokedTokens,
      user: {
        id: String(updated._id),
        email: updated.email,
        isSuspended: Boolean((updated as any).isSuspended),
        suspendedAt: (updated as any).suspendedAt || null,
        suspendedReason: (updated as any).suspendedReason || null,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || "Failed to update subscriber status" });
  }
};

export const forceLogoutConsumer = async (req: Request, res: Response): Promise<Response | void> => {
  if (!verifyAdminJwt(req, res)) return;

  try {
    const userId = String(req.params.userId);
    const userExists = await User.exists({ _id: userId });
    if (!userExists) {
      return res.status(404).json({ success: false, error: "Subscriber account not found" });
    }

    const del = await UserRefreshToken.deleteMany({ userId });
    await revokeUserAccessTokens(userId);
    return res.status(200).json({
      success: true,
      message: "Revoked all active device sessions",
      revokedCount: del.deletedCount || 0,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || "Failed to revoke consumer sessions" });
  }
};
