import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

// Relative paths: Dockpost serves each add-on's files under its own folder.
export default defineConfig({
  base: "./",
  plugins: [svelte()],
  build: { target: "es2022" },
  test: { include: ["src/**/*.test.ts"] },
});
