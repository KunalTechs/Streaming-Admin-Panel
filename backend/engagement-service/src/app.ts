import express, { Express, Request, Response } from "express";
import cors from "cors";
import engagementRoutes from "./routes/engagement.routes.js";
import { metricsHandler, metricsMiddleware } from "./middleware/metrics.js";

const app: Express = express();

app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

app.get("/metrics", metricsHandler);

app.use("/api/engagement", engagementRoutes);
app.use("/", engagementRoutes);

app.get("/health", (req: Request, res: Response) => {
    res.json({ status: "OK", service: "engagement-service" });
});

export default app;
