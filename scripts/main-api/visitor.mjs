import { op, param, ref } from "./helpers.mjs";

const string = { type: "string" };
const array = (items) => ({ type: "array", items });
const object = (properties, optional = []) => ({
  type: "object",
  properties,
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
});
const choices = (...values) => ({ type: "string", enum: values });
const tier = choices("FAST", "SMART", "CODE", "VISION");
const archetype = choices("thinker", "creator", "organizer");
const productId = { ...string, description: "取自目录 gear[].id。" };
const quantity = { type: "integer", minimum: 1, maximum: 99 };
const catalogKinds = {
  news: ref("CatalogNews"),
  courses: ref("CatalogCourse"),
  gear: ref("CatalogGear"),
  tiers: ref("CatalogTier"),
};
const state = {
  revision: {
    type: "integer",
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
    description: "初始为 0。每次成功保存后加 1。",
  },
  assessment: object({
    answers: {
      type: "object",
      additionalProperties: string,
      description:
        "旧版题目 ID 到该题选项 ID 的映射，取自 /api/content/catalog 的 assessment.questions。",
    },
    step: {
      type: "integer",
      minimum: 0,
      description: "从 0 开始，须小于当前题数。",
    },
    completed: {
      type: "boolean",
      description: "仅在所有题均已作答时可设为 true。",
    },
  }),
  learning: {
    type: "object",
    maxProperties: 100,
    additionalProperties: choices("selected", "learning", "completed"),
    description: "课程 ID 到学习状态的映射，课程必须存在。",
  },
  bag: {
    ...array(object({ productId, quantity })),
    maxItems: 50,
    description: "装备 ID 不得重复，清空请传空数组。",
  },
};

const contact = {
  email: {
    type: "string",
    maxLength: 254,
    pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$",
    description: "联系邮箱，保存时转换为小写。",
  },
  name: {
    type: "string",
    maxLength: 100,
    description:
      "工作台或团队名称。必传，可为空字符串，服务端去除首尾空白后检查长度。",
  },
};
const apply = {
  ...contact,
  idempotencyKey: {
    type: "string",
    pattern: "^[a-f0-9-]{36}$",
    description:
      "建议使用小写随机 UUID。每次新申请使用新键，网络重试沿用原键。",
  },
  consent: {
    type: "boolean",
    const: true,
    description: "已确认申请记录说明。",
  },
};
const compute = {
  tier: { ...tier, description: "当前目录 tiers[].code。" },
  scenario: choices("个人实践", "高校实验班", "Agent 自动化"),
};
const requestId = { type: "string", format: "uuid" };
const record = (kind, details) =>
  object({
    id: requestId,
    kind: { type: "string", const: kind },
    status: { type: "string", const: "pending" },
    createdAt: { type: "string", format: "date-time" },
    details: object({ ...contact, ...details }),
  });

