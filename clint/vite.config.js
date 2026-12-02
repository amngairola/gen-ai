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

  return {
    plugins: [react(), tailwindcss()],
    // Only the public URL and anon key are exposed to the browser bundle.
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(publicSupabaseUrl),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(publicSupabaseAnonKey),
    },
  };
});
