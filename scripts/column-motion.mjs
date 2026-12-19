import { readFile } from "node:fs";
import { extname, join } from "node:path";

// The isolated column preview uses the normal build. Only its HTTP responses
// simulate no-preference, including the media query used by Motion's layoutId.
const preference =
  /\(prefers-reduced-motion(?:\s*:\s*(reduce|no-preference))?\s*\)/gi;

export function registerColumnMotion(app, webRoot) {
  app.get(/^\/assets\/([\w-]+\.(?:css|js))$/, (req, res, next) => {
    const file = req.params[0];
    readFile(join(webRoot, "assets", file), "utf8", (error, source) => {
      if (error) return next(error.code === "ENOENT" ? undefined : error);
      const preview = source.replace(preference, (_, value) =>
        value?.toLowerCase() === "no-preference"
          ? "(width >= 0px)"
          : "(width < 0px)",
      );
      res.set("Cache-Control", "no-store").type(extname(file)).send(preview);
    });
  });
}
