import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import categoryRoutes from "./routes/categoryRoutes.js";
import { metricsHandler, metricsMiddleware } from "./middleware/metrics.js";

const app = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());
app.use(metricsMiddleware);

app.get("/metrics", metricsHandler);

app.use("/api/categories", categoryRoutes);
app.use("/", categoryRoutes);

export default app;
