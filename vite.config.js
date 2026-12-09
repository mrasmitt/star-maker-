import { defineConfig } from "vite";
import { resolve } from "path";
import { cpSync, existsSync } from "fs";

function copyStaticMediaPlugin() {
  return {
    name: "copy-static-media",
    closeBundle() {
      const framesSrc = resolve(__dirname, "frames");
      const framesDest = resolve(__dirname, "dist/frames");
      if (existsSync(framesSrc)) {
        cpSync(framesSrc, framesDest, { recursive: true });
      }
    }
  };
}

export default defineConfig({
  plugins: [copyStaticMediaPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        social: resolve(__dirname, "social.html")
      }
    }
  }
});
