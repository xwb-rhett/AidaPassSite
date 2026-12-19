import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { Link } from "../../App";
import { tools } from "../../data/brandContent";
import { Config, CopyButton, Title } from "./ConsoleUI";
import type { ConsoleState } from "./energyData";

export function Docs({ store }: { store: ConsoleState }) {
  const { profile, profiles } = store.state;
  const current = profiles[profile];
  const prefix = profile === "OpenAI" ? "OPENAI" : "ANTHROPIC";
  const template =
    prefix +
    "_BASE_URL=" +
    current.url +
    "\n" +
    prefix +
    "_MODEL=" +
    current.model +
    "\n" +
    prefix +
    "_API_KEY=<YOUR_API_KEY>";
  return (
    <>
      <Title>接口文档</Title>
      <Config store={store} docs />
      <section className="ec-prose">
        <h2>配置示例</h2>
        <p>示例中的密钥为占位符，正式接口尚未开放。</p>
        <div className="ec-code ec-wrap">
          <code>{template}</code>
          <CopyButton text={template} label="复制配置模板" />
        </div>
        <p>请勿把真实密钥放入网页源代码或公开仓库。</p>
        <Link className="ec-link" to="/compute/keys">
          管理 API Keys <ArrowRight size={15} />
        </Link>
      </section>
    </>
  );
}

export function Tools() {
  return (
    <div id="energy-tools">
      <Title>工具下载</Title>
      <p className="ec-note">
        第三方工具与本站接口的兼容性尚未确认。
      </p>
      <section className="ec-tool-list">
        {tools.map((t) => (
          <article key={t.id} id={t.id}>
            <h2>
              {t.name}
              <span>{t.type}</span>
            </h2>
            <p>{t.text}</p>
            <a
              className="ec-link"
              href={t.url}
              target="_blank"
              rel="noreferrer"
            >
              前往官网 <ArrowUpRight size={16} />
            </a>
          </article>
        ))}
      </section>
    </div>
  );
}

export function Pricing() {
  return (
    <>
      <Title>产品定价</Title>
      <div className="ec-prose">
        <h2>模型价格待公布</h2>
        <p>演示账单中的金额不代表实际价格。</p>
        <div className="ec-pricing-links">
          <Link className="ec-link" to="/compute/usage">
            用量信息 <ArrowRight size={15} />
          </Link>
          <Link className="ec-link" to="/compute/bills">
            查看账单 <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </>
  );
}

const faqs = [
  [
    "如何配置 Base URL？",
    "在概览中选择 OpenAI 或 Anthropic，点击“自定义”即可修改基础地址和模型 ID。两种格式分开保存，点击“恢复默认”再保存即可还原。",
    "/compute",
    "接入配置",
  ],
  [
    "如何为不同应用单独查看用量？",
    "先建立项目，再为应用创建对应项目的 API Key。在用量信息中可按项目筛选。新建的演示项目没有历史调用，预览不会生成真实流量。",
    "/compute/projects",
    "项目管理",
  ],
  [
    "密钥停用后还能再启用吗？",
    "在密钥列表点击该行最右侧的更多按钮，勾选“启用密钥”并保存即可。删除密钥后无法恢复。",
    "/compute/keys",
    "管理密钥",
  ],
  [
    "充值后在哪里查看到账记录？",
    "模拟充值会返回概览并更新余额。进入账单，选择“充值”可以单独查看每一笔记录。本站尚未开通真实充值与调用。",
    "/compute/bills",
    "查看账单",
  ],
];
export function Help() {
  return (
    <div id="energy-faq">
      <Title>使用帮助</Title>
      <div className="ec-prose">
        {faqs.map(([question, answer, to, action]) => (
          <details key={question}>
            <summary>
              {question}
              <ChevronDown size={18} />
            </summary>
            <p>{answer}</p>
            <Link to={to} className="ec-link">
              {action} <ArrowRight size={15} />
            </Link>
          </details>
        ))}
      </div>
    </div>
  );
}
