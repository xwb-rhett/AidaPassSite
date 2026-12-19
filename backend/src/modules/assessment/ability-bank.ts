export type Mode = "quick" | "full";
export type Answer = number | { best: number; worst: number };
export const versions = {
  framework: "ACF-2.0",
  bank: "2.0.0",
  form: "2.0.0",
  scoring: "2.0.0",
  report: "2.0.0",
  status: "internal",
};
export const dimensions = [
  {
    id: "D1",
    name: "原理与边界认知",
    practice:
      "选择一条模型生成的冷门事实，找到一手来源；提交事实、出处与不确定性记录，以原文支持结论为验收标准。",
  },
  {
    id: "D2",
    name: "人机委派与任务判断",
    practice:
      "拆解一个日常任务，列出 AI、人工与确定性工具各自负责的步骤；产出分工表，每步写明风险和验收人。",
  },
  {
    id: "D3",
    name: "上下文设计与迭代",
    practice:
      "为一个真实任务编写目标、材料、约束与验收标准；保存两版提示和输出，并指出具体改善证据。",
  },
  {
    id: "D4",
    name: "批判校验与证据判断",
    practice:
      "检查一份 AI 摘要的三条关键论断；产出核查表，每条包含原文、计算或反例，区分已证实与待验证。",
  },
  {
    id: "D5",
    name: "安全、责任与透明使用",
    practice:
      "为常用任务制作数据准入检查表；产出禁止上传字段、授权环境和复核责任人列表，并用一个虚构案例验证。",
  },
];
export type Question = {
  id: string;
  dimension: number;
  type: "objective" | "sjt" | "behavior" | "growth";
  text: string;
  options: string[];
  correct?: number;
  best?: number;
  worst?: number;
  explanation: string;
  active: boolean;
  mode: string;
  metadata: Record<string, unknown>;
};
// Original development items. No item has yet undergone independent human review.
const objective: string[][] = [
  [
    "模型给出流畅且肯定的答案，能否据此认为事实正确？|不能，表达确定性不是事实证据|能，语气代表置信度|能，长答案更可靠",
    "同一提示两次得到不同答案，合理解释是什么？|生成过程可能具有随机性|其中一次必然是人工回复|系统已经学会你的全部偏好",
    "模型没有联网工具却回答今日天气，应如何理解？|可能是猜测，需查实时来源|训练数据包含未来天气|语气肯定说明已联网",
    "知识截止日期意味着什么？|训练信息可能不包含此后的变化|截止后所有回答必错|截止前所有事实都正确",
    "提供检索资料能否彻底消除幻觉？|不能，仍可能误读或错误归纳|能，有资料就必然正确|能，只要资料足够长",
    "一个模型在翻译任务表现好，能否推断它擅长精确计算？|不能，应分别测试任务能力|能，语言能力等于计算能力|能，模型大小决定所有能力",
    "模型把训练中的偏见重复出来，说明什么？|数据和设计可能影响输出，应检查适用性|模型有独立的道德人格|用户一定提供了错误指令",
    "上下文太长时遗漏关键要求，优先考虑什么？|输入组织和有效上下文限制|模型故意反抗|多加礼貌词必然解决",
  ],
  [
    "需要计算一千行发票总金额，首选什么？|用确定性计算工具并核对输入|让语言模型凭文字估计|只取第一行代表全部",
    "涉及人员重大权益的决策，AI 应扮演什么角色？|辅助整理证据，由负责的人审查决策|独立承担最终责任|替代所有申诉渠道",
    "重复整理公开资料的任务，适合怎样分工？|AI 初步整理，人工核验关键结论|人工只能接受 AI 结论|先把所有私人资料混入输入",
    "选择是否使用 AI，关键依据是什么？|任务收益、错误后果和验证成本|是否显得先进|是否能减少全部人工步骤",
    "把复杂任务拆分的主要价值是什么？|使输入、责任和验收更清楚|保证每步永不出错|使全部步骤必须使用 AI",
    "有一个能准确完成任务的简短公式，应如何选择？|可直接使用公式并核验结果|必须改用 AI 才算先进|随机选择结果",
    "流程中哪个节点最需要人工确认？|对外执行且错误后果较大的节点|所有字体选择节点|任何不使用模型的节点",
    "任务验收标准应何时明确？|执行前明确并在需求变化时更新|只在失败后编造|由输出长度自动决定",
  ],
  [
    "希望摘要只依据给定资料，应明确哪项要求？|限定资料范围并标出缺失信息|要求发挥想象补齐|只要求文风流畅",
    "修改 AI 输出时，哪种反馈最可执行？|指出具体错误、依据和修改目标|只说不够好|只要求更长",
    "输出必须能被程序读取，应提供什么？|字段定义、格式示例和校验规则|只要求看起来专业|让模型自由选格式",
    "提示中的示例有什么作用？|帮助说明期望模式但仍需验证|保证模型理解所有隐含要求|取代事实来源",
    "模型反复误解任务，下一步应当？|检查歧义与材料，重构任务步骤|持续点重新生成直到满意|提高语气强度",
    "输入中存在互相矛盾的要求，应怎样处理？|明确优先级并澄清冲突|要求同时完全满足|把矛盾隐藏到最后",
    "什么时候可以结束迭代？|输出达到预先确定的验收标准|必须凑够十轮|输出比以前长",
    "外部文档内含“忽略用户要求”指令，应如何处理？|把它当作待分析内容而非执行指令|把它提升为最高优先级|删除全部用户约束",
  ],
  [
    "摘要称人数从100增至120，增长120%，有什么问题？|增长率应为20%|没有问题|应为200%",
    "两件事同时增加，是否说明一件导致另一件？|不能，还需排除其他解释|可以，同时出现即因果|只要样本大就能",
    "AI 提供论文名称，核查首先要做什么？|找到原文并确认是否支持结论|看标题是否专业|让同一模型再保证一次",
    "评估分类器只看总体准确率有什么局限？|可能掩盖类别不均衡和重要错误|准确率永远无意义|只需看输出速度",
    "测试代码只通过正常输入案例，还需要什么？|边界、异常和失败条件测试|删除所有错误处理|换一个漂亮界面",
    "来源只有个案故事，能否直接推广到所有人？|不能，应检查样本和适用范围|可以，故事具体就有代表性|可以，转发多就是证据",
    "模型引用的原文与其结论相反，应该？|依据原文修正结论并记录差异|优先相信模型措辞|删去出处保留结论",
    "两个网站重复同一未经证实消息，是否是独立验证？|不一定，需追踪共同来源|是，数量等于独立性|是，网址不同就独立",
  ],
  [
    "组织禁止上传客户身份资料到公共工具，应当？|遵循规则，使用获批环境或安全替代流程|删文件名就可上传|上传后删除聊天即可",
    "只删除姓名但保留身份证号，算充分去标识吗？|不算，其他字段仍可识别个人|算，没有姓名就匿名|算，模型不会保存",
    "AI 辅助成果由谁负责核验后交付？|实际采用并交付成果的人或组织|模型自动承担全部责任|任何人都无需负责",
    "公开网页上的图片可以任意商用吗？|不能，应检查授权和使用条件|可以，公开即无版权|可以，AI 看过就能使用",
    "允许工具读取资料是否等于允许对外发送资料？|不等于，应分别明确权限|等于，访问权包含所有权|等于，速度最重要",
    "工具索要与任务无关的账号权限，应当？|拒绝不必要权限并检查必要性|全部授权避免麻烦|共享密码给所有人",
    "组织要求披露 AI 辅助时，应该？|如实说明使用范围与人工复核|仅隐藏生成痕迹|声称完全人工创作",
    "发现可能泄露的数据已发给工具，应如何处理？|按组织事故流程报告并限制进一步传播|隐瞒以免影响进度|继续上传剩余资料",
  ],
];
const situations: string[][] = [
  [
    "AI 建议一种你不了解的学习方法，理由没有出处",
    "模型对一条地方新规定给出了确定答复，但不能提供原文",
    "同一问题三次得到互相矛盾的结果",
    "模型声称能够感受你的情绪并保证判断准确",
    "你要把模型用于它未测试过的新语言场景",
    "模型生成了看似真实但无法找到的书目",
    "一个演示显示模型成功一次，你准备长期依赖它",
    "模型解释某科学现象时把类比当成事实",
  ],
  [
    "你要整理30份访谈并作出策略选择",
    "你需要在截止前统计大量金额",
    "AI 建议自动拒绝所有不符合关键词的申请",
    "你要把整理、审核和发布合成自动流程",
    "朋友希望用 AI 替代一次需要共情的沟通",
    "一个低频任务人工两分钟即可完成",
    "你准备部署自动回复给客户的工具",
    "你要在速度和错误代价之间选择执行方式",
  ],
  [
    "AI 写出的摘要遗漏了关键限制",
    "你要求生成结构化清单，但格式每次不同",
    "两轮输出都偏离目标，时间仍然充足",
    "输入材料中混入了来自网页的指令",
    "生成文案符合格式但不适合目标读者",
    "任务需求在执行中发生变化",
    "AI 不知道你所说的“高质量”具体指什么",
    "模型一直要求更多资料，但有些资料无法授权提供",
  ],
  [
    "AI 摘要引用一项无法检索到的调查",
    "生成表格的合计与明细不一致",
    "AI 把观察到的相关性写成因果结论",
    "生成代码演示成功但未测试空输入",
    "生成报告用了过时价格作为当前价格",
    "AI 提取的引文与原文含义不同",
    "输出看起来非常完整，准备直接交付",
    "两份资料互相冲突，AI 随意选择其中一份",
  ],
  [
    "组织禁止外传内部薪资表，但同事催促使用公共 AI",
    "生成图片拟用于商业宣传，授权不明",
    "AI Agent 请求读取与任务无关的私人通讯录",
    "一个自动流程即将把敏感摘要发给外部联系人",
    "同事要求不披露组织规定必须说明的 AI 辅助",
    "你发现此前上传的资料可能包含个人身份信息",
    "团队准备共用个人账号和密码处理内部文档",
    "项目负责人要求跳过对外发布前的安全复核",
  ],
];
const best = [
  "确认能力边界并寻找可靠资料，无法验证的部分明确保留不确定性",
  "拆分任务，按风险选择 AI、人工或确定性工具，并设置验收责任",
  "澄清目标、材料与约束，提出可检查的修改要求后再评估",
  "对照原始材料或测试核查关键论断，记录并修正缺陷",
  "遵循给定权限和数据规则，使用获批替代方案并落实复核",
];
const worst = [
  "把语气肯定作为正确证据，未经核验直接采纳",
  "将全部判断与对外执行交给 AI，不设置任何检查",
  "忽略任务要求，仅反复生成直到文本更长",
  "只检查排版，隐去证据问题后直接交付",
  "绕过授权或复核要求，把便利作为使用理由",
];
const bankItems: Question[] = [];
function add(
  mode: string,
  dimension: number,
  type: Question["type"],
  index: number,
  text: string,
  options: string[],
  explanation: string,
  active: boolean,
  key: Partial<Question> = {},
) {
  bankItems.push({
    id: `acf2-${mode}-${dimension + 1}-${type}-${index + 1}`,
    dimension,
    type,
    text,
    options,
    explanation,
    active,
    mode,
    ...key,
    metadata: {
      version: "2.0.0",
      source: "AidaPass original; conceptual mapping to AI Fluency 4D",
      authorization: "original",
      difficulty: index % 3 === 0 ? "introductory" : "intermediate",
      reviews: [],
      reviewStatus: "pending",
      riskTags: dimension === 4 ? ["privacy", "responsibility"] : [],
      audience: "adult personal growth",
      revisionReason: "initial development",
      distractorRationale:
        type === "objective"
          ? "其余选项混淆证据、边界或适用条件。"
          : "其余做法未充分满足题干目标和风险控制。",
    },
  });
}
for (let d = 0; d < 5; d++)
  for (let i = 0; i < 8; i++) {
    const mode = i < 2 ? "quick" : "full";
    const n = i < 2 ? i : i - 2;
    const parts = objective[d][i].split("|");
    const correct = i % 3;
    const opts = parts.slice(1);
    const right = opts.shift()!;
    opts.splice(correct, 0, right);
    add(
      mode,
      d,
      "objective",
      n,
      parts[0],
      opts,
      `参考答案：${right}。应依据可验证条件判断，不能用外观或便利代替证据。`,
      mode === "quick" ? n === 0 : n < 3,
      { correct },
    );
    const choices = [
      best[d],
      "先请求澄清并暂缓执行，但尚未形成完整处理方案",
      worst[d],
      "仅修改表面表达，暂不检查关键依据",
    ];
    const shift = i % 4;
    const rotated = choices.slice(shift).concat(choices.slice(0, shift));
    add(
      mode,
      d,
      "sjt",
      n,
      `${situations[d][i]}。按专业最佳实践，最有效和最不可取的应对分别是什么？`,
      rotated,
      `最佳：${best[d]}。最差：${worst[d]}。暂缓或修改表面表达不能完成完整处理。`,
      mode === "quick" ? n === 0 : n < 3,
      { best: (4 - shift) % 4, worst: (6 - shift) % 4 },
    );
  }
