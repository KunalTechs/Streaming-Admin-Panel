import express, { Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import userAuthRoutes from "./routes/userAuthRoutes.js";
import { metricsHandler, metricsMiddleware } from "./middleware/metrics.js";

const app: Express = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());
app.use(metricsMiddleware);

app.get("/metrics", metricsHandler);

app.use("/api/user-auth", userAuthRoutes);
app.use("/", userAuthRoutes);

export default app;
