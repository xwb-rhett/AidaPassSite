import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { buildImageMarker } from "@aidapass/shared/articleImages";
import type { DB } from "../../database";
import { HttpError } from "../../middleware/http";
import type { Agent } from "../agents/clients";
import { budget, record } from "../agents/security";
import { saveUpload } from "../content/uploads";
import type { Illustration } from "./illustration";
import type { verifyCopy } from "./pressCopy";
import { materialize } from "./topics";

export type ReadyStory = ReturnType<typeof verifyCopy> & {
  art: Illustration[];
};

function creditLine(image: Illustration, index: number) {
  const label = index === 0 ? "封面" : "插图 " + index;
  const source = image.source
    ? " · [原图](" +
      image.source.replace(/\(/g, "%28").replace(/\)/g, "%29") +
      ")"
    : "";
  const license = image.license?.match(
    /https:\/\/creativecommons\.org\/\S+/,
  )?.[0];
  return (
    label +
    " · " +
    image.credit +
    source +
    (license ? " · [许可](" + license + ")" : "")
  );
}

// All files are written inside the final, re-authorized batch transaction.
// The caller also removes files on a failed SQLite commit.
export function savePressDrafts(
  db: DB,
  dir: string,
  actor: string,
  run: string,
  client: Agent,
  stories: ReadyStory[],
  files: string[],
) {
  const topics = stories.map(
    ({ title, body, tag, summary, checks, sources, art }, position) => {
      const parts = body.split(/\n\s*\n/);
      const images: Omit<Illustration, "bytes" | "mime">[] = [];
      let cover: string | null = null;
      const credits: string[] = [];
      for (const image of art) {
        const { bytes, mime, ...metadata } = image;
        let url: string;
        try {
          budget(db, client, "upload", bytes.length);
          const saved = saveUpload(
            db,
            dir,
            bytes,
            client.profileId,
            null,
            (name) => files.push(name),
          );
          if (saved.mime !== mime) throw new Error("Invalid image encoding");
          url = saved.url;
        } catch (error) {
          if (!(error instanceof HttpError && error.status === 429))
            throw error;
          checks.push("图片上传额度不足，请人工补图。");
          break;
        }
        const index = images.length;
        images.push(metadata);
        credits.push(creditLine(image, index));
        if (!cover) cover = url;
        else {
          const after = Math.min(
            parts.length - 1,
            Math.floor((parts.length * index) / art.length),
          );
          parts[after] +=
            "\n\n" +
            buildImageMarker(url, metadata.credit, {
              ratio: "auto",
              wrap: "center",
              width: 100,
            });
        }
      }
      if (credits.length) parts.push(...credits);
      const draft = {
        title,
        summary,
        body: parts.join("\n\n"),
        tag,
        cover,
        sources: sources.map((s) => s.url),
      };
      return { draft, position, report: { checks, sources, images } };
    },
  );
  materialize(db, actor, run, topics, client.id);
  if (files.length)
    record(db, { actorId: actor, action: "ai:draft-image", reason: run });
}

export function discardFiles(dir: string, files: string[]) {
  for (const name of files) {
    try {
      unlinkSync(join(dir, name));
    } catch {
      console.error("采编任务回滚后未能移除临时配图。");
    }
  }
}