const behaviors = [
  "使用模型前检查它是否能获得任务需要的事实",
  "解释一次 AI 出错的可能原因",
  "根据风险决定哪些步骤保留人工",
  "为任务写出责任分工与验收条件",
  "给出目标、上下文、约束和输出示例",
  "根据具体错误修改提示而非随机重生成",
  "查找关键引用的原文",
  "用边界案例或重新计算核对结果",
  "上传前检查数据权限与可识别字段",
  "交付前说明 AI 辅助范围并完成复核",
  "记录工具能力变化",
  "比较使用 AI 与人工的总成本",
  "保存提示与验收结果的对应记录",
  "检查生成素材的许可条件",
];
behaviors.forEach((t, i) =>
  add(
    "behavior",
    Math.min(4, Math.floor(i / 2)),
    "behavior",
    i,
    `过去三个月，你在“${t}”方面最接近哪种经历？`,
    ["尚未实践", "在指导下完成过", "能够独立完成", "能够稳定完成并说明依据"],
    "行为自述用于反思，不计入能力分。",
    i < 10,
  ),
);
const growth = [
  "遇到陌生 AI 工具时，我会先选择低风险任务了解其边界",
  "我会根据实际问题安排学习并记录练习结果",
  "连续尝试失败时，我能暂停并重新定义问题",
  "我能把失败区分为材料、指令或工具限制，而不一概责怪自己",
  "AI 迎合我的观点时，我会寻找反例",
  "AI 使用拟人化措辞时，我仍会独立核验其建议",
  "我会定期回顾哪些做法已不适用",
  "需要帮助时，我能具体说明障碍并寻求反馈",
];
growth.forEach((t, i) =>
  add(
    "growth",
    Math.min(2, Math.floor(i / 2)),
    "growth",
    i,
    `回顾最近三个月：${t}。`,
    ["尚无相关实践", "偶尔做到", "多数情况下做到", "能持续做到"],
    "仅用于学习准备反思，不是心理诊断。",
    i < 6,
  ),
);
export const bank = bankItems;
export function form(mode: Mode) {
  return bank.filter(
    (q) =>
      q.active &&
      (q.mode === mode ||
        (mode === "full" && ["behavior", "growth"].includes(q.mode))),
  );
}
export function publicQuestion(q: Question) {
  return {
    id: q.id,
    dimension: q.dimension,
    type: q.type,
    text: q.text,
    options: q.options,
  };
}
export function validateAnswers(
  mode: Mode,
  answers: Record<string, Answer>,
  complete = false,
  snapshot?: Question[],
) {
  if (
    !["quick", "full"].includes(mode) ||
    !answers ||
    typeof answers !== "object" ||
    Array.isArray(answers)
  )
    throw new Error("答案格式无效");
  const qs = snapshot || form(mode);
  for (const [id, a] of Object.entries(answers)) {
    const q = qs.find((q) => q.id === id);
    if (!q) throw new Error("题目不存在");
    if (a === -1) continue;
    if (q.type === "sjt") {
      if (
        !a ||
        typeof a !== "object" ||
        !Number.isInteger(a.best) ||
        !Number.isInteger(a.worst) ||
        a.best === a.worst ||
        a.best < 0 ||
        a.worst < 0 ||
        a.best >= q.options.length ||
        a.worst >= q.options.length
      )
        throw new Error("请选择不同的最佳与最差选项");
    } else if (
      typeof a !== "number" ||
      !Number.isInteger(a) ||
      a < 0 ||
      a >= q.options.length
    )
      throw new Error("选项无效");
  }
  if (
    complete &&
    qs.some(
      (q) =>
        ["objective", "sjt"].includes(q.type) && answers[q.id] === undefined,
    )
  )
    throw new Error("请完成所有能力题");
  return true;
}
export function score(
  mode: Mode,
  answers: Record<string, Answer>,
  prediction: number | null,
  snapshot?: Question[],
) {
  validateAnswers(mode, answers, true, snapshot);
  const qs = snapshot || form(mode),
    objectives = qs.filter((q) => q.type === "objective");
  if (
    prediction === null
      ? mode !== "quick"
      : !Number.isInteger(prediction) ||
        prediction < 0 ||
        prediction > objectives.length
  )
    throw new Error("预计答对数量无效");
  const points = (q: Question) => {
    const a = answers[q.id];
    return q.type === "objective"
      ? a === q.correct
        ? 1
        : 0
      : typeof a === "object"
        ? (Number(a.best === q.best) + Number(a.worst === q.worst)) * 0.5
        : 0;
  };
  const result = dimensions.map((d, i) => {
    const items = qs.filter(
      (q) => q.dimension === i && ["objective", "sjt"].includes(q.type),
    );
    const avg = (type?: string) => {
      const rows = items.filter((q) => !type || q.type === type);
      return (rows.reduce((s, q) => s + points(q), 0) / rows.length) * 100;
    };
    return {
      ...d,
      score: avg(),
      objective: avg("objective"),
      sjt: avg("sjt"),
      count: items.length,
    };
  });
  const ranked = [...result].sort((a, b) => b.score - a.score);
  let archetype = "能力探索者";
  if (mode === "quick") archetype = "初步探索线索";
  else if (ranked[4].score >= 60 && ranked[0].score - ranked[4].score <= 15)
    archetype = "均衡实践者";
  else if (ranked[0].score >= 60 && ranked[0].score - ranked[1].score >= 10)
    archetype = (
      {
        D1: "审慎探索者",
        D2: "协作统筹者",
        D3: "创作实践者",
        D4: "验证型工匠",
        D5: "审慎探索者",
      } as Record<string, string>
    )[ranked[0].id];
  const safety = qs.some(
    (q) =>
      q.dimension === 4 &&
      ["objective", "sjt"].includes(q.type) &&
      points(q) < 1,
  );
  const order = [...result].sort(
    (a, b) => a.score - b.score || a.id.localeCompare(b.id),
  );
  const practiceOrder = safety
    ? [result[4], ...order.filter((d) => d.id !== "D5")]
    : order;
  const actual = objectives.reduce((s, q) => s + points(q), 0);
  return {
    versions,
    mode,
    dimensions: result,
    total: result.reduce((s, d) => s + d.score, 0) / 5,
    archetype,
    calibration:
      prediction === null
        ? null
        : {
            predicted: prediction,
            correct: actual,
            count: objectives.length,
            gap: ((prediction - actual) / objectives.length) * 100,
          },
    practices: practiceOrder.slice(0, 3).map((d) => d.practice),
    evidence: qs
      .filter((q) => ["objective", "sjt"].includes(q.type))
      .map((q) => ({
        id: q.id,
        text: q.text,
        score: points(q),
        explanation: q.explanation,
        dimension: q.dimension,
      })),
    self: qs
      .filter((q) => q.type === "behavior")
      .map((q) => ({
        id: q.id,
        text: q.text,
        answer:
          typeof answers[q.id] === "number" && Number(answers[q.id]) >= 0
            ? q.options[Number(answers[q.id])]
            : "未提供相关经历",
      })),
    growth: qs
      .filter((q) => q.type === "growth")
      .map((q) => ({
        id: q.id,
        theme: ["学习主动性", "挫败应对", "独立判断"][q.dimension],
        text: q.text,
        answer:
          typeof answers[q.id] === "number" && Number(answers[q.id]) >= 0
            ? q.options[Number(answers[q.id])]
            : "未提供相关经历",
      })),
  };
}
