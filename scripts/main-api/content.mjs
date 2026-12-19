import { categories } from "@aidapass/shared/sections";
import { imageNamePattern } from "@aidapass/shared/articleImages";
import { op, param, ref } from "./helpers.mjs";

const text = { type: "string" };
const nullableText = { type: ["string", "null"] };
const bool = { type: "boolean" };
const time = { type: "string", format: "date-time" };
const section = {
  type: "string",
  enum: Object.keys(categories),
  description: "news 为前线，literacy 为基地。",
};
const version = {
  type: "integer",
  minimum: 1,
  description: "使用管理或审核详情中的当前版本。修改、审核成功后版本加一。",
};
const visibility = {
  type: "string",
  enum: ["public", "private"],
  description:
    "默认申请公开。前线稿可能需要审核，实际发布结果以 state 为准。编辑时省略则沿用之前的可见范围。",
};
const commentsEnabled = {
  ...bool,
  description:
    "允许新增评论。投稿默认开启，编辑时省略则保持原设置。历史游客稿不开放评论。",
};
const states = ["published", "private", "draft"];
const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const images = Object.fromEntries(
  imageTypes.map((mime) => [
    mime,
    { schema: { type: "string", format: "binary" } },
  ]),
);

function record(properties, required = Object.keys(properties)) {
  return { type: "object", required, properties };
}
// A listing must never expose the body or private ownership fields.
function result(properties, required) {
  return { ...record(properties, required), additionalProperties: false };
}
const byline = {
  author: { ...text, description: "账号当前昵称或历史游客稿署名。" },
  profileId: {
    ...nullableText,
    description: "公开主页 ID。历史游客稿为 null。",
  },
  authorPlate: {
    ...nullableText,
    description: "作者公开的四字母铭牌，未设置或隐藏时为 null。",
  },
  authorColor: { ...nullableText, description: "作者公开头像的背景色。" },
  authorAvatarVersion: {
    ...nullableText,
    description: "公开头像版本，未上传时为 null。",
  },
  authorAvatar: { ...bool, description: "作者是否有公开头像。" },
};
const summary = {
  id: text,
  section,
  title: text,
  summary: text,
  tag: text,
  cover: nullableText,
  createdAt: time,
  updatedAt: time,
  commentsEnabled: bool,
  ...byline,
};
const managed = {
  ...summary,
  profileId: text,
  state: {
    type: "string",
    enum: [...states, "trashed", "pending", "rejected"],
    description: "依次为公开、私密、已撤回、回收站、待审、已退回。",
  },
  previousState: {
    ...nullableText,
    enum: [...states, null],
    description:
      "恢复时的目标状态。待审或退回稿移入回收站后记为 draft。恢复后清空。",
  },
  visibility,
  version,
};
function managedResult(properties) {
  const review = {
    reviewNote: {
      ...nullableText,
      maxLength: 500,
      description: "待审时为 null。退回时提供审核意见。",
    },
    hasPublishedVersion: {
      ...bool,
      description: "仅待审或退回时返回。true 表示旧版仍在公开展示。",
    },
  };
  return {
    ...result({ ...properties, ...review }, Object.keys(properties)),
    if: { properties: { state: { enum: ["pending", "rejected"] } } },
    then: {
      required: Object.keys(review),
      properties: { visibility: { const: "public" } },
      if: { properties: { state: { const: "pending" } } },
      then: { properties: { reviewNote: { type: "null" } } },
      else: { properties: { reviewNote: { type: "string", minLength: 1 } } },
    },
    else: {
      not: { anyOf: Object.keys(review).map((name) => ({ required: [name] })) },
    },
  };
}
const copy = {
  section,
  title: {
    ...text,
    minLength: 1,
    maxLength: 80,
    description: "去首尾空白后 1 至 80 字。",
  },
  tag: {
    ...text,
    enum: [...new Set(Object.values(categories).flat())],
    description: Object.entries(categories)
      .map(([name, tags]) => name + " 可选 " + tags.join("、") + "。")
      .join(" "),
  },
  body: {
    ...text,
    minLength: 1,
    description:
      "正文最多 12000 个非空白文字字符，JSON 编码后的正文字符串最多 120 KiB。允许纯图片。插图使用 `![说明](上传返回的 url)`。",
  },
  cover: {
    ...nullableText,
    maxLength: 200,
    description:
      "填自己的上传路径，或 /assets/products/、/assets/aistudio/ 下的 JPG、JPEG、PNG、WebP 路径。不得包含 ..。省略或 null 会清空封面。",
  },
  summary: {
    ...text,
    description: "取前 160 字。省略或空白时从正文提取，无法提取时使用标题。",
  },
  visibility,
  commentsEnabled,
  consent: { ...bool, const: true, description: "必须确认原创与发布说明。" },
};
const requiredCopy = ["section", "title", "tag", "body", "consent"];
// Keep valid section/tag pairs in sync with the editor.
const categoryRules = Object.entries(categories).map(([name, tags]) => ({
  if: { properties: { section: { const: name } } },
  then: { properties: { tag: { enum: tags } } },
}));
const ok = result({ ok: { ...bool, const: true } });

