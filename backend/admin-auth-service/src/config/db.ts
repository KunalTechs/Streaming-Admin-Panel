import mongoose from "mongoose";
import Admin from "../models/Admin.js";
import { env } from "./env.js";

const seedDefaultAdmins = async (): Promise<void> => {
    try {
        const email = env.SEED_ADMIN_EMAIL;
        const password = env.SEED_ADMIN_PASSWORD;

        if (!email || !password) {
            const count = await Admin.countDocuments();
            if (count === 0) {
                console.log("ℹ️ No admins seeded (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set). Bootstrap first superadmin via POST /api/auth/register.");
            }
            return;
        }

        if (password.length < 12) {
            throw new Error("SEED_ADMIN_PASSWORD must be at least 12 characters long when seeding an initial admin.");
        }

        const existing = await Admin.findOne({ email });
        if (!existing) {
            await Admin.create({
                name: "Super Admin",
                email,
                password,
                role: "superadmin",
            });
            console.log(`👑 Seeded initial superadmin from env: ${email}`);
        }
    } catch (err: any) {
        console.error("❌ Admin Seeder Error:", err.message);
        throw err;
    }
};

const connectDB = async (): Promise<void> => {
    mongoose.connection.on("connected", () => {
        console.log("✅ Database connected successfully");
    });

    mongoose.connection.on("error", (err: Error) => {
        console.error("❌ MongoDB connection error:", err);
    });

    try {
        await mongoose.connect(env.MONGODB_URI);
        await seedDefaultAdmins();
    } catch (error) {
        const err = error as Error;
        console.error("Critical Error Connecting to MongoDB:", err.message);
        process.exit(1);
    }
};

export default connectDB;
