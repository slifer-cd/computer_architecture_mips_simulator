import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA, type VitePWAOptions } from "vite-plugin-pwa";
import { defineConfig, lazyPlugins } from "vite-plus";

// Installable app (PWA): a web app manifest, so browsers offer "Install" and run it in its own
// window, and a service worker that caches every built file, so it also works offline. The
// plugin adds the manifest link and the service worker registration to index.html. A new
// version is fetched in the background and used from the next start (registerType
// "autoUpdate"). Paths follow `base`, so it works under the GitHub Pages repo path too.
const pwaOptions: Partial<VitePWAOptions> = {
  registerType: "autoUpdate",
  manifest: {
    name: "MIPS Simulator",
    short_name: "MIPS Sim",
    description:
      "MIPS assembler and simulator: single-cycle and 5-stage pipeline datapaths, step by step",
    display: "standalone",
    theme_color: "#2563eb",
    background_color: "#f4f5f7",
    icons: [
      { src: "icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  },
  workbox: {
    // (the manifest icons are added by the plugin)
    globPatterns: ["**/*.{js,css,html,svg}"],
  },
};

// https://vite.dev/config/
export default defineConfig({
  // Pre-commit hook (.vite-hooks/pre-commit runs `vp staged`): format, lint and type check the
  // staged files
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
      "react/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
        },
      ],
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
    ],
  },
  plugins: lazyPlugins(() => [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    VitePWA(pwaOptions),
  ]),
});