export const schemas = {
  ArticleSummary: result(summary),
  Article: result({ ...summary, body: text }),
  ManagedSummary: managedResult(managed),
  ManagedDetail: managedResult({ ...managed, body: text }),
  PublicationInput: {
    ...record(
      {
        idempotencyKey: {
          ...text,
          pattern: "^[a-f0-9-]{36}$",
          description: "每篇新投稿生成独立的小写 UUID。原请求重试时复用。",
        },
        ...copy,
      },
      ["idempotencyKey", ...requiredCopy],
    ),
    allOf: categoryRules,
  },
  ArticleChange: {
    oneOf: [
      {
        title: "修改内容和发布设置",
        ...record(
          {
            version,
            action: { ...text, const: "edit" },
            ...copy,
            publish: {
              ...bool,
              default: true,
              description:
                "仅已撤回稿可以传 false 继续保留草稿。其余情况按角色、栏目与可见范围发布或送审。",
            },
          },
          ["version", "action", ...requiredCopy],
        ),
        allOf: categoryRules,
      },
      {
        title: "调整评论开关",
        ...record({
          version,
          action: { ...text, const: "comments" },
          commentsEnabled,
        }),
      },
      {
        title: "变更稿件状态",
        ...record({
          version,
          action: {
            ...text,
            enum: [
              "private",
              "public",
              "withdraw",
              "republish",
              "trash",
              "restore",
            ],
            description:
              "依次为转私密、转公开、撤回、重新发布、移至回收站、恢复。",
          },
        }),
      },
    ],
  },
  ArticleComment: result({
    id: text,
    body: text,
    createdAt: time,
    ...byline,
    profileId: text,
  }),
  CommentPage: result({
    enabled: { ...bool, description: "作者是否接受新评论。" },
    total: { type: "integer", minimum: 0 },
    items: { type: "array", maxItems: 20, items: ref("ArticleComment") },
    next: {
      ...nullableText,
      description: "下一页 before 使用的评论 ID，末页为 null。",
    },
  }),
  FeedPage: result(
    {
      items: { type: "array", maxItems: 60, items: ref("ArticleSummary") },
      tags: {
        type: "array",
        items: text,
        description: "仅首页返回整个栏目当前可选的分类。",
      },
      hasSamples: {
        ...bool,
        description:
          "仅在第一页、管理员已允许展示且栏目有公开样稿时为 true，与 samples 参数无关。",
      },
      hot: {
        type: "array",
        maxItems: 6,
        items: result({
          id: text,
          title: text,
          comments: { type: "integer", minimum: 1 },
        }),
        description: "前线最近七天的评论热榜。仅统计有账号归属的公开非样稿。",
      },
      next: {
        ...nullableText,
        description: "下一页 before 使用的稿件 ID，末页为 null。",
      },
    },
    ["items", "next", "hasSamples"],
  ),
  UploadedImage: result({
    url: {
      ...text,
      pattern: "^/api/uploads/" + imageNamePattern.source.slice(1),
      description: "封面和插图直接引用该站内路径。",
    },
    mime: { ...text, enum: imageTypes },
    bytes: { type: "integer", minimum: 1, maximum: 8 * 1024 * 1024 },
  }),
};

