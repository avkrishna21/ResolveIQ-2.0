import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The FastAPI backend has no CORS middleware, so the browser can't call it
// directly from the Vite origin. Instead the dev server proxies /api/* to it.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const target = env.RESOLVEIQ_BACKEND_URL || "http://127.0.0.1:8000";
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ""),
        },
      },
    },
    preview: {
      proxy: {
        "/api": { target, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, "") },
      },
    },
  };
});
