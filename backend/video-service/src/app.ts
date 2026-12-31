import express, { Request, Response } from "express";
import cors from "cors";
import videoRoutes from "./routes/videoRoutes.js";
import cookieParser from 'cookie-parser';
import client from "prom-client";
import { requestContextMiddleware } from "./utils/logger.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

// Initialize Prometheus Default Metrics
client.collectDefaultMetrics({ register: client.register });

app.use(requestContextMiddleware);
app.use(express.json());
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());

app.get("/metrics", async (req: Request, res: Response) => {
  res.set("Content-Type", client.register.contentType);
  res.end(await client.register.metrics());
});

app.use("/api/videos", videoRoutes);
app.use("/", videoRoutes);

app.use(errorHandler);

export default app;