const createdAt = "2026-12-01T09:00:00.000Z";
const published = {
  section: "news",
  title: "旧工具箱里的桌面主机",
  tag: "新鲜科技",
  summary: "一份小型主机改装记录。",
  cover: null,
};
const authorInfo = {
  profileId: "22000000-0000-4000-8000-000000000001",
  author: "林野",
  authorPlate: null,
  authorColor: "#1D4ED8",
  authorAvatar: false,
  authorAvatarVersion: null,
};
export const summaryExample = {
  id: "11000000-0000-4000-8000-000000000001",
  ...published,
  createdAt,
  updatedAt: createdAt,
  commentsEnabled: true,
  ...authorInfo,
};
export const managedSummaryExample = {
  ...summaryExample,
  state: "published",
  previousState: null,
  visibility: "public",
  version: 2,
};
const body = "## 改装记录\n\n先量工具箱的尺寸，再规划主机风道。";
export const articleExample = { ...summaryExample, body };
const managedExample = { ...managedSummaryExample, body };
export const pendingSummaryExample = {
  ...managedSummaryExample,
  version: 1,
  state: "pending",
  reviewNote: null,
  hasPublishedVersion: false,
};
export const pendingExample = { ...pendingSummaryExample, body };
const comment = {
  ...authorInfo,
  id: "33000000-0000-4000-8000-000000000001",
  body: "请问风扇的尺寸是多少？",
  createdAt: "2026-12-01T10:00:00.000Z",
};
const imageName = "0123456789abcdef0123456789abcdef.png";
const id = param(
  "path",
  "id",
  text,
  "稿件 ID，来自投稿、列表或个人主页。",
  true,
  articleExample.id,
);
const listSection = param(
  "query",
  "section",
  section,
  "选择内容栏目。",
  true,
  "news",
);
const articleTag = "稿件与评论";
const publication = ref("ManagedDetail");
const notManaged = "不属于当前账号、稿件已删除或不可管理。";
const notCommentable = "稿件不存在、未公开或未绑定账号。";

function readImage(head) {
  const headers = {
    "Cache-Control": { schema: { ...text, const: "private, no-store" } },
    "Content-Length": {
      schema: { type: "integer", minimum: 0 },
      description: "本次响应对应的图片字节数。",
    },
    "Accept-Ranges": { schema: { ...text, const: "bytes" } },
  };
  const payload = head ? {} : { content: images };
  return op({
    head,
    id: head ? "headUpload" : "getUpload",
    tag: "图片",
    auth: "optional",
    summary: head ? "检查图片权限和长度" : "读取投稿图片",
    description:
      "每次请求都核对可见性。公开版本引用的图片可匿名读取。待审稿的专属配图仅作者或授权审核者可读。运营下架后，原公开版的专属配图仅管理员可读。内置采编授权有效时，管理员可预览该身份的配图。其他非公开账号稿及新上传未使用的图片限作者读取。最后一处引用消失后旧链接失效。" +
      (head ? "成功与失败均无响应体。" : ""),
    params: [
      param(
        "path",
        "name",
        { ...text, pattern: imageNamePattern.source },
        "上传返回的 url 最后一段文件名。",
        true,
        imageName,
      ),
      param("header", "Range", text, "例如 bytes=0-4 可请求前五个字节。"),
      param(
        "header",
        "If-None-Match",
        text,
        "条件请求仍需通过访问检查。图片不返回 ETag。",
      ),
    ],
    responses: {
      200: { description: "完整图片。", headers, ...payload },
      206: {
        description: "指定范围的图片。",
        headers: {
          ...headers,
          "Content-Range": { schema: text, example: "bytes 0-4/70" },
        },
        ...payload,
      },
      304: { description: "条件请求命中，无响应体。" },
    },
    errors: {
      404: "文件不存在、无权读取或请求范围越界。",
    },
  });
}

