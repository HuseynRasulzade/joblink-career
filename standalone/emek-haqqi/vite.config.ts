import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// "./" so the built page opens from a file (the desktop app loads dist/index.html).
export default defineConfig({ base: "./", plugins: [react()], build: { outDir: "dist", emptyOutDir: true } });
