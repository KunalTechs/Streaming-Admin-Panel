import mongoose, { Schema, Document } from "mongoose";

export interface IProfile extends Document {
  userId: mongoose.Types.ObjectId;
  name: string;
  avatarUrl: string;
  isKids: boolean;
  pinCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

const profileSchema: Schema<IProfile> = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, "Profile name is required"],
      trim: true,
      maxlength: 25,
    },
    avatarUrl: {
      type: String,
      default: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80",
    },
    isKids: {
      type: Boolean,
      default: false,
    },
    pinCode: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IProfile>("Profile", profileSchema, "profiles");