export const schemas = {
  CatalogNews: object({
    id: string,
    category: choices("模型与算力", "Agent 生态", "极客硬件", "AI 教育"),
    date: { type: "string", format: "date" },
    readTime: string,
    title: string,
    dek: { ...string, description: "导语。" },
    geoQuote: { ...string, description: "可引用的核心观点。" },
    author: string,
    paragraphs: array(string),
    takeaways: array(string),
  }),
  CatalogCourse: object({
    id: string,
    index: string,
    title: string,
    track: choices("素养基础", "高校实验室", "Agent 实战", "创造力工坊"),
    audience: string,
    duration: string,
    capabilityTier: tier,
    tokenQuotaHint: string,
    summary: string,
    objectives: array(string),
    syllabus: array(object({ step: string, topic: string, lab: string })),
  }),
  CatalogGear: object(
    {
      id: string,
      name: string,
      subtitle: string,
      category: string,
      sample: { type: "boolean" },
      featured: { type: "boolean" },
      tierTag: string,
      price: { type: "number", description: "展示参考单价，单位为元。" },
      image: string,
      computeSynergy: string,
      specs: array(object({ label: string, value: string })),
      description: string,
      whyCurated: string,
    },
    ["sample", "featured"],
  ),
  CatalogTier: object({
    code: tier,
    title: string,
    subtitle: string,
    models: string,
    contextWindow: string,
    latency: string,
    pricePerMillion: { ...string, description: "展示文案，含单位。" },
    bestFor: string,
  }),
  CatalogRecommendation: object({
    archetype,
    headline: string,
    badgeText: string,
    summary: string,
    strengths: array(string),
    nextStep: string,
    recommendedCourseIds: array(string),
    recommendedCompute: tier,
  }),
  Catalog: object({
    news: array(catalogKinds.news),
    courses: array(catalogKinds.courses),
    gear: array(catalogKinds.gear),
    tiers: array(catalogKinds.tiers),
    assessment: object({
      questions: array(
        object({
          id: string,
          index: string,
          scenario: string,
          question: string,
          options: array(
            object({ id: string, label: string, hint: string, archetype }),
          ),
        }),
      ),
      recommendations: object({
        thinker: ref("CatalogRecommendation"),
        creator: ref("CatalogRecommendation"),
        organizer: ref("CatalogRecommendation"),
      }),
    }),
  }),
  VisitorStateInput: object(state),
  VisitorState: object({
    ...state,
    recommendation: {
      description: "未完成时为 null，完成后由服务端根据旧版答案计算。",
      anyOf: [ref("CatalogRecommendation"), { type: "null" }],
    },
  }),
  ComputeRequestInput: object({ ...apply, ...compute }),
  InquiryRequestInput: object(apply),
  ComputeRequestRecord: record("compute", compute),
  InquiryRequestRecord: record("inquiry", {
    items: {
      ...array(
        object({
          productId,
          name: string,
          quantity,
          unitPrice: {
            type: "number",
            description: "提交时的参考单价，单位为元。",
          },
        }),
      ),
      minItems: 1,
      maxItems: 50,
    },
    total: {
      type: "number",
      description: "单价按分取整后乘数量并汇总，结果以元表示。",
    },
    priceNotice: { type: "string", const: "展示参考价格，非订单或付款凭证" },
  }),
  VisitorRequest: {
    oneOf: [ref("ComputeRequestRecord"), ref("InquiryRequestRecord")],
  },
};

