import express, { Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import sessionRoutes from "./routes/sessionRoutes.js";

const app: Express = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());

app.use("/api/sessions", sessionRoutes);
app.use("/", sessionRoutes);

export default app;
