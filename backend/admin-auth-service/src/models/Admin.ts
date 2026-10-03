import mongoose, { Schema, Document } from "mongoose";
import bcrypt from "bcrypt";

export interface IAdmin extends Document {
    name: string;
    email: string;
    password: string;
    role: "admin" | "superadmin";
    createdAt: Date;
    updatedAt: Date;
    comparePassword(password: string): boolean;
}

const adminSchema: Schema<IAdmin> = new Schema({
    name: {
        type: String,
        required: [true, "Name is required"],
        trim: true
    },
    email: {
        type: String,
        required: [true, "Email is Required"],
        unique: true,
        lowercase: true,
    },
    password: {
        type: String,
        required: [true, "Password is required"]
    },
    role: {
        type: String,
        enum: ["admin", "superadmin"],
        default: "admin"
    }
}, {
    timestamps: true
});

adminSchema.pre("save", async function () {
    if (!this.isModified("password")) return;
    if (!this.password.startsWith("$2a$") && !this.password.startsWith("$2b$")) {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    }
});

adminSchema.methods.comparePassword = function (password: string): boolean {
    if (this.password.startsWith("$2a$") || this.password.startsWith("$2b$")) {
        return bcrypt.compareSync(password, this.password);
    }
    return password === this.password;
};

export default mongoose.model<IAdmin>("Admin", adminSchema, "admins");
