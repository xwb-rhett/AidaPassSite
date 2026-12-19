import { resolve } from "node:path";
import { openDatabase } from "../backend/dist/database.js";
import { createColumnApp } from "./column-app.mjs";

const port = Number(process.env.PREVIEW_PORT || 3107);
const origin = "http://127.0.0.1:" + port;
const db = openDatabase(resolve("data/columns-" + port + ".sqlite"));
const products = "/assets/products/";
const cover = {
  room: "mecha_cockpit_bay_schematic_1794982546308.jpg",
  orbital: "mecha_orbital_telemetry_deck_1794982547280.jpg",
  bot: "gear_petti_desk_companion_1794928344002.jpg",
  pin: "gear_wearable_ai_pin_1794928344744.jpg",
  core: "mecha_hardware_core_module_1794982547888.jpg",
  box: "gear_desktop_compute_cube_1794928343240.jpg",
  studio: "energy-resupply-station-minimal.png",
  blue: "energy-charge-mecha.png",
  sport: "cybersight-z1/lifestyle.jpg",
  glass: "cybersight-z1/white-rear.jpg",
  city: "energy-resupply-station.png",
};
// Only this local launcher installs the removable layout examples.
// No owner, traffic, endorsement, ranking or user accounts are simulated.
const news = [
  [
    6,
    "深度观察",
    "一个人，能不能带一支 AI 团队？",
    "从整理素材到拆解任务，看看有哪些工作适合交给智能体，哪些决定仍然需要自己来做。",
    "orbital",
    "把一份选题交给三个角色。一个负责找资料，一个列出反例，最后一个检查出处。把这些角色放进工作流之前，最好先用同一道题分别试一遍。",
  ],
  [
    12,
    "AI 动态",
    "本地模型的第一道门槛，可能是内存",
    "模型大小只是一部分。选择设备之前，还要估算上下文长度和同时运行的应用。",
    null,
    "试着记录一次典型的工作过程，包括打开了哪些资料、同时处理多少个任务，再决定要比较哪组配置。",
  ],
  [
    26,
    "产品发布",
    "把语音助手做成一枚随身夹子，能省下几次掏手机？",
    "硬件观察从一个动作开始。怎样快速录入，如何确认正在收音，又在哪里删除记录？",
    "pin",
    "走路时想到一个点子，最想要的是说完就走。设备的反馈方式和回看记录的步骤，同样值得关注。",
  ],
  [
    39,
    "行业快讯",
    "开源工具周报看什么？先查更新日志里的兼容性",
    "看版本号之前，先看自己的系统、插件和数据格式是否还受支持。",
    null,
    "先在小样本上检查导入和导出，再安排升级。",
  ],
  [
    61,
    "深度观察",
    "当眼镜开始播报训练信息，耳机还要带吗？",
    "一次只比较一个场景。跑步、通勤和室内办公，对环境声的需求各不相同。",
    "sport",
    "一副眼镜能承担多少工作？从运动提示、播客和接听电话三个场景分别评估，会比看一串参数更清楚。",
  ],
  [
    90,
    "AI 动态",
    "从一个提示词到一套能复用的流程",
    "怎样保留每次输入与输出的差异，让下一次复盘有据可查。",
    null,
    "要复用一段提示词，先记录需要准备的材料和结果应该长什么样。",
  ],
  [
    156,
    "产品发布",
    "小主机的下一站，是桌面上的个人算力中心吗？",
    "体积、噪声、扩展空间和能耗，决定了日常使用的感受。",
    "box",
    "对一台长期放在桌面的电脑，风扇噪声和待机功耗同样重要。",
  ],
  [
    212,
    "深度观察",
    "桌面机器人，为什么要有一双会动的眼睛？",
    "看表情、声音和灯光怎样传达等待与忙碌的状态。",
    "bot",
    "屏幕上只有一双眼睛时，怎样表达一句话有没有听清楚？可以先给每个状态画一个小草图。",
  ],
  [
    293,
    "AI 动态",
    "从概念草图到产品说明，如何让多张图保持同一个设计？",
    "把必须保留的外形、接口和材质拆成可检查的项目，减少反复返工。",
    "core",
    "给草图标出三个关键比例，检查每一轮生成结果。",
  ],
  [
    456,
    "行业快讯",
    "读懂演示视频，先看哪些环节被剪掉了",
    "留意等待时间、重复尝试和人工校对。",
    null,
    "把视频拆成动作和结果两列，有助于识别省略的部分。",
  ],
  [
    960,
    "AI 动态",
    "语音转写完成后，怎样核对人名和数字？",
    "试试把需要人工确认的地方集中到一张短表里。",
    null,
    "把可疑片段的原文和时间码留在旁边，避免丢失语境。",
  ],
  [
    1480,
    "深度观察",
    "设计一块不会打扰人的信息屏",
    "当每条消息都能推送，如何决定哪些值得占据桌面？",
    "room",
    "先给消息排个优先级，再考虑用颜色或动效区分。",
  ],
  [
    2400,
    "产品发布",
    "随身设备的续航标注里，藏着哪些测试条件？",
    "留意亮度、音量和连接条件，了解数据适用的范围。",
    null,
    "将参数和测试环境一起记录，比较时会更清楚。",
  ],
];
const community = [
  [
    8,
    "作品展示",
    "给桌面小伙伴画了六种表情",
    "只用两颗眼睛，试着做出好奇、打盹和专注。",
    "bot",
    "我把眼睛的高度和眨动频率做成两个变量。下一步想试试，大家能否一眼分辨等待和思考。",
    "小凛",
  ],
  [
    19,
    "AI 工作流",
    "把两小时的访谈，整理成一页选题笔记",
    "先按说话人分段，再给每个观点附上原始时间码。最后我只读有分歧的部分，回听原话。",
    null,
    "先选十分钟对话做样本，检查哪些摘要过度简化。记得获得参与者同意并处理隐私信息。",
    "泊岸",
  ],
  [
    36,
    "经验分享",
    "迷你主机藏在显示器后，线怎么走？",
    "做了两版走线图，给常拔的接口多留一点空间。",
    "box",
    "先列出每条线连接的设备，标出需要经常拔插的接口。",
    "原野",
  ],
  [
    62,
    "提问求助",
    "你们怎么让 AI 记住一个长项目？",
    "我试过每天留一份交接笔记。到了第二周，过时的决定和新计划混在一起。大家怎么整理？",
    null,
    "目前打算保留一份简短说明，把历史记录单独归档。",
    "Faye",
  ],
  [
    104,
    "作品展示",
    "做了一个太空港的等候画面",
    "先定构图，再尝试不同的留白和光源。",
    "studio",
    "画面右侧留了一块给时间和日历，飞船只在整点移动。",
    "南枝",
  ],
  [
    156,
    "AI 工作流",
    "一段语音，生成三个待办",
    "我把任务、时间和要确认的问题分开输出。",
    "pin",
    "只给有明确截止日的任务加日期，剩下的留到当天一起核对。",
    "木杉",
  ],
  [
    220,
    "作品展示",
    "试着给一台虚构设备画拆解图",
    "同一个外壳，换了三种接口布局。",
    "core",
    "先确定最常用的接口应该在哪里，再从正面和侧面检查位置。",
    "纸舟",
  ],
  [
    350,
    "经验分享",
    "做周报先删掉清单里最吵的那一列",
    "我把每天的流水账收起来，周报只保留成果、问题和下周要做的事。",
    null,
    "周五先写三句话总结，再挑出必要的附件。",
    "阿衡",
  ],
  [
    540,
    "提问求助",
    "做动态壁纸，怎么让文字始终清楚？",
    "浅色背景和复杂线稿放在同一屏时，时钟很容易被淹没。",
    "room",
    "我现在做了一块半透明底色，也想知道还有哪些办法。",
    "North",
  ],
  [
    1190,
    "AI 工作流",
    "把老照片的整理规则交给 AI 之前",
    "先拿一份副本，只输出整理建议，不直接动原文件。",
    null,
    "从十张开始，把自己的规则写清楚，让不确定的照片保留原状。",
    "拾光",
  ],
];
const insert = db.prepare(
  "INSERT INTO articles (id,idempotency_key,section,title,summary,body,tag,cover,author,created_at,payload_hash) VALUES(?,?,?,?,?,?,?,?,?,?,'sample') ON CONFLICT(id) DO NOTHING",
);
if (process.env.PREVIEW_EMPTY !== "1")
  db.transaction(() => {
    // Only the isolated column preview starts with sample articles visible.
    db.prepare(
      "INSERT INTO sample_visibility_history(version,enabled,at) SELECT 0,1,? WHERE NOT EXISTS (SELECT 1 FROM sample_visibility_history)",
    ).run(new Date().toISOString());
    for (const [section, rows] of Object.entries({
      news,
      literacy: community,
    })) {
      rows.forEach(([age, tag, title, summary, media, body, author], i) => {
        const id = "sample-" + section + "-" + i;
        insert.run(
          id,
          id,
          section,
          title,
          summary,
          body,
          tag,
          media ? products + cover[media] : null,
          author || "前线编辑部",
          new Date(Date.now() - 60000 * age).toISOString(),
        );
      });
    }
  })();
if (process.argv.includes("--seed-only")) {
  db.close();
  process.exit(0);
}
const app = createColumnApp(db, {
  port,
  localSignup: process.env.PREVIEW_LOCAL_SIGNUP === "1",
  webRoot: resolve(process.env.PREVIEW_DIST || "frontend/dist"),
  uploadDir: resolve("data/uploads-" + port),
});
const server = app.listen(port, "127.0.0.1", () =>
  console.log("栏目预览 " + origin + "/news"),
);
for (const sig of ["SIGTERM", "SIGINT"])
  process.once(sig, () => {
    app.emit("shutdown");
    server.close(() => db.close());
  });
