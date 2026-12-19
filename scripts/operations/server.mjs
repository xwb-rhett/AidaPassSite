import express from "express";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createApp, requestedCount } from "../../backend/dist/app.js";
import { openDatabase } from "../../backend/dist/database.js";
import { sandboxCookies } from "../sandbox-cookies.mjs";
import { people, roles, seedOperations, seedSamples } from "./fixtures.mjs";

const dist = resolve(import.meta.dirname, "../../frontend/dist");
const host = "127.0.0.1";
export async function startOperations(
  port = 3177,
  readIndex = () => readFileSync(join(dist, "index.html"), "utf8"),
) {
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("OPS_PORT 必须是有效端口。");
  if (port === 3147 || port === 3167)
    throw new Error("该端口用于管理员登录，请为演练选择其他端口。");
  // Each navigation needs the current build's asset names and the demo login.
  function entryPage() {
    const html = readIndex()
      .replace('<script src="/cat-login.js"></script>', "")
      .replace("<!-- AIDAPASS_DEMO -->", '<script src="/__demo.js"></script>');
    if (
      !html.includes("/__demo.js") ||
      /cat-login\.js|workbuddy-cloud-sdk/.test(html)
    )
      throw new Error("无法替换演示登录，请检查构建后的入口。");
    return html;
  }
  entryPage();
  const server = createServer().listen(port, host);
  await once(server, "listening");
  const authority = host + ":" + server.address().port;
  const origin = "http://" + authority;
  let api, db, dir;
  async function close() {
    api?.emit("shutdown");
    const done = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await done;
    db?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
  try {
    dir = mkdtempSync(join(tmpdir(), "aidapass-operations-"));
    db = openDatabase(":memory:");
    seedSamples(db);
    api = createApp(db, {
      origin,
      articleRoles: roles,
      agentApi: true,
      // The loopback demo must never pick up a deployment's model or keys.
      aiModel: {
        name: "本机示例（模拟）",
        dailyLimit: 100,
        async generate(_system, input) {
          const {
            action,
            skills,
            original,
            area,
            context,
            instruction,
            prompt,
          } = JSON.parse(input);
          if (action === "job") {
            const count =
              requestedCount(instruction, prompt) ?? (area === "news" ? 3 : 1);
            if (area === "news")
              return JSON.stringify({
                topics: [
                  {
                    title: "桌面机械臂能为创客做什么？",
                    tag: "新鲜科技",
                    summary: "从实际操作和开源支持两个角度观察桌面机械臂。",
                    body: "对照项目公告核对发布日期，再挑选一个值得追踪的技术变化。\n\n## 待核实\n\n实测负载和重复定位精度如何？开发者能否取得完整的控制接口？\n\n本机演示选题，尚未核实来源。",
                  },
                  {
                    title: "离线语音助手的响应速度如何测试？",
                    tag: "AI 动态",
                    summary: "把唤醒、识别与推理分别计时。",
                    body: "在相同设备和环境下，记录从说出唤醒词到收到回复的时间。\n\n## 待核实\n\n补齐模型版本、硬件条件和原始测试记录。\n\n本机演示选题，尚未核实来源。",
                  },
                  {
                    title: "开源电子纸信息屏适合长期放在桌上吗？",
                    tag: "玩家视角",
                    body: "记录不同刷新频率下的耗电与残影，核对屏幕型号、固件版本和项目授权。\n\n本机演示选题，尚未核实来源。",
                  },
                  {
                    title: "本地模型的内存需求怎么估算？",
                    tag: "深度观察",
                    body: "比较不同量化方式和上下文长度下的内存占用，核实模型版本与测量条件。\n\n本机演示选题，尚未核实来源。",
                  },
                  {
                    title: "小型创客项目如何验证众筹样机？",
                    tag: "装备观察",
                    body: "从演示视频和工程样机入手，核对功能完成度、交付计划及第三方验证记录。\n\n本机演示选题，尚未核实来源。",
                  },
                ].slice(0, count),
              });
            const suggestions = {
              community: [
                "从最近的实作话题里挑一个新手能复现的步骤，邀请作者分享踩坑经验。",
                "你用 AI 改造了哪些日常工具？晒出改造前后的操作流程。",
                "工作台上哪件小装备最耐用？聊聊使用时间和维护方式。",
                "最近尝试了哪个开源项目？分享安装步骤和运行环境。",
                "如果给老设备一次升级机会，你最想换掉什么？",
              ],
              gear: [
                "检查目录中的适用场景和兼容条件，优先补齐选购前需要确认的细节。",
                "核对设备的供电要求，说明需要额外准备的配件。",
                "按桌面空间整理尺寸和摆放建议，缺失的数据标为待核实。",
                "比较不同接口的适配条件，列出下单前要确认的问题。",
                "整理日常维护建议，注明需要另购的耗材。",
              ],
              energy: [
                "检查演示分档的适用人群说明。当前没有真实计费或用量数据。",
                "给第一次体验的用户说明如何查看演示档位。",
                "从短期试用场景出发，解释演示档位的选择思路。",
                "梳理演示页面的用量名词，避免被误读为实际账单。",
                "整理演示档位的常见问题，标注需要后续确认的内容。",
              ],
            };
            const facts = [
              context.catalog && `读取 ${context.catalog.length} 条公开条目`,
              context.metrics && `栏目共 ${context.metrics.total} 项`,
              `加载 ${skills.length} 项技能`,
            ];
            const note = `演示结果 · ${facts.filter(Boolean).join("，")}。`;
            return JSON.stringify({
              topics: suggestions[area].slice(0, count).map((text) => ({
                title: text.split(/[，。？]/)[0],
                body: note + "\n\n" + text,
              })),
            });
          }
          if (action === "ask")
            return `模拟试写 · 已加载 ${skills.length} 项技能。建议先核对项目方公告，区分预计发货和零售上市时间。`;
          return JSON.stringify({
            title: original
              ? "桌面机械臂预计 11 月发货（模拟修订）"
              : "桌面机械臂公布首批发货计划（模拟稿）",
            summary: "演示稿件仅用于本机审核流程。",
            body:
              "项目方预计 11 月向首批支持者发货。" +
              (original ? "现有材料未说明零售时间。" : "") +
              "\n\n本机模拟生成，未访问来源链接。已加载 " +
              skills.length +
              " 项技能。",
            tag: "新鲜科技",
          });
        },
      },
      uploadDir: dir,
      rateLimit: 1200,
      profileFetch: async (_url, options) => {
        const token = new Headers(options.headers).get("Authorization");
        const sub = token?.startsWith("Bearer ") && token.slice(7);
        return sub && Object.hasOwn(people, sub)
          ? Response.json({ sub })
          : new Response(null, { status: 401 });
      },
      sendMail: async () => {},
    });
    const app = express();
    app.disable("x-powered-by");
    app.use((req, res, next) => {
      const entry =
        req.method === "GET" &&
        req.get("sec-fetch-mode") === "navigate" &&
        ["/", "/__demo", "/login.html", "/operations"].includes(req.path);
      if (
        req.get("host") !== authority ||
        (req.get("origin") && req.get("origin") !== origin) ||
        (!entry &&
          ["cross-site", "same-site"].includes(req.get("sec-fetch-site")))
      )
        return res.status(403).json({ error: "仅限本机同源访问。" });
      res.set({
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      });
      next();
    });
    app.get(["/__demo", "/login.html"], (_req, res) =>
      res.sendFile(join(import.meta.dirname, "chooser.html")),
    );
    app.get("/__demo.js", (_req, res) =>
      res.sendFile(join(import.meta.dirname, "demo.js")),
    );
    app.use(
      "/assets",
      express.static(join(dist, "assets"), {
        index: false,
        fallthrough: false,
      }),
    );
    app.use(sandboxCookies(server.address().port, "ops"), api);
    app.get("*", (_req, res) => res.type("html").send(entryPage()));
    server.on("request", app);
    await seedOperations(origin, dist);
    return { origin, close };
  } catch (error) {
    await close();
    throw error;
  }
}
if (import.meta.main) {
  const { origin, close } = await startOperations(
    Number(process.env.OPS_PORT || 3177),
  );
  console.log("AidaPass 本机运营演示  " + origin + "/__demo");
  console.log("身份与稿件均为模拟数据，Ctrl+C 停止并清理。");
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, close);
}
