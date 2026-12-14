import { fileURLToPath } from "node:url";

// The host modules' Vite: `@/` is the repository root, also for the modules `tsconfig.json` leaves to the webviews'
// own (`utils/page`), which its `paths` do not reach
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("..", import.meta.url))
    }
  }
});
