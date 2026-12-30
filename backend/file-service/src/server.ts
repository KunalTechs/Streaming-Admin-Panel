import "dotenv/config";
import "./config/env.js";
import app from "./app.js";
import { ensureBucket } from "./ensureBucket.js";

const PORT: number = parseInt(process.env.PORT || "4004", 10);

await ensureBucket();

app.listen(PORT, () => {
    console.log(`Server is running on address http://localhost:${PORT}`);
});
