import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

import agentRoutes from "./routes/agentRoute.js";
import { errorHandler } from "./middleware/errorHandler.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables reliably from server/.env or ../.env
dotenv.config({ path: path.resolve(__dirname, ".env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const app = express();

// Security and CORS middleware
app.use(
  cors({
    origin: "*", // Configurable for production environments
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-user-id", "x-timezone", "x-request-id"],
  })
);

app.use(express.json({ limit: "1mb" }));

// Request logging middleware
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== "test") {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  }
  next();
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Pragya AI Backend is running",
    timestamp: new Date().toISOString(),
    services: {
      supabase: !!process.env.SUPABASE_URL,
      groq: !!process.env.GROQ_API_KEY,
      tavily: !!process.env.TAVILY_KEY,
      gemini: !!process.env.GEMINI_API_KEY,
      pinecone: !!process.env.PINECONE_API_KEY,
    },
  });
});

// Agent routes
app.use("/api/agent", agentRoutes);

// Centralized error handler
app.use(errorHandler);

export default app;
