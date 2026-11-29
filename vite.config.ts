import { defineConfig } from "vite";

// Target Android 9+ stock WebView (Chrome 74+) so older phones don't hit
// untranspiled JS syntax (??=, ||=, &&=, ?.) or LightningCSS range-media rewrites.
export default defineConfig({
  base: "./",
  build: {
    target: "chrome74",
    cssTarget: "chrome74",
  },
});
