import { Request, Response } from "express";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import jwt from "jsonwebtoken";

const generateConsumerToken = (userId: string, email: string): string => {
  return jwt.sign(
    { id: userId, email, role: "consumer" },
    process.env.USER_JWT_SECRET || "user_jwt_secret_key_84920482_consumer_isolated",
    { expiresIn: "30d" }
  );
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

    const token = generateConsumerToken(newUser._id.toString(), newUser.email);

    res.cookie("user_jwt", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      path: "/",
    });

    return res.status(201).json({
      message: "Consumer account created successfully",
      token,
      user: {
        id: newUser._id,
        email: newUser.email,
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

    const token = generateConsumerToken(user._id.toString(), user.email);

    res.cookie("user_jwt", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: "/",
    });

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        email: user.email,
        createdAt: user.createdAt,
      },
      profiles,
    });
  } catch (error: any) {
    console.error("User Login Error:", error);
    return res.status(500).json({ message: "Login failed", error: error.message });
  }
};

export const logout = async (req: Request, res: Response): Promise<Response | void> => {
  res.clearCookie("user_jwt", { httpOnly: true, sameSite: "lax", path: "/" });
  return res.status(200).json({ message: "Logged out successfully" });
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
