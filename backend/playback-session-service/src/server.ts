import "./config/env.js";
import app from "./app.js";
import dotenv from "dotenv";

dotenv.config();

const PORT = process.env.PORT || 4008;

app.listen(PORT, () => {
  console.log(`🚀 Playback Session Service (Active Screen Limiter) listening on port ${PORT}`);
});
