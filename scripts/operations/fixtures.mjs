import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const people = {
  "ops-admin": "admin",
  "ops-reviewer": "reviewer",
  "ops-author": "author",
  "ops-editor": "夏铭",
  "ops-writer": "前线采编助手",
  "ops-checker": "内容校对助手",
};
export const roles = {
  "ops-admin": "admin",
  "ops-reviewer": "reviewer",
  "ops-writer": "agent-writer",
  "ops-checker": "agent-reviewer",
};

// Sample IDs are reserved for seeded articles and cannot be submitted by users.
export function seedSamples(db) {
  const add = db.prepare(
    `INSERT INTO articles (id,idempotency_key,section,title,summary,body,tag,cover,author,created_at,payload_hash)
    VALUES (@id,@id,@section,@title,@text,@text,@tag,@cover,'排版编辑',@at,'sample')`,
  );
  const at = new Date(Date.now() - 3600000).toISOString();
  add.run({
    id: "sample-news-glasses",
    section: "news",
    tag: "深度观察",
    title: "眼镜能播报配速了，跑步还要戴耳机吗？",
    text: "跑步时想听清配速，也想听见身后的车声。我们把开放式音频眼镜和耳机带上了同一条跑道。",
    cover: "/assets/products/cybersight-z1/lifestyle.jpg",
    at,
  });
  add.run({
    id: "sample-literacy-studio",
    section: "literacy",
    tag: "提问求助",
    title: "做动态壁纸，怎么让文字始终清楚？",
    text: "浅色背景和复杂线稿放在同一屏时，时钟很容易被淹没。大家会怎样处理？",
    cover: null,
    at,
  });
}

// Use the real API for publication, attachment ownership, role changes and
// review history. No fixture bypasses the server's authorization decisions.
export async function seedOperations(origin, dist) {
  let access;
  async function write(who, path, body, method = "POST") {
    const image = Buffer.isBuffer(body);
    const response = await fetch(origin + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        Authorization:
          "Bearer " +
          (who === "writer"
            ? access
            : who.startsWith("apagt_")
              ? who
              : "ops-" + who),
        "Idempotency-Key": randomUUID(),
        "Content-Type": image ? "image/jpeg" : "application/json",
      },
      body: image ? body : JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(path + " " + response.status + " " + result.error);
    return result;
  }
  const ids = {};
  for (const [subject, nickname] of Object.entries(people)) {
    if (roles[subject]?.startsWith("agent-")) continue;
    const who = subject.slice(4);
    ids[who] = (await write(who, "/profile", { nickname }, "PUT")).profile.id;
  }
  await write(
    "admin",
    "/operations/users/" + ids.editor,
    {
      version: 0,
      role: "creator",
    },
    "PATCH",
  );
  const publish = (who, title, tag, body, options = {}) =>
    write(who, "/articles", {
      idempotencyKey: randomUUID(),
      section: "news",
      consent: true,
      title,
      tag,
      body,
      ...options,
    });

  const old = await publish(
    "editor",
    "智能眼镜试戴手记",
    "装备观察",
    "从屏幕到镜片，实测显示区域和镜框重量对日常佩戴的影响。",
  );
  const approved = await write("reviewer", "/reviews/" + old.id, {
    version: old.version,
    decision: "approve",
    note: "已核对产品型号。",
  });
  await write("admin", "/operations/articles/" + old.id, {
    version: approved.version,
    action: "take_down",
    reason: "等待作者补充试戴照片的使用授权。",
  });
  await publish(
    "editor",
    "用一把旧键盘控制工作室灯光",
    "改造手记",
    "我从闲置的机械键盘上拆下四枚轴体，配合一块小控制板，把开灯、调光和切换场景放在同一排。\n\n调试时先让每个按键输出不同的字符，确认没有误触，再连接灯光控制器。",
    {
      section: "literacy",
      cover: "/assets/products/gear_geek_mech_keyboard_1794928344364.jpg",
    },
  );
  const live = await publish(
    "author",
    "离线语音笔记的三次试录",
    "玩家视角",
    "同一段两分钟的录音，我分别在书房、街边和地铁站试录。安静环境中，人名和中英文混排最值得复核。",
  );
  const reviewed = await write("reviewer", "/reviews/" + live.id, {
    version: live.version,
    decision: "approve",
  });
  const issued = await write("admin", "/operations/agents", {
    name: "演示采编",
    role: "writer",
    days: 1,
    actions: ["upload", "create", "submit"],
    owner: "演示管理员",
  });
  access = (await write(issued.token, "/agents/v1/token", {})).accessToken;
  const submit = async (title, tag, body, options = {}) => {
    const draft = await write("writer", "/agents/v1/submissions", {
      title,
      tag,
      body,
      ...options,
    });
    await write("writer", "/agents/v1/submissions/" + draft.id + "/submit", {
      version: draft.version,
    });
  };
  const cover = await write(
    "writer",
    "/agents/v1/assets",
    readFileSync(
      join(dist, "assets/products/gear_desktop_compute_cube_1794928343240.jpg"),
    ),
  );
  await submit(
    "把小模型装进桌面算力盒",
    "新鲜科技",
    "断开网络后，桌面上的小盒子还能做什么？我们选了三项日常任务，观察本地模型在整理笔记、归类文件和查找资料时的表现。\n\n## 先从一页笔记开始\n\n把会议记录拆成几段，每段只提取一条结论，并保留引用的原句。遇到日期不明确的内容，先标记为待确认。\n\n## 文件留在本地\n\n用相同的笔记重复测试，分别记录冷启动和连续生成的时间。下一轮会加入长文档，比较内存占用和检索效果。",
    {
      cover: cover.url,
      summary: "一次断网体验，看看掌心大小的设备能否独立完成三项日常任务。",
    },
  );
  await publish(
    "editor",
    "开源社区里的模块化桌面伙伴",
    "产品发布",
    "这款桌面原型把显示、扬声器和传感器拆成三个可替换模块。设计者还在整理外壳文件和装配指南。\n\n对新手而言，先用显示模块做一块专注时钟，就可以验证主要交互。",
    { cover: "/assets/products/gear_petti_desk_companion_1794928344002.jpg" },
  );
  await write(
    "author",
    "/profile/articles/" + live.id,
    {
      action: "edit",
      version: reviewed.version,
      section: "news",
      consent: true,
      title: "离线语音笔记实测，地铁站里能听清多少？",
      tag: "玩家视角",
      body:
        live.body +
        "\n\n在地铁站里，我先背对站台广播，又换到出入口录了一遍。两段录音的差别主要出现在数字和专有名词上。",
    },
    "PATCH",
  );
  await submit(
    "众筹硬件交付前，先看这三份材料",
    "深度观察",
    "从概念图走到量产，团队需要公开哪些进度？这次我们按时间整理了功能样机演示、试产记录和发货计划三个节点。",
  );
  await write(
    "admin",
    "/operations/agents/" + issued.client.id + "/revoke",
    {},
  );
}
