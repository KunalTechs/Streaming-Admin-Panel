import mongoose, { Schema, Document } from "mongoose";

export interface IUserRefreshToken extends Document {
  userId: mongoose.Types.ObjectId;
  token: string;
  deviceInfo?: string;
  ipAddress?: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userRefreshTokenSchema: Schema<IUserRefreshToken> = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
    deviceInfo: {
      type: String,
      default: "Unknown Device",
    },
    ipAddress: {
      type: String,
      default: "Unknown IP",
    },
    expiresAt: {
      type: Date,
      required: true,
      expires: 0, // Mongoose TTL auto-purge
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IUserRefreshToken>("UserRefreshToken", userRefreshTokenSchema, "user_refresh_tokens");
