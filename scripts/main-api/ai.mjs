import { artStyles, artTextLimit } from "@aidapass/shared/artDirection";
import {
  modelDiscovery,
  modelNamePattern,
  providerOptions,
} from "@aidapass/shared/modelProviders";
import { op, param, ref } from "./helpers.mjs";
import { schemas as agent } from "./agents.mjs";
import { paths as content } from "./content.mjs";

const text = { type: "string" };
const nullable = { type: ["string", "null"] };
const flag = { type: "boolean" };
const count = { type: "integer", minimum: 0 };
const version = { type: "integer", minimum: 1 };
const time = { ...text, format: "date-time" };
const uuid = { ...text, format: "uuid" };
const name = { ...text, pattern: "^[a-z]+(?:-[a-z]+)*$", maxLength: 64 };
const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const { days, dailyLimit, code } = agent.AgentClientInput.properties;
const modelChange = {
  version: { ...count, description: "使用最近读取的模型配置版本，初始为 0。" },
  code: ref("MemberTotp"),
};
const modelKey = {
  ...text,
  format: "password",
  writeOnly: true,
  minLength: 8,
  maxLength: 512,
  pattern: "^[!-~]+$",
  description:
    "使用所选服务商的密钥。仅在同一服务商已有加密密钥时可省略以复用。讯飞星火使用 HTTP APIPassword。",
};
const toolKey = {
  ...modelKey,
  type: ["string", "null"],
  description: "省略以复用，传 null 移除，替换时提交 8–512 个可见 ASCII 字符。",
};
const imageProvider = {
  type: "string",
  enum: ["openai", "seedream"],
  description:
    "seedream 仅使用火山方舟 Agent Plan 专属接口。服务商与生图密钥一起保存，未配置时兼容值为 openai。",
};
const imageLimit = {
  ...count,
  maximum: 50,
  description: "每日生图请求上限，0 表示禁用。UTC 零点重置。",
};
const press = {
  oneOf: [ref("AiPress"), { type: "null" }],
  description:
    "仅前线岗位可配置联网成稿。编辑前线岗位时省略以保留，传 null 切回普通选题。提交新配置时请一并填写要保留的 art 生图要求。切至其他栏目自动清除。",
};
const artText = (description) => ({
  ...text,
  maxLength: artTextLimit,
  description,
});
const newsOnly = {
  if: { properties: { area: { const: "news" } } },
  else: { properties: { press: { type: "null" } } },
};
const discoveryIds = (mode) =>
  Object.keys(modelDiscovery).filter((id) => modelDiscovery[id] === mode);
