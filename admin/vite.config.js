import { defineConfig } from "vite";

const port = Number(process.env.SHOP_PORT || 3117);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("SHOP_PORT 无效。");

// Preserve Host so that the sandbox can check Origin on POST requests.
const target = `http://127.0.0.1:${port}`;
const local = {
  host: "127.0.0.1",
  strictPort: true,
  proxy: {
    "/api/shop": { target, changeOrigin: false },
    "/shop-images": { target, changeOrigin: false },
    "/openapi.json": { target, changeOrigin: false },
  },
};

export default defineConfig({
  server: { ...local, port: 3002 },
  preview: { ...local, port: 4174 },
});