export const paths = {
  "/api/articles": {
    get: op({
      id: "listArticles",
      tag: articleTag,
      summary: "列出最近公开稿件",
      description:
        "按发布时间及稿件 ID 倒序，最多 100 篇。仅在管理员开启排版样稿时包含公开样稿。省略栏目时合并前线和基地。需要分页、检索时使用 /api/feed。",
      params: [param("query", "section", section, "仅查看指定栏目。")],
      output: { type: "array", maxItems: 100, items: ref("ArticleSummary") },
      example: [summaryExample],
      errors: { 400: "栏目只能为 news 或 literacy。" },
    }),
    post: op({
      id: "publishArticle",
      tag: articleTag,
      summary: "投稿至前线或基地",
      auth: "member",
      write: true,
      description:
        "仅限人工账号登录投稿，按账号昵称署名。公开投稿时，基地直接发布，前线进入 pending 待审，管理员可在两栏直发。Agent 采编请使用独立授权的 /api/agents/v1 接口。仅自己可见的稿件不会公开。新建返回 201。网络中断后以原身份、原 idempotencyKey 及原内容重试，首次版本未变时返回 200。封面和正文插图会校验上传归属。每个访客每小时限发 5 篇。",
      body: ref("PublicationInput"),
      input: {
        idempotencyKey: "44000000-0000-4000-8000-000000000001",
        ...published,
        body,
        consent: true,
      },
      status: 201,
      output: publication,
      example: pendingExample,
      responses: {
        200: {
          description: "原稿未变，返回之前创建的稿件。",
          content: {
            "application/json": {
              schema: publication,
              example: pendingExample,
            },
          },
        },
      },
      errors: {
        400: "提交标识、内容、分类、图片归属或原创确认无效。",
        403: "当前身份无权向此栏目投稿。",
        409: "同键对应的账号、内容或版本已变化，或原稿已彻底删除。",
        429: "发稿次数或请求频率超限。",
      },
    }),
  },
  "/api/articles/{id}": {
    get: op({
      id: "getArticle",
      tag: articleTag,
      summary: "阅读公开稿件正文",
      description:
        "仅返回当前公开版本。改稿待审或退回时，原公开版本仍可阅读。没有公开版、带私密或隐藏标记的旧稿、管理员已关闭展示的排版样稿均返回 404。作者查看修订稿和非公开状态请使用稿件管理接口。",
      params: [id],
      output: ref("Article"),
      example: articleExample,
      errors: { 404: "稿件不存在或尚未公开。" },
    }),
  },
  "/api/profile/articles/{id}": {
    get: op({
      id: "getManagedArticle",
      tag: articleTag,
      summary: "读取本人稿件及版本",
      auth: "member",
      description:
        "仅限稿件所属账号。返回当前正文、管理状态及后续操作所需的 version。若有待审或退回的修订稿，此处展示修订稿。旧公开版本见公开详情。运营下架期间暂不可管理。",
      params: [id],
      output: ref("ManagedDetail"),
      example: managedExample,
      errors: { 404: notManaged },
    }),
    patch: op({
      id: "changeManagedArticle",
      tag: articleTag,
      summary: "修改本人稿件或变更状态",
      auth: "member",
      write: true,
      params: [id],
      description:
        "提交当前 version。edit 提交完整内容，跨栏时校验目标分类。仅已撤回稿可用 publish=false 继续保存草稿。private 与 public 切换可见性，comments 调整评论开关。trash 移入回收站，restore 恢复。\n\n前线公开稿的编辑、跨入、转公开、重发和恢复公开都需重新送审，管理员可直发。基地按目标栏目直接发布。待审或退回稿可用 edit 重提、转为私密或移到基地，也可 trash 或 withdraw。withdraw 同时撤下旧版并把最新版保留为草稿。republish 可重新发布撤回稿或重提退回稿。",
      body: ref("ArticleChange"),
      input: { version: 2, action: "private" },
      output: ref("ManagedDetail"),
      example: {
        ...managedExample,
        state: "private",
        visibility: "private",
        version: 3,
        updatedAt: "2026-12-02T09:00:00.000Z",
      },
      errors: {
        400: "操作、内容版本、稿件字段或附件归属无效。",
        403: "当前身份无权执行此投稿操作。",
        404: notManaged,
        409: "版本冲突或当前状态不允许此操作，请重新读取稿件。",
      },
    }),
    delete: op({
      id: "deleteManagedArticle",
      tag: articleTag,
      summary: "永久删除回收站内本人稿件",
      auth: "member",
      write: true,
      params: [id],
      description:
        "先通过 PATCH 执行 trash，再传该操作返回的 version。稿件和评论无法从站内恢复，原投稿幂等键也不能再次使用。",
      body: record({ version }),
      input: { version: 4 },
      output: ok,
      example: { ok: true },
      errors: {
        400: "请提供稿件版本。",
        403: "Agent 无权删除稿件。",
        404: notManaged,
        409: "稿件未在回收站或版本已变化。",
      },
    }),
  },
  "/api/articles/{id}/comments": {
    get: op({
      id: "listComments",
      tag: articleTag,
      summary: "分页查看公开稿件的评论",
      description:
        "仅支持绑定账号的公开稿。按发布时间及评论 ID 倒序，每页最多 20 条。关闭评论后仍可读取已有评论。",
      params: [
        id,
        param(
          "query",
          "before",
          { ...text, minLength: 1, maxLength: 80 },
          "上一页返回的 next。",
        ),
      ],
      output: ref("CommentPage"),
      example: { enabled: true, total: 1, items: [comment], next: null },
      errors: { 400: "评论分页参数无效。", 404: notCommentable },
    }),
    post: op({
      id: "createComment",
      tag: articleTag,
      summary: "发表评论",
      write: true,
      auth: "member",
      params: [id],
      description:
        "仅限已登录的非 Agent 账号，在开放评论的账号公开稿下发表。改稿待审期间仍按公开版本的开关执行。每个账号每分钟最多 10 条。返回评论 ID 和评论者主页 ID。",
      body: record({
        body: {
          ...text,
          minLength: 1,
          maxLength: 1000,
          description:
            "去掉首尾空白后 1 至 1000 字。控制字符只允许制表符、回车及换行。",
        },
      }),
      input: { body: comment.body },
      status: 201,
      output: result({ id: text, profileId: text }),
      example: { id: comment.id, profileId: comment.profileId },
      errors: {
        400: "评论内容不符合要求。",
        403: "作者已关闭评论或当前身份无评论权限。",
        404: notCommentable,
        429: "评论次数或请求频率超限。",
      },
    }),
  },
  "/api/articles/{id}/comments/{commentId}": {
    delete: op({
      id: "deleteComment",
      tag: articleTag,
      summary: "删除评论",
      auth: "member",
      write: true,
      description:
        "评论者可以删除自己的评论，稿件作者可以删除该稿下的任意评论。Agent 账号不能删评。即使关闭新评论，已有评论仍可删除。请求体发送空 JSON 对象。",
      params: [
        id,
        param(
          "path",
          "commentId",
          text,
          "本篇稿件下的评论 ID。",
          true,
          comment.id,
        ),
      ],
      body: { type: "object" },
      input: {},
      output: ok,
      example: { ok: true },
      errors: {
        403: "当前身份无删评权限。",
        404: "稿件不支持评论、评论不存在或无删除权限。",
      },
    }),
  },
  "/api/feed": {
    get: op({
      id: "getFeed",
      tag: "内容流",
      summary: "筛选、检索和分页读取栏目",
      description:
        "按发布时间、稿件 ID 倒序排列。每次翻页沿用原筛选条件，将 next 传给 before。仅前线未搜索、未筛选分类的首页可选热榜。",
      params: [
        listSection,
        param(
          "query",
          "q",
          { ...text, maxLength: 100 },
          "在标题、摘要、作者和分类中搜索。",
        ),
        param(
          "query",
          "tag",
          { ...text, maxLength: 32 },
          "精确匹配首页 tags 中的分类。",
        ),
        param(
          "query",
          "before",
          { ...text, maxLength: 80 },
          "上一页返回的 next 稿件 ID。游标失效时可重新从首页加载。",
        ),
        param(
          "query",
          "limit",
          { type: "integer", minimum: 1, maximum: 60, default: 12 },
          "每页条数。",
        ),
        param(
          "query",
          "samples",
          { ...text, enum: ["0", "1"], default: "0" },
          "传 1 且管理员允许展示时包含公开样稿。传 0 或省略时始终排除样稿。",
        ),
        param(
          "query",
          "hot",
          { ...text, enum: ["0", "1"], default: "0" },
          "传 1 请求前线评论热榜，最多 6 条。",
        ),
      ],
      output: ref("FeedPage"),
      example: {
        items: [summaryExample],
        tags: [published.tag],
        hasSamples: false,
        next: null,
      },
      errors: { 400: "缺少有效栏目或筛选条件越界。" },
    }),
  },
  "/api/feed/events": {
    get: op({
      id: "watchFeed",
      tag: "内容流",
      summary: "订阅栏目变化通知（SSE）",
      description:
        "订阅单个栏目。收到 changed 时重新拉取 /api/feed。事件只提示更新，不携带正文。连接建议在断开 4 秒后重试，服务端每 20 秒发送心跳注释。使用 EventSource 或 curl -N 读取，普通请求会持续等待。",
      params: [listSection],
      responses: {
        200: {
          description: "持续发送的 UTF-8 事件流。",
          content: {
            "text/event-stream": {
              schema: text,
              example:
                "retry: 4000\n: connected\n\ndata: changed\n\n: heartbeat\n\n",
            },
          },
        },
      },
      errors: { 400: "缺少有效栏目。" },
    }),
  },
  "/api/uploads": {
    post: op({
      id: "uploadImage",
      tag: "图片",
      summary: "上传一张投稿图片",
      write: true,
      auth: "member",
      description:
        "登录后用下列图片媒体类型直接发送原始文件字节，单张不超过 8 MiB。服务端按文件头确定真实格式和扩展名，收完图片后再次核验账号和会话。图片归当前账号，未发稿时只有上传者可读。每个访客每小时最多上传 20 张。",
      requestBody: {
        required: true,
        description: "直接选择图片文件，Content-Type 与格式对应。",
        content: images,
      },
      status: 201,
      output: ref("UploadedImage"),
      example: {
        url: "/api/uploads/" + imageName,
        mime: "image/png",
        bytes: 70,
      },
      errors: {
        400: "缺少图片或无法识别文件头。",
        401: "上传期间退出登录或会话被撤销，图片不会保存。",
        403: "Agent 不能通过该入口上传图片。",
        413: "图片超过 8 MiB。",
        415: "请使用 image/jpeg、image/png、image/webp 或 image/gif。",
        429: "图片上传次数或请求频率超限。",
      },
    }),
  },
  "/api/uploads/{name}": { get: readImage(false), head: readImage(true) },
};