// Use IDs present in a fresh local catalog so that the state and inquiry
// examples work in sequence with the same visitor cookie.
const recommendation = (archetype, headline) => ({
  archetype,
  headline,
  badgeText: headline,
  summary: "适合从一个小项目开始练习。",
  strengths: ["拆解问题"],
  nextStep: "选择一节入门课。",
  recommendedCourseIds: ["course-ai-literacy-101"],
  recommendedCompute: "FAST",
});
const gear = {
  id: "gear-petti",
  name: "Petti 桌面 AI 伴侣",
  subtitle: "桌面提醒终端",
  category: "电子潮玩",
  tierTag: "严选首发",
  price: 499,
  image: "/assets/products/gear_petti_desk_companion_1794928344002.jpg",
  computeSynergy: "支持 FAST",
  specs: [{ label: "显示模组", value: "OLED" }],
  description: "显示桌面提醒。",
  whyCurated: "适合桌面场景。",
};
const catalog = {
  news: [
    {
      id: "news-agent-native-infra",
      category: "Agent 生态",
      date: "2026-11-16",
      readTime: "4 min read",
      title: "如何为助手分配权限",
      dek: "从一个只读任务开始。",
      geoQuote: "每个助手都有独立的凭证。",
      author: "示例编辑",
      paragraphs: ["先设置权限，再验证操作范围。"],
      takeaways: ["按需授权"],
    },
  ],
  courses: [
    {
      id: "course-ai-literacy-101",
      index: "01",
      title: "AI 素养入门",
      track: "素养基础",
      audience: "入门学习者",
      duration: "1 学时",
      capabilityTier: "FAST",
      tokenQuotaHint: "演示配额",
      summary: "练习向助手描述需求。",
      objectives: ["编写清晰的任务说明"],
      syllabus: [{ step: "1", topic: "问题拆解", lab: "比较两种提示词" }],
    },
  ],
  gear: [gear],
  tiers: [
    {
      code: "FAST",
      title: "极速轻任务档位",
      subtitle: "低延迟",
      models: "示例模型",
      contextWindow: "128K",
      latency: "0.35s 首字",
      pricePerMillion: "¥1.2 / 1M",
      bestFor: "课堂练习",
    },
  ],
  assessment: {
    questions: [
      {
        id: "q1",
        index: "01",
        scenario: "收到新任务",
        question: "你会先做什么？",
        options: [
          {
            id: "q1-a",
            label: "分析需求",
            hint: "先拆解问题",
            archetype: "thinker",
          },
        ],
      },
    ],
    recommendations: {
      thinker: recommendation("thinker", "思考者"),
      creator: recommendation("creator", "创造者"),
      organizer: recommendation("organizer", "组织者"),
    },
  },
};
const initialState = {
  revision: 0,
  assessment: { answers: {}, step: 0, completed: false },
  learning: {},
  bag: [],
  recommendation: null,
};
const stateInput = {
  revision: 0,
  assessment: initialState.assessment,
  learning: { "course-ai-literacy-101": "selected" },
  bag: [{ productId: gear.id, quantity: 2 }],
};
const exampleContact = { email: "demo@example.test", name: "示例工作台" };
const computeFields = { tier: "FAST", scenario: "个人实践" };
const computeRecord = {
  id: "4a80fc2b-0f86-4fa1-8d91-ef1c365330f0",
  kind: "compute",
  status: "pending",
  createdAt: "2026-12-01T10:00:00.000Z",
  details: { ...exampleContact, ...computeFields },
};
const inquiryRecord = {
  id: "b82abda1-af70-4c1a-b3c0-0ad0dc3c30c9",
  kind: "inquiry",
  status: "pending",
  createdAt: "2026-12-01T11:00:00.000Z",
  details: {
    ...exampleContact,
    items: [
      {
        productId: gear.id,
        name: gear.name,
        quantity: 2,
        unitPrice: gear.price,
      },
    ],
    total: gear.price * 2,
    priceNotice: "展示参考价格，非订单或付款凭证",
  },
};

const kind = param(
  "path",
  "kind",
  choices(...Object.keys(catalogKinds)),
  "目录分类。",
  true,
  "gear",
);
const visitorTag = "访客与申请";
function applyOperation({
  id,
  summary,
  description,
  schema,
  input,
  example,
  invalid,
}) {
  const output = ref(schema + "Record");
  return op({
    id,
    tag: visitorTag,
    summary,
    description:
      description +
      " 两类申请共用当前访客的幂等键。新建返回 201，原键提交相同内容返回 200。请保留访客 Cookie 再重试。",
    auth: "visitor",
    write: true,
    body: ref(schema + "Input"),
    input: { ...exampleContact, consent: true, ...input },
    output,
    example,
    status: 201,
    responses: {
      200: {
        description: "重复提交，返回原申请。",
        content: { "application/json": { schema: output, example } },
      },
    },
    errors: {
      400: "提交标识、邮箱、名称或同意声明无效，" + invalid,
      409: "该访客已用相同幂等键提交其他内容或其他类型的申请。",
      429: "每名访客一小时内最多新建 10 条申请，或触发全站 IP 限流。",
    },
  });
}

