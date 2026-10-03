import express, { Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import userAuthRoutes from "./routes/userAuthRoutes.js";

const app: Express = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());

app.use("/api/user-auth", userAuthRoutes);
app.use("/", userAuthRoutes);

export default app;
