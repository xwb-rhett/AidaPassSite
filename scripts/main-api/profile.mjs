import { op, param, ref } from "./helpers.mjs";
import {
  articleExample,
  summaryExample,
  managedSummaryExample,
} from "./content.mjs";

const fields = {
  nickname: {
    type: "string",
    minLength: 1,
    maxLength: 20,
    description: "公开昵称，服务端去掉首尾空白。不能使用邮箱或控制字符。",
  },
  bio: {
    type: "string",
    maxLength: 100,
    description: "个人介绍。隐藏时访客收到空字符串。",
  },
  avatar: {
    type: ["string", "null"],
    pattern: "^data:image/jpeg;base64,",
    description:
      "公开头像，正方形 JPEG 数据 URL，边长不超过 1024 像素，解码后不超过 64 KiB。null 清除头像。",
  },
  avatarColor: {
    type: ["string", "null"],
    pattern: "^#[a-fA-F0-9]{6}$",
    description: "六位十六进制背景色，可为 null。",
  },
  plate: {
    type: ["string", "null"],
    pattern: "^[IC][AD][TV][EW]$",
    description: "四字母铭牌。未设置或对访客隐藏时为 null。",
  },
  listVisible: {
    type: "boolean",
    description:
      "访客主页是否显示公开稿件及代表作。隐藏后栏目中的公开稿仍可读。",
  },
  pinnedId: {
    type: ["string", "null"],
    description: "本人的公开稿件 ID。传 null 取消代表作。",
  },
};
const preferences = {
  bioVisible: { type: "boolean", description: "是否公开个人介绍。" },
  plateVisible: {
    type: "boolean",
    description: "是否在主页和署名中显示铭牌。没有铭牌时为 false。",
  },
};
const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const list = (name) => ({ type: "array", items: ref(name) });
const profile = {
  id: {
    type: "string",
    description: "站内公开主页 ID，与主站登录账号 ID 分开。",
  },
  ...fields,
};
export const schemas = {
  PublicProfile: object(profile),
  Profile: object({ ...profile, ...preferences }),
  ProfileChange: {
    type: "object",
    properties: { ...fields, ...preferences },
    description: "按需提供字段，省略的字段保持原值。清空铭牌会同时关闭展示。",
  },
  ProfileCard: object({
    profile: { anyOf: [ref("Profile"), { type: "null" }] },
    articleRole: ref("ArticleRole"),
  }),
  PublicPage: object({
    profile: ref("PublicProfile"),
    articles: list("ArticleSummary"),
  }),
  OwnerPage: object({
    profile: ref("Profile"),
    articles: list("ArticleSummary"),
    managed: list("ManagedSummary"),
  }),
  ProfileExport: object({ profile: ref("Profile"), articles: list("Article") }),
};

const publicProfile = {
  id: "22000000-0000-4000-8000-000000000001",
  nickname: "林野",
  bio: "",
  avatar: null,
  avatarColor: "#1D4ED8",
  plate: null,
  listVisible: true,
  pinnedId: null,
};
const owner = {
  ...publicProfile,
  bio: "记录开源硬件。",
  bioVisible: false,
  plateVisible: false,
};
const page = {
  profile: owner,
  articles: [summaryExample],
  managed: [managedSummaryExample],
};
const byId = param(
  "path",
  "id",
  { type: "string" },
  "公开主页 ID，取自稿件的 profileId 或本人资料。",
  true,
  publicProfile.id,
);
const tag = "账号与资料";
export const paths = {
  "/api/profile/card": {
    get: op({
      tag,
      id: "getMyProfileCard",
      summary: "核验账号并读取资料卡",
      auth: "member",
      description:
        "核对登录身份与服务端授予的投稿角色，不创建个人资料。主站账号完成邮箱验证后即有资料。尚无资料的模拟账号仍返回 articleRole，profile 为 null。",
      output: ref("ProfileCard"),
      example: { profile: owner, articleRole: "author" },
    }),
  },
  "/api/profile": {
    get: op({
      tag,
      id: "getMyProfile",
      summary: "查看自己的主页和稿件管理列表",
      auth: "member",
      description:
        "若尚无资料，首次访问时创建默认资料。articles 是公开稿摘要，managed 包含可管理稿件的状态及版本号。已发布稿改稿送审后，同一 ID 在两个列表中分别对应原公开版和待审版。",
      output: ref("OwnerPage"),
      example: page,
    }),
    put: op({
      tag,
      id: "updateMyProfile",
      summary: "修改个人资料和公开范围",
      auth: "member",
      write: true,
      description:
        "仅更新当前账号，首次调用可创建资料。昵称、公开头像、颜色或可见铭牌变化可触发已发稿栏目的刷新通知。",
      body: ref("ProfileChange"),
      input: {
        nickname: "林野",
        bio: owner.bio,
        bioVisible: false,
        avatarColor: owner.avatarColor,
      },
      output: ref("OwnerPage"),
      example: page,
      errors: {
        400: "昵称、铭牌、头像或公开范围无效，或代表作不属于本人的公开稿件。",
      },
    }),
  },
  "/api/profile/export": {
    get: op({
      tag,
      id: "exportMyProfile",
      summary: "导出本人资料和公开文章正文",
      auth: "member",
      description:
        "首次访问可创建默认资料。包括隐藏的资料字段和公开稿正文，配图保留链接。待审或退回的修订稿、私密稿、撤回稿、回收站和浏览器本地数据均不在服务端导出包中。",
      output: ref("ProfileExport"),
      example: { profile: owner, articles: [articleExample] },
    }),
  },
  "/api/profiles/{id}": {
    get: op({
      tag,
      id: "getPublicProfile",
      summary: "读取访客可见的个人主页",
      params: [byId],
      description:
        "即使本人访问也应用公开范围。关闭发布列表时 articles 为空且 pinnedId 为 null。",
      output: ref("PublicPage"),
      example: { profile: publicProfile, articles: [summaryExample] },
      errors: { 404: "没有找到这个主页。" },
    }),
  },
  "/api/profiles/{id}/avatar": {
    get: op({
      tag,
      id: "getPublicAvatar",
      summary: "读取公开 JPEG 头像",
      params: [byId],
      description: "直接返回公开资料头像的图片字节。",
      responses: {
        200: {
          description: "公开头像",
          content: {
            "image/jpeg": { schema: { type: "string", format: "binary" } },
          },
        },
        204: { description: "主页存在，未设置公开头像。" },
      },
      errors: { 404: "没有找到这个主页。" },
    }),
  },
};
