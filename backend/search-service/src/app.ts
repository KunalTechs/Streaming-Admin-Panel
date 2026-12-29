import express, { Express, Request, Response } from "express";
import cors from "cors";
import searchRoutes from "./routes/search.routes.js";
import { metricsHandler, metricsMiddleware } from "./middleware/metrics.js";

const app: Express = express();

app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

app.get("/metrics", metricsHandler);

app.use("/api/search", searchRoutes);
app.use("/", searchRoutes);

app.get("/health", (req: Request, res: Response) => {
    res.json({ status: "OK", service: "search-service" });
});

export default app;
