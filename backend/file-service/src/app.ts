import express, { Express } from "express";
import cors from "cors";
import s3Routes from "./routes/s3.routes.js";
import cookieParser from "cookie-parser";
import { metricsHandler, metricsMiddleware } from "./middleware/metrics.js";

const app: Express = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());
app.use(metricsMiddleware);

app.get("/metrics", metricsHandler);

app.use("/api/files", s3Routes);
app.use("/", s3Routes);

export default app;
