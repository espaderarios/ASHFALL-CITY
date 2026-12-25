import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cp } from "node:fs/promises";
import path from "node:path";

const R2_FOLDERS = [
  "animations", "audio", "buildings", "environment",
  "characters", "interiors", "props", "vehicles", "textures",
];

// Only active for `vite build --mode deploy`
const stageDeploy = (): Plugin => {
  let root = process.cwd();
  let outDir = "dist";
  let assetsDir = "assets";

  return {
    name: "stage-deploy",
    apply: (_config, env) => env.command === "build" && env.mode === "deploy",
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      assetsDir = config.build.assetsDir;
    },
    async closeBundle() {
      const src = path.resolve(root, outDir);
      const dest = path.resolve(root, "dist-deploy");
      const skip = R2_FOLDERS.map((f) => path.join(src, assetsDir, f));

      await cp(src, dest, {
        recursive: true,
        force: true,
        filter: (file) =>
          !skip.some((s) => file === s || file.startsWith(s + path.sep)),
      });
    },
  };
};

export default defineConfig({
  plugins: [react(), stageDeploy()],
});