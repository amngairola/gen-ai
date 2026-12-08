import { defineConfig } from "vite";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { env } from "node:process";
import { fileURLToPath } from "node:url";

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const serverEnvDir = path.resolve(clientDir, "../server");

export default defineConfig(({ mode }) => {
  const clientEnv = loadEnv(mode, clientDir, "VITE_");
  const serverUrlEnv = loadEnv(mode, serverEnvDir, "SUPABASE_URL");
  const serverAnonEnv = loadEnv(mode, serverEnvDir, "SUPABASE_ANON_KEY");
  const publicApiUrl = clientEnv.VITE_API_URL || env.VITE_API_URL || "";
  const publicSupabaseUrl =
    clientEnv.VITE_SUPABASE_URL ||
    env.VITE_SUPABASE_URL ||
    env.SUPABASE_URL ||
    serverUrlEnv.SUPABASE_URL ||
    "";
  const publicSupabaseAnonKey =
    clientEnv.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    serverAnonEnv.SUPABASE_ANON_KEY ||
    "";

  if (mode === "production") {
    const missing = [];
    if (!publicApiUrl) missing.push("VITE_API_URL");
    if (!publicSupabaseUrl) missing.push("VITE_SUPABASE_URL");
    if (!publicSupabaseAnonKey) missing.push("VITE_SUPABASE_ANON_KEY");
    if (missing.length) {
      throw new Error(
        `Missing required frontend deployment environment variables: ${missing.join(", ")}. ` +
          "Set them in the frontend host's build environment and redeploy."
      );
    }

    if (env.VERCEL && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(publicApiUrl)) {
      throw new Error(
        "VITE_API_URL points to localhost in a Vercel production build. Set it to the public backend URL and redeploy."
      );
    }
  }

  return {
    plugins: [react(), tailwindcss()],
    // Only the public URL and anon key are exposed to the browser bundle.
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(publicSupabaseUrl),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(publicSupabaseAnonKey),
    },
  };
});