export const paths = {
  "/api/content/catalog": {
    get: op({
      id: "getCatalog",
      tag: "内容目录",
      summary: "获取主站启动目录",
      description:
        "公开返回四类目录与旧版测评题目和推荐。前线和基地投稿见 /api/articles，五维测评见 /api/ability。",
      output: ref("Catalog"),
      example: catalog,
    }),
  },
  "/api/content/{kind}": {
    get: op({
      id: "listCatalogItems",
      tag: "内容目录",
      summary: "按分类列出目录条目",
      description:
        "公开返回指定分类的数组，按目录位置和 ID 升序排列，无分页。无条目时返回空数组。",
      params: [kind],
      output: { anyOf: Object.values(catalogKinds).map(array) },
      example: [gear],
      errors: { 404: "未知的目录分类。" },
    }),
  },
  "/api/content/{kind}/{id}": {
    get: op({
      id: "getCatalogItem",
      tag: "内容目录",
      summary: "读取目录条目",
      description: "按公开目录中的分类和标识读取单条完整记录。",
      params: [
        kind,
        param(
          "path",
          "id",
          string,
          "算力档位使用 code，其他分类使用 id。",
          true,
          gear.id,
        ),
      ],
      output: { oneOf: Object.values(catalogKinds) },
      example: gear,
      errors: { 404: "分类或条目不存在。" },
    }),
  },
  "/api/me/state": {
    get: op({
      id: "getVisitorState",
      tag: visitorTag,
      summary: "读取当前访客状态",
      description:
        "首次访问返回空状态。旧版测评、学习记录和清单跟随访客 Cookie，主站切换账号仍可见。",
      auth: "visitor",
      output: ref("VisitorState"),
      example: initialState,
    }),
    put: op({
      id: "replaceVisitorState",
      tag: visitorTag,
      summary: "整体保存访客状态",
      description:
        "先读取状态，保留最新 revision 并提交全部三个业务字段。服务端忽略输入的 recommendation，按旧版测评结果重新计算。示例适用于初始状态。",
      auth: "visitor",
      write: true,
      body: ref("VisitorStateInput"),
      input: stateInput,
      output: ref("VisitorState"),
      example: { ...stateInput, revision: 1, recommendation: null },
      errors: {
        400: "检查版本号、旧版答案、测评进度、课程和装备 ID、数量及重复项。",
        409: "状态已被更新，请重新读取、合并变动后再保存。",
      },
    }),
  },
  "/api/requests": {
    get: op({
      id: "listVisitorRequests",
      tag: visitorTag,
      summary: "列出当前访客的申请",
      description:
        "按创建时间倒序返回最近 100 条申请，包含联系邮箱。退出或切换主站账号不清除访客 Cookie。",
      auth: "visitor",
      output: { ...array(ref("VisitorRequest")), maxItems: 100 },
      example: [inquiryRecord, computeRecord],
    }),
  },
  "/api/requests/{id}": {
    get: op({
      id: "getVisitorRequest",
      tag: visitorTag,
      summary: "查看本浏览器的申请详情",
      description:
        "使用创建申请时的访客 Cookie，提供申请编号。仅知道编号无法读取其他访客的记录。",
      auth: "visitor",
      params: [
        param(
          "path",
          "id",
          requestId,
          "提交后返回的申请编号。",
          true,
          inquiryRecord.id,
        ),
      ],
      output: ref("VisitorRequest"),
      example: inquiryRecord,
      errors: { 404: "记录不存在或不属于当前访客。" },
    }),
  },
  "/api/requests/compute": {
    post: applyOperation({
      id: "createComputeRequest",
      summary: "登记算力使用意向",
      description:
        "档位取自当前目录。只创建待处理记录，不开通算力、发放密钥或扣费。",
      schema: "ComputeRequest",
      input: {
        idempotencyKey: "c79c07bb-2ab7-48a1-81bc-49c4888e8b3c",
        ...computeFields,
      },
      example: computeRecord,
      invalid: "或所选档位、场景无效。",
    }),
  },
  "/api/requests/inquiry": {
    post: applyOperation({
      id: "createInquiryRequest",
      summary: "按已保存清单提交装备咨询",
      description:
        "先用 PUT /api/me/state 保存非空清单。服务端读取清单与目录单价，忽略客户端价格，提交后保留清单，不生成订单。幂等比较不含清单内容，修改清单后再次咨询须更换键。",
      schema: "InquiryRequest",
      input: { idempotencyKey: "ff6b0555-a138-4a93-9846-9a94062ddf30" },
      example: inquiryRecord,
      invalid: "或清单为空、装备已不可用。",
    }),
  },
};
