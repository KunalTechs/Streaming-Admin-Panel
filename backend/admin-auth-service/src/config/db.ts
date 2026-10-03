import mongoose from "mongoose";
import Admin from "../models/Admin.js";

const seedDefaultAdmins = async (): Promise<void> => {
    try {
        const defaultAdmins = [
            {
                name: "Super Admin",
                email: "admin@streampulse.io",
                password: "admin1234",
                role: "superadmin"
            },
            {
                name: "System Admin",
                email: process.env.INITIAL_ADMIN_EMAIL || "admin@streaming.com",
                password: process.env.INITIAL_ADMIN_PASSWORD || "MySecretPassword123",
                role: "superadmin"
            }
        ];

        for (const adminData of defaultAdmins) {
            const existing = await Admin.findOne({ email: adminData.email });
            if (!existing) {
                await Admin.create(adminData);
                console.log(`👑 Seeded Default Superadmin: ${adminData.email}`);
            }
        }
    } catch (err: any) {
        console.warn("⚠️ Admin Auto-Seeder warning:", err.message);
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
        const mongodbURI = process.env.MONGODB_URI;

        if (!mongodbURI) {
            throw new Error("MONGODB_URI environment variable not set");
        }

        await mongoose.connect(mongodbURI);
        await seedDefaultAdmins();
    } catch (error) {
        const err = error as Error;
        console.error("Critical Error Connecting to MongoDB:", err.message);
        process.exit(1);
    }
};

export default connectDB;