const modelErrors = {
  403: "仅允许已登录主站的管理员操作，模拟身份不可写入。",
  409: "模型版本冲突、由服务器管理或已断开，请重新读取配置。",
  429: "操作过于频繁，请稍后重试。",
};
const markdown = {
  ...text,
  minLength: 1,
  maxLength: 12000,
  description:
    "纯文本 SKILL.md。以 ---、name、description 和 --- 四行开头，后接非空正文。不得包含凭证。",
};
const generate = {
  prompt: { ...text, pattern: "\\S", minLength: 1, maxLength: 6000 },
  skills: { type: "array", items: name, uniqueItems: true, maxItems: 3 },
};
const jobFields = {
  name: {
    ...text,
    pattern: /^(?=.*\S)[^\u0000-\u001f\u007f]+$/.source,
    minLength: 1,
    maxLength: 32,
    description: "去除首尾空格后须全站唯一，英文字母不区分大小写。",
  },
  area: {
    ...text,
    enum: ["news", "community", "gear", "energy"],
    description: "当前所属栏目，可改为前线、基地、装备或能量仓。",
  },
  instruction: { ...text, pattern: "\\S", minLength: 1, maxLength: 2000 },
  permissions: {
    type: "array",
    items: { ...text, enum: ["catalog", "metrics"] },
    uniqueItems: true,
    description:
      "仅限所选栏目。catalog 读取最多 10 项公开条目，metrics 读取汇总数量。空数组表示不读取栏目数据。能量仓仅为演示分档。",
  },
  skills: generate.skills,
  dailyLimit: {
    ...version,
    maximum: 100,
    description: "岗位每日模型调用上限，受全站上限约束。UTC 零点重置。",
  },
  dailyAt: {
    ...nullable,
    pattern: "^([01]\\d|2[0-3]):[0-5]\\d$",
    description:
      "北京时间 HH:mm，每日一次，错过 15 分钟执行窗口后跳过。设为 null 时只接受手动运行。",
  },
  enabled: flag,
};
const jobInput = (extra = {}) => ({
  ...object({ ...jobFields, ...extra, code, press }, [
    ...Object.keys(jobFields),
    ...Object.keys(extra),
  ]),
  allOf: [newsOnly],
  if: { properties: { enabled: { const: true } } },
  then: { required: ["code"] },
  else: { not: { required: ["code"] } },
});
const runFields = {
  id: uuid,
  createdAt: time,
  model: nullable,
  skills: { type: "array", maxItems: 3, items: object({ name, version }) },
  status: { ...text, enum: ["running", "done", "failed"] },
  output: text,
};
const articleId = { ...text, minLength: 1, maxLength: 64 };
const target = { articleId, version };
const sources = { ...ref("AgentSources"), minItems: 1 };
const story = {
  id: articleId,
  title: text,
  version,
  status: agent.AgentSummary.properties.status,
};
const runArea = {
  ...jobFields.area,
  description: "执行任务时的所属栏目，后续更改岗位栏目不影响此值。",
};
const jobDraft = {
  runId: uuid,
  area: runArea,
  position: {
    ...count,
    maximum: 4,
    description: "本次运行内的原始序号，从 0 开始。",
  },
  createdAt: time,
};
const jobCopy = {
  version,
  title: {
    ...agent.AgentDraft.properties.title,
    pattern: /^(?=.*\S)[^\r\n]+$/.source,
  },
  summary: { ...text, maxLength: 160 },
  body: { ...text, pattern: "\\S", minLength: 1, maxLength: 24000 },
};
const privateFields = {
  ...jobDraft,
  id: { type: "null" },
  status: { const: "private" },
  ...jobCopy,
};
const articleFields = { ...jobDraft, ...story };
const manuscript = {
  ...story,
  author: text,
  body: text,
  summary: text,
  tag: text,
  cover: nullable,
  sources: ref("AgentSources"),
};
const httpsUrl = { ...text, format: "uri", pattern: "^https://" };
const trashedAt = { ...time, description: "仅回收站条目返回移入时间。" };
const upload = content["/api/uploads"].post;
const request = (action, fields) => {
  const properties = { requestId: uuid, action: { const: action }, ...fields };
  return object(
    properties,
    Object.keys(properties).filter((key) => key !== "skills"),
  );
};
export const schemas = {
  AiToolSettings: object({
    version: count,
    search: { ...flag, description: "已保存 Tavily 搜索密钥。" },
    images: { ...flag, description: "已保存生图密钥。" },
    imageProvider,
    imageModel: text,
    imageLimit,
    imageUsed: { ...count, description: "当日已发起的生图请求数。" },
  }),
  AiArtDirection: {
    ...object(
      {
        style: {
          ...text,
          enum: Object.keys(artStyles),
          default: "flat",
          description: "依次为" + Object.values(artStyles).join("、") + "。",
        },
        prompt: artText("所有生成图片的通用提示词。"),
        negative: artText("反向提示词，描述希望避免的元素。"),
        cover: artText("仅用于首张封面图。"),
        inline: artText("仅用于第二张及后续正文插图。"),
      },
      [],
    ),
    description:
      "仅在 AI 生图或优先图库未找到图片时使用。各字段均可省略，文本去除首尾空白，请勿提交链接、邮箱或密钥。",
  },
  AiPress: object(
    {
      query: {
        ...text,
        minLength: 2,
        maxLength: 160,
        pattern: /^(?!.*[Hh][Tt][Tt][Pp][Ss]?:\/\/)[^\u0000-\u001f\u007f@]+$/
          .source,
        description: "单行公开检索词。请勿填写网址、邮箱、密钥或个人信息。",
      },
      days: { type: "integer", enum: [1, 3, 7] },
      sites: {
        type: "array",
        items: {
          ...text,
          enum: [
            "github.com",
            "reddit.com",
            "x.com",
            "youtube.com",
            "kickstarter.com",
          ],
        },
        uniqueItems: true,
        maxItems: 5,
        description:
          "仅在所选站点内查找资料。空数组允许全网检索和补查早期原始资料。",
      },
      count: { ...version, maximum: 5, description: "每次撰写篇数。" },
      length: {
        ...text,
        enum: ["brief", "standard", "deep"],
        description: "目标分别为 400–600、800–1200 和 1500–2200 字。",
      },
      images: {
        ...text,
        enum: ["none", "commons", "generate", "auto"],
        description:
          "依次为不配图、仅用 Wikimedia Commons、仅生成、优先图库并用生成补足。",
      },
      imageCount: {
        ...version,
        maximum: 3,
        description:
          "每篇配图上限，含首图封面。配置岗位时即使不配图仍填写 1–3。",
      },
      art: ref("AiArtDirection"),
    },
    ["query", "days", "sites", "count", "length", "images", "imageCount"],
  ),
  AiPressReport: {
    ...object({
      checks: { type: "array", items: text },
      sources: {
        type: "array",
        maxItems: 5,
        items: object(
          {
            url: httpsUrl,
            title: text,
            publishedAt: time,
            quote: {
              ...text,
              maxLength: 120,
              description: "初稿核验时匹配的引句节选。",
            },
          },
          ["url", "title"],
        ),
      },
      images: {
        type: "array",
        maxItems: 3,
        items: object(
          { credit: text, source: httpsUrl, license: text, creator: text },
          ["credit"],
        ),
      },
    }),
    readOnly: true,
    description:
      "生成时需要核实的事项、本篇采用的资料和配图署名。人工保存时不提交此字段。",
  },
  AiModelSettings: object({
    source: {
      ...text,
      enum: ["none", "saved", "environment", "demo"],
      description:
        "none 未接入，saved 已在后台保存，environment 由服务器管理，demo 是模拟身份。后两种只读。",
    },
    version: count,
    provider: {
      ...nullable,
      description: "后台保存的服务商 ID，其他来源为 null。",
    },
    name: nullable,
    dailyLimit: {
      type: "integer",
      minimum: 1,
      maximum: 1000,
      description: "模型每日调用上限。",
    },
    providers: {
      type: "array",
      items: object({
        id: text,
        label: text,
        url: { ...text, format: "uri", pattern: "^https://" },
        suggestedModel: text,
      }),
    },
  }),
  AiTask: {
    oneOf: [
      request("ask", generate),
      request("create", { ...generate, sources }),
      request("revise", { ...generate, sources, ...target }),
      request("submit", target),
    ],
  },
  AiRun: object({
    ...runFields,
    action: { ...text, enum: ["ask", "create", "revise", "submit"] },
    articleId: nullable,
    version: { ...version, type: ["integer", "null"] },
  }),
  AiJob: {
    ...object(
      { ...jobFields, id: uuid, version, used: count, updatedAt: time, press },
      [...Object.keys(jobFields), "id", "version", "used", "updatedAt"],
    ),
    ...newsOnly,
  },
  AiJobRun: object(
    {
      ...runFields,
      jobId: uuid,
      area: runArea,
      version: { ...version, description: "运行时的岗位版本。" },
      trigger: { ...text, enum: ["manual", "daily"] },
      drafts: {
        type: "array",
        maxItems: 5,
        items: ref("AiArticleSummary"),
        description:
          "仅含本次运行仍可访问的采编稿件，按 id 读取详情。稿件全部移入回收站、彻底删除或已关联但不可访问时返回空数组。文字稿请查岗位稿件列表。",
      },
      draftMessage: {
        ...text,
        description: "未转为采编稿件或关联稿件暂不可访问时的提示。",
      },
    },
    [...Object.keys(runFields), "jobId", "area", "version", "trigger"],
  ),
  AiArticleSummary: object(story),
  AiPrivateDraft: object(privateFields),
  AiJobDraft: {
    oneOf: [
      object({ ...privateFields, trashedAt }, Object.keys(privateFields)),
      object(
        {
          ...articleFields,
          trashedAt,
          hasPublishedVersion: {
            const: true,
            description: "已有公开版本，此稿件不能移入回收站。",
          },
        },
        Object.keys(articleFields),
      ),
    ],
  },
  AiArticle: object(
    { ...manuscript, report: ref("AiPressReport") },
    Object.keys(manuscript),
  ),
  AiDraftUpdate: object({
    requestId: uuid,
    version,
    ...agent.AgentDraft.properties,
    summary: { ...text, maxLength: 160, description: "留空时从正文提取。" },
    cover: {
      ...agent.AgentDraft.properties.cover,
      description: "使用内置采编上传的图片路径，清空封面传 null。",
    },
  }),
  AiOverview: object({
    model: nullable,
    dailyLimit: {
      ...count,
      description:
        "各岗位和内置采编共用的每日模型调用上限，未配置模型时为 0。与采编每日送审额度分开计算。",
    },
    used: { ...count, description: "全站当日模型调用次数，UTC 零点重置。" },
    writer: {
      ...object({ id: uuid, expiresAt: time, revoked: flag, active: flag }),
      type: ["object", "null"],
    },
    runs: { type: "array", items: ref("AiRun"), maxItems: 20 },
  }),
  AiSkill: object({
    name,
    version,
    markdown,
    active: flag,
    description: { ...text, minLength: 1, maxLength: 300 },
    createdAt: time,
  }),
};

