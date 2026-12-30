import "./config/tracing.js";
import "./config/env.js";
import dns from "node:dns";

// Ensure DNS resolves MongoDB Atlas SRV records correctly on Windows
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (e) {}

import app from "./app.js";
import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const PORT = process.env.PORT || 4007;
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || "mongodb://localhost:27017/user_auth_db";

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log("✅ Consumer User Auth Service: MongoDB Connected Successfully");
    app.listen(PORT, () => {
      console.log(`🚀 Consumer User Auth Service listening on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("❌ Consumer User Auth Service DB Connection Error:", err);
  });