const admin = ({ errors, ...params }) =>
  op({
    tag: "AI 运营",
    auth: "member",
    write: !!(params.body || params.requestBody),
    ...params,
    errors: { 403: "仅管理员可操作。", ...errors },
  });
const at = "2026-12-17T02:00:00.000Z";
const skill = {
  name: "source-check",
  version: 1,
  description: "核对前线稿件来源。",
  markdown:
    "---\nname: source-check\ndescription: 核对前线稿件来源。\n---\n标记来源中未确认的内容。",
  createdAt: at,
  active: false,
};
const task = {
  requestId: "44000000-0000-4000-8000-000000000001",
  action: "create",
  prompt: "整理开源项目资讯，保留来源并区分预计与实际进展。",
  sources: ["https://example.org/project"],
  skills: [skill.name],
};
const draft = {
  id: "44000000-0000-4000-8000-000000000002",
  title: "开源语音项目进展",
  status: "draft",
  version: 1,
};
const articleParams = [
  param("path", "id", articleId, "内置采编稿件 ID。", true, draft.id),
];
const article = {
  ...draft,
  author: "内置前线采编 · AI",
  body: "项目方发布了语音识别工具。",
  summary: "语音识别工具开源。",
  tag: "新鲜科技",
  cover: null,
  sources: task.sources,
  report: {
    checks: ["请核实发布日期和开源许可。"],
    sources: [
      {
        title: "语音工具开源公告",
        url: task.sources[0],
        publishedAt: at,
        quote: "项目方公开语音识别工具的本地部署指南。",
      },
    ],
    images: [],
  },
};
const revision = {
  version: draft.version,
  requestId: "44000000-0000-4000-8000-000000000006",
  title: draft.title,
  tag: article.tag,
  summary: article.summary,
  body: "项目方发布了语音识别工具，并公开了本地部署指南。",
  cover: null,
  sources: task.sources,
};
const run = {
  id: task.requestId,
  action: task.action,
  model: "demo",
  createdAt: at,
  status: "done",
  skills: [{ name: skill.name, version: 1 }],
  output: "已保存草稿。",
  articleId: draft.id,
  version: draft.version,
};
const overview = {
  model: run.model,
  dailyLimit: 20,
  used: 0,
  writer: {
    id: "44000000-0000-4000-8000-000000000003",
    expiresAt: "2026-12-24T02:00:00.000Z",
    revoked: false,
    active: true,
  },
  runs: [],
};
const modelSettings = {
  source: "none",
  version: 0,
  provider: null,
  name: null,
  dailyLimit: 20,
  providers: providerOptions,
};
const model = {
  provider: modelSettings.providers[0].id,
  name: modelSettings.providers[0].suggestedModel,
};
const tools = {
  version: 0,
  search: false,
  images: false,
  imageProvider: "openai",
  imageModel: "gpt-image-2.6-flare",
  imageLimit: 0,
  imageUsed: 0,
};
const jobConfig = {
  name: "前线选题助手",
  area: "news",
  instruction: "围绕开源语音工具整理科技选题，并列出需要核实的资料。",
  permissions: ["catalog"],
  skills: [],
  dailyLimit: 3,
  dailyAt: null,
  enabled: true,
};
const job = {
  ...jobConfig,
  id: "44000000-0000-4000-8000-000000000004",
  version: 1,
  used: 0,
  updatedAt: at,
};
const illustratedPress = {
  query: "开源语音识别",
  days: 3,
  sites: ["github.com"],
  count: 2,
  length: "standard",
  images: "generate",
  imageCount: 2,
  art: {
    style: "editorial",
    prompt: "蓝白主色，光线柔和，构图简洁",
    negative: "避免霓虹和密集装饰",
    cover: "桌面麦克风特写，背景留白",
    inline: "用连贯的波形示意声音从录入到识别的过程",
  },
};
const jobParams = [param("path", "id", uuid, "运营岗位 ID。", true, job.id)];
const {
  query,
  count: articleCount,
  length,
  images,
  imageCount,
  art,
} = schemas.AiPress.properties;
const jobRunInput = (fields) => ({
  ...object(fields, ["requestId", "version", "prompt"]),
  // 仅当请求同时指定篇数和逐篇要求时，才能在契约中校验两者是否匹配。
  anyOf: Array.from({ length: articleCount.maximum }, (_, index) => {
    const n = index + 1;
    return {
      properties: {
        press: { properties: { count: { const: n } } },
        articlePrompts: { minItems: n, maxItems: n },
      },
    };
  }),
});
const jobTask = {
  requestId: "44000000-0000-4000-8000-000000000005",
  version: job.version,
  prompt: "优先考虑适合新手参与的项目。",
};
const jobRun = {
  id: jobTask.requestId,
  jobId: job.id,
  area: job.area,
  version: job.version,
  trigger: "manual",
  createdAt: at,
  model: "demo",
  skills: [],
  status: "done",
  output: "1. " + draft.title + "\n" + article.body,
  drafts: [draft],
};
const jobMissing = { 404: "未找到该岗位。" };
const jobRunParams = [
  ...jobParams,
  param("path", "runId", uuid, "本岗位已完成的运行 ID。", true, jobRun.id),
];
const jobDraftParams = [
  ...jobRunParams,
  param(
    "path",
    "position",
    jobDraft.position,
    "本次运行中的原始序号。",
    true,
    0,
  ),
];
const privateDraft = {
  runId: jobRun.id,
  area: jobRun.area,
  position: 0,
  createdAt: jobRun.createdAt,
  id: null,
  status: "private",
  version: 1,
  title: draft.title,
  summary: article.summary,
  body: article.body,
};
const jobRevision = {
  version: 1,
  title: "开源语音项目发布本地部署指南",
  summary: article.summary,
  body: revision.body,
};
const saveJob = {
  output: ref("AiJob"),
  errors: {
    403: "仅管理员可操作，演示身份不能配置联网成稿。",
    409: "请核对岗位名称、版本、数量和技能启用状态。",
    503: "启用岗位前请先接入模型。",
  },
};
const inactive = "采编身份尚未授权、已冻结或已失效。";
const missing = "未找到本身份可见的稿件。";
export const paths = {
  "/api/operations/ai": {
    get: admin({
      id: "getAiOverview",
      summary: "查看共用模型用量、内置采编状态和运行记录",
      description:
        "查看模型名称、全站当日调用量、采编授权及最近 20 次采编任务。各岗位运行记录按岗位单独查询。模型未配置时 model 为空，未签发采编身份时 writer 为空。不会返回服务端密钥。",
      output: ref("AiOverview"),
      example: { ...overview, used: 1, runs: [run] },
    }),
  },
  "/api/operations/ai/model/ids": {
    post: admin({
      id: "listAiModelIds",
      summary: "检索服务商的文本模型 ID",
      description:
        "先读取配置版本。公开目录不接收 key，其他目录可使用新密钥或复用同一服务商已保存的密钥。仅查询目录，不保存配置、不消耗动态码、不生成内容。若目录受限或未列出目标模型，可手动输入后测试。禁止在调试台输入真实密钥。",
      body: {
        oneOf: [
          object({
            version: modelChange.version,
            provider: { ...text, enum: discoveryIds("public") },
          }),
          object(
            {
              version: modelChange.version,
              provider: { ...text, enum: discoveryIds("key") },
              key: modelKey,
            },
            ["version", "provider"],
          ),
        ],
      },
      input: { version: 0, provider: model.provider, key: "example-only-key" },
      output: object({
        ids: {
          type: "array",
          items: {
            ...text,
            pattern: "^" + modelNamePattern + "$",
            maxLength: 100,
          },
          uniqueItems: true,
          maxItems: 1000,
        },
        truncated: {
          ...flag,
          description: "列表超过条数或翻页限制，可能还有其他模型。",
        },
      }),
      example: { ids: [model.name], truncated: false },
      errors: {
        ...modelErrors,
        429: "每个 API 进程每分钟最多检索 12 次。",
        502: "服务商拒绝读取或目录格式无效。",
        504: "查询模型列表超时。",
      },
    }),
  },
  "/api/operations/ai/model": {
    get: admin({
      id: "getAiModel",
      summary: "查看模型接入状态和可选服务商",
      description:
        "先读取 source 和 version，再根据 providers 选择服务商及模型 ID。服务端控制请求地址。所有模型配置响应均不包含 API Key。",
      output: ref("AiModelSettings"),
      example: modelSettings,
    }),
    put: admin({
      id: "saveAiModel",
      summary: "测试连接并保存模型和 API Key",
      description:
        "请在主站「AI 运营中心」操作，禁止将真实 API Key 填入调试台。选择 providers 中的服务商，提交模型 ID 和本人新的六位动态码。首次或更换服务商时密钥必填。测试会向服务商发送请求，可能产生费用。测试成功后才替换配置，不会自动签发采编授权。",
      body: object(
        {
          ...modelChange,
          provider: {
            ...text,
            enum: modelSettings.providers.map(({ id }) => id),
            description: "从 providers 中选择的 id。",
          },
          name: {
            ...text,
            maxLength: 100,
            pattern: "^" + modelNamePattern + "$",
            description:
              "服务商支持的模型 ID。OpenCode Go 可填 kimi-k3，服务端会移除 opencode-go/ 前缀。请勿在此填写密钥。",
          },
          key: modelKey,
        },
        ["version", "code", "provider", "name"],
      ),
      input: { version: 0, ...model, key: "example-only-key", code: "012345" },
      output: ref("AiModelSettings"),
      example: { ...modelSettings, source: "saved", version: 1, ...model },
      errors: {
        ...modelErrors,
        429: "每个 API 进程每分钟最多测试 5 次，动态码验证另有限制。",
        502: "模型鉴权失败或返回无效结果，未保存配置。",
        504: "测试连接超时，未保存配置。",
      },
    }),
    delete: admin({
      id: "disconnectAiModel",
      summary: "断开后台已保存的模型连接",
      description:
        "在主站「AI 运营中心」提交最新配置版本和本人新的六位动态码。该操作不会撤销供应商侧的 API Key。",
      body: object(modelChange),
      input: { version: 1, code: "654321" },
      output: ref("AiModelSettings"),
      example: { ...modelSettings, version: 2 },
      errors: modelErrors,
    }),
  },
  "/api/operations/ai/tools": {
    get: admin({
      id: "getAiTools",
      summary: "查看联网检索和生图配置",
      description:
        "返回独立配置版本、搜索与生图密钥是否已保存、生图模型和当日用量。演示身份只返回未配置状态。响应不含密钥。",
      output: ref("AiToolSettings"),
      example: tools,
    }),
    put: admin({
      id: "saveAiTools",
      summary: "保存搜索、生图密钥和每日生图限额",
      description:
        "在主站「AI 运营中心」提交最新工具配置版本和管理员本人新的六位动态码。searchKey 使用 Tavily 密钥。imageProvider 为 seedream 时使用方舟 Agent Plan 专属 imageKey，为 openai 时使用 OpenAI 密钥。提交 Seedream 密钥须同时指定服务商，切换时须提交新密钥。旧客户端首次提交密钥且省略服务商时按 OpenAI 处理。密钥省略保留，传 null 移除。保存不发起生图。请勿在调试台输入真实密钥。",
      body: object(
        {
          version: count,
          code: modelChange.code,
          searchKey: toolKey,
          imageProvider,
          imageKey: toolKey,
          imageLimit,
        },
        ["version", "code", "imageLimit"],
      ),
      input: {
        version: 0,
        code: "012345",
        searchKey: "example-only-search",
        imageLimit: 0,
      },
      output: ref("AiToolSettings"),
      example: { ...tools, version: 1, search: true },
      errors: {
        403: modelErrors[403],
        409: "工具配置版本冲突，请先读取最新配置。",
        429: modelErrors[429],
      },
    }),
  },
  "/api/operations/ai/grant": {
    post: admin({
      id: "grantAiWriter",
      summary: "签发或续期内置采编身份",
      description:
        "使用管理员本人的新动态码。内置身份只可建稿、改稿和送审，无外部令牌。续期前须等上一次授权到期或撤销，冻结时须先解冻。",
      body: object({ days, dailyLimit, code }, ["days", "code"]),
      input: { days: 7, dailyLimit: 3, code: "012345" },
      output: ref("AiOverview"),
      example: overview,
      errors: { 409: "身份仍有效或已冻结。" },
    }),
  },
  "/api/operations/ai/skills": {
    get: admin({
      id: "listAiSkills",
      summary: "查看运营技能和版本记录",
      description:
        "按创建顺序倒序列出各版本，markdown 可以原样导出为 SKILL.md。",
      output: object({
        items: { type: "array", items: ref("AiSkill"), maxItems: 256 },
      }),
      example: { items: [skill] },
    }),
    post: admin({
      id: "saveAiSkill",
      summary: "保存新的技能版本",
      description:
        "首次导入时 baseVersion 填 0，修改时填写同名技能最新版本号。保存不会改变当前启用版本。",
      body: object({ markdown, baseVersion: count }),
      input: { markdown: skill.markdown, baseVersion: 0 },
      status: 201,
      output: ref("AiSkill"),
      example: skill,
      errors: { 409: "编辑基准已变化或技能库容量已满。" },
    }),
    patch: admin({
      id: "activateAiSkill",
      summary: "切换或停用技能版本",
      description:
        "currentVersion 为当前启用版本，没有时填 0。启用旧版即可回退。停用时 version 需与当前版本一致。变更只影响后续任务。",
      body: object({ name, version, active: flag, currentVersion: count }),
      input: { name: skill.name, version: 1, active: true, currentVersion: 0 },
      output: ref("AiSkill"),
      example: { ...skill, active: true },
      errors: { 404: "未找到指定技能版本。", 409: "当前启用版本已变化。" },
    }),
  },
  "/api/operations/ai/jobs": {
    get: admin({
      id: "listAiJobs",
      summary: "查看运营岗位和各自当日用量",
      description:
        "岗位共用当前模型，权限、技能、计划和用量按岗位设置。未启用的岗位也会返回。",
      output: object({
        items: { type: "array", maxItems: 64, items: ref("AiJob") },
      }),
      example: { items: [{ ...job, press: illustratedPress }] },
    }),
    post: admin({
      ...saveJob,
      id: "createAiJob",
      summary: "创建运营岗位",
      description:
        "最多 64 个岗位。技能填至多三个已启用的名称。立即启用须提交管理员本人的新动态码。也可先设 enabled 为 false 暂存，不传 code。仅前线可传 press 开启联网成稿。所有岗位均不能直接发布。",
      body: jobInput(),
      input: { ...jobConfig, code: "012345" },
      status: 201,
      example: job,
    }),
  },
  "/api/operations/ai/jobs/{id}": {
    put: admin({
      ...saveJob,
      id: "updateAiJob",
      summary: "修改岗位配置或重新启用",
      description:
        "提交最新版本和完整配置。可修改 area，保留岗位 ID、历史稿件及各批次的原栏目。前线岗位省略 press 保留原配置，传 null 切回普通选题。切至其他栏目时请省略 press 或传 null，两者均清除原联网配置。保存后为启用状态时须传管理员本人新的动态码。暂停时不传 code。",
      params: jobParams,
      body: jobInput({ version }),
      input: {
        ...jobConfig,
        dailyLimit: 5,
        version: job.version,
        code: "654321",
      },
      example: { ...job, dailyLimit: 5, version: 2 },
      errors: { ...jobMissing, ...saveJob.errors },
    }),
    patch: admin({
      id: "pauseAiJob",
      summary: "暂停一个岗位",
      description:
        "提交最新版本和 enabled=false 即可暂停，无需动态码。保留已有记录，不影响其他岗位和共用模型。",
      params: jobParams,
      body: object({ version, enabled: { const: false } }),
      input: { version: job.version, enabled: false },
      output: ref("AiJob"),
      example: { ...job, enabled: false, version: 2 },
      errors: { ...jobMissing, 409: "请读取最新岗位版本。" },
    }),
  },
  "/api/operations/ai/jobs/{id}/runs": {
    get: admin({
      id: "listAiJobRuns",
      summary: "查看指定岗位最近 20 次运行",
      description:
        "按时间倒序。trigger 区分手动和每日计划，skills 记录本次使用的技能版本。因错过执行时间等原因未调用模型时，model 为 null。前线运行记录可含关联的采编稿件 drafts 或转存提示 draftMessage。",
      params: jobParams,
      output: object({
        items: { type: "array", maxItems: 20, items: ref("AiJobRun") },
      }),
      example: { items: [jobRun] },
      errors: jobMissing,
    }),
    post: admin({
      id: "runAiJob",
      summary: "按最新岗位配置手动运行一次",
      description:
        "提交岗位版本、任务 UUID 和补充要求。没有补充要求时 prompt 传空字符串。重试沿用原任务编号和参数。普通选题最多保存 5 篇，前线在采编授权和额度允许时自动转为采编草稿，其余保存为岗位文字稿。联网成稿需预先授权采编、配置工具并预留额度，首次返回 running。按任务编号在 GET 运行列表中追踪结果。",
      params: jobParams,
      body: jobRunInput({
        requestId: uuid,
        version,
        prompt: {
          ...text,
          maxLength: 2000,
          description: "本次运行的通用要求。没有要求时传空字符串。",
        },
        articlePrompts: {
          type: "array",
          minItems: 1,
          maxItems: articleCount.maximum,
          items: { ...text, maxLength: 2000 },
          description:
            "仅联网成稿可用。按篇序填写要求，数组长度须等于本次 press.count，未指定篇数时按岗位设置。留空的篇目仅使用通用要求，全空等同省略。不修改岗位或定时任务。",
          examples: [["重点介绍本地部署步骤。", ""]],
        },
        press: {
          ...object(
            { query, count: articleCount, length, images, imageCount, art },
            [],
          ),
          minProperties: 1,
          description:
            "仅已配置联网成稿的岗位可用。至少填写一项，省略的项沿用岗位设置。art 整体替换，传 {} 恢复默认画风并清空提示词。仅本次手动运行生效，按合并后的篇数和配图设置预检额度，不修改岗位或定时任务。",
          examples: [{ count: 2, length: "brief", images: "none" }],
        },
      }),
      input: jobTask,
      output: ref("AiJobRun"),
      example: jobRun,
      errors: {
        ...jobMissing,
        403: "请核对操作人和岗位授权人是否仍为管理员。",
        409: "核对岗位状态、冻结状态、版本、技能、当前任务和请求编号。",
        429: "岗位、全站模型、采编或生图额度不足。",
        502: "模型未返回有效结果。",
        503: "服务端尚未配置模型。",
        504: "模型请求超时。",
      },
    }),
  },
  "/api/operations/ai/jobs/{id}/drafts": {
    get: admin({
      id: "listAiJobDrafts",
      summary: "按岗位分页查看稿件预览",
      description:
        "默认查看本岗位历次运行的稿件，最近运行在前，同次运行按原序排列。传 trash=1 单独查询回收站，最近移入的排在前面。total 是当前筛选后的总数。private 直接返回文字稿全文，未移入回收站的采编稿件按 id 另查详情。省略空筛选，其他岗位的运行 ID 返回空列表。",
      params: [
        ...jobParams,
        param(
          "query",
          "limit",
          { ...version, maximum: 100, default: 20 },
          "每页条数。",
        ),
        param("query", "offset", { ...count, default: 0 }, "跳过的条数。"),
        param("query", "q", { ...text, maxLength: 80 }, "按标题关键词搜索。"),
        param(
          "query",
          "status",
          { ...text, enum: ["private", ...story.status.enum] },
          "按文字稿或采编状态筛选。",
        ),
        param("query", "runId", uuid, "只看本次运行的稿件。"),
        param(
          "query",
          "trash",
          { ...text, const: "1" },
          "传 1 只看回收站，条目包含 trashedAt。查看在用稿件时省略。",
        ),
      ],
      output: object({
        items: { type: "array", maxItems: 100, items: ref("AiJobDraft") },
        total: count,
      }),
      example: { items: [privateDraft], total: 1 },
      errors: { 400: "请核对分页和筛选参数。", ...jobMissing },
    }),
  },
  "/api/operations/ai/jobs/{id}/runs/{runId}/drafts/{position}": {
    put: admin({
      id: "editAiJobDraft",
      summary: "单独修改岗位文字稿",
      description:
        "从岗位稿件列表取 runId、position 和文字稿版本，提交完整纯文字内容。标题限单行，文字稿不可插图。无需采编授权。只更新这一篇，返回最新版本。已转为采编稿件后请按稿件 ID 编辑。",
      params: jobDraftParams,
      body: object(jobCopy),
      input: jobRevision,
      output: ref("AiPrivateDraft"),
      example: {
        ...privateDraft,
        ...jobRevision,
        version: 2,
      },
      errors: {
        404: "未找到该岗位或该岗位下的稿件。",
        409: "文字稿版本过期、已移入回收站或已转为采编稿件，请重新读取岗位稿件列表。",
      },
    }),
    patch: admin({
      id: "changeAiJobDraft",
      summary: "将岗位稿件移入回收站、还原或彻底删除",
      description:
        "从岗位稿件列表读取 runId、原始 position、稿件 id 和最新 version。文字稿无需采编授权。采编稿件需要有效授权，仅限没有公开版本的草稿和退回稿。trash 移入回收站，restore 还原，purge 彻底删除且不可恢复。后两项只能在回收站操作，需先用 trash=1 读取最新版本。保留原始运行报告与操作日志。",
      params: jobDraftParams,
      body: object({
        action: { ...text, enum: ["trash", "restore", "purge"] },
        version,
        id: {
          ...nullable,
          format: "uuid",
          description: "采编稿件填写稿件 UUID，文字稿必须显式传 null。",
        },
      }),
      input: { action: "trash", version: 1, id: null },
      output: object({ ok: { const: true } }),
      example: { ok: true },
      errors: {
        404: "未找到该岗位或本岗位可见的稿件。",
        409: "请核对稿件 ID、版本、状态和回收站位置。",
      },
    }),
  },
  "/api/operations/ai/jobs/{id}/runs/{runId}/drafts": {
    post: admin({
      id: "saveAiJobDrafts",
      summary: "将前线选题结果转存为草稿",
      description:
        "需要有效的内置采编授权，当前岗位和目标批次的 area 均须为 news。提交空对象，将该次运行中仍在使用的文字稿按最新内容转为采编草稿，最多 5 篇。跳过已移入回收站或彻底删除的稿件，保留原始序号。不会再次调用模型或覆盖已转存稿件。",
      params: jobRunParams,
      body: object({}),
      input: {},
      output: ref("AiJobRun"),
      example: jobRun,
      errors: {
        404: "未找到该岗位或运行记录。",
        409: "确认运行成功、岗位当前和运行时均属于前线且内置采编已授权。",
        429: "内置采编写入过于频繁，请稍后重试。每批最多 5 篇，可连续转存多批。",
      },
    }),
  },
  "/api/operations/ai/articles": {
    get: admin({
      id: "listAiArticles",
      summary: "查看内置采编稿件和近期前线标题",
      description:
        "items 仅含本身份稿件。recent 提供近期公开前线标题，用于选题查重。",
      output: object({
        items: { type: "array", items: ref("AiArticleSummary"), maxItems: 100 },
        recent: { type: "array", items: text, maxItems: 10 },
      }),
      example: { items: [draft], recent: ["端侧模型开源进展"] },
      errors: { 409: inactive },
    }),
  },
  "/api/operations/ai/articles/{id}": {
    get: admin({
      id: "getAiArticle",
      summary: "读取内置采编稿件",
      description:
        "改稿或送审前核对本身份的稿件内容、来源和最新版本。联网稿件还可查看只读 report，供人工核实事实和配图授权。",
      params: articleParams,
      output: ref("AiArticle"),
      example: article,
      errors: { 404: missing, 409: inactive },
    }),
    put: admin({
      id: "editAiArticle",
      summary: "保存人工编辑后的前线草稿",
      description:
        "在草稿或退回稿上提交完整内容、最新版本和新的请求 UUID，重试沿用原请求。封面可为 null，插图须使用该身份上传的站内路径。暂存时可传空来源列表。保存不调用模型、不送审。",
      params: articleParams,
      body: ref("AiDraftUpdate"),
      input: revision,
      output: ref("AiArticle"),
      example: { ...article, version: 2, body: revision.body },
      errors: {
        404: missing,
        409: "请核对授权、稿件状态、版本和请求编号。",
        429: "每个写稿身份每小时最多修订 30 次，包含模型修订。",
      },
    }),
  },
  "/api/operations/ai/articles/{id}/images": {
    post: admin({
      id: "uploadAiImage",
      summary: "为内置采编稿件上传配图",
      description:
        "向可编辑稿件上传 JPEG、PNG、WebP 或 GIF 原始图片字节，最多 8 MiB。上传后通过返回的 url 预览，须携带管理员会话。将 url 写入封面或正文并保存草稿。",
      params: [param("path", "id", uuid, "内置采编稿件 ID。", true, draft.id)],
      requestBody: upload.requestBody,
      status: 201,
      output: ref("UploadedImage"),
      example: upload.responses[201].content["application/json"].example,
      errors: {
        404: missing,
        409: "请核对内置采编授权和稿件状态。",
        415: "请发送支持的图片格式。",
        429: "同一采编身份每小时最多上传 20 张，24 小时合计最多 64 MiB。",
      },
    }),
  },
  "/api/operations/ai/runs": {
    post: admin({
      id: "runAiTask",
      summary: "咨询、建稿、改稿或提交人工审核",
      description:
        "为每项任务生成一个 requestId，重试时沿用原值和参数。咨询、建稿、改稿需提供材料，可选至多三个已启用的技能，按启动时版本执行。建稿和改稿还需提供人工指定的 HTTPS 来源，模型不自动访问链接，请在 prompt 中附上材料。改稿和送审必须传 articleId 和 version。先在草稿保存至少一个 HTTPS 来源再送审。送审不调用模型，也不会直接发布。",
      body: ref("AiTask"),
      input: task,
      output: ref("AiRun"),
      example: run,
      errors: {
        404: missing,
        409: "核对授权、技能、版本、当前任务和请求编号。",
        429: "模型调用、采编操作或送审达到限额。",
        502: "模型未返回有效结果。",
        503: "服务端尚未配置模型。",
        504: "模型请求超时。",
      },
    }),
  },
};
