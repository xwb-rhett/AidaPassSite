# **全球权威AI使用能力评测维度、方法论与HR科学评测问卷设计指南**

截至2026年11月，以联合国教科文组织（UNESCO）、经合组织与欧盟委员会（OECD-EC）、美国劳工部（US DOL）及美国国家标准与技术研究院（NIST）为代表的全球权威机构，已基本完成从“单一软件操作”向“人机协同素养与AI流畅度（AI Literacy & AI Fluency）”的评测范式收敛1。针对人力资源（HR）应用场景，全球框架高度共识的五大核心评测维度分别为：**AI原理与边界认知、任务拆解与人机委派、有效指令与上下文设计、输出批判性评估与校验、负责任使用与结果问责**1；面向学习发展（L\&D）场景时，还可纳入**心理变革与持续调适力（自我效能感、学习敏捷度、情绪调节与说服素养）**6。  
然而，要为HR设计一套“科学且具说服力”的AI能力评测问卷，首要前提是克服传统主观自评量表的测量失真。来自同一研究项目的三项同一样本实证研究显示，受邓宁-克鲁格效应（Dunning-Kruger Effect）与生成式AI流畅输出所诱发的“理解幻觉”影响，成人主观自评AI素养（MAILS）与客观AI素养测试成绩之间的相关系数极低（r \= 0.04 至 0.21）8。同时，在招聘、晋升等高利害（High-Stakes）HR场景中，直接询问“你会怎么做”的常规情境判断测验极易遭遇印象管理作弊，实验表明刻意伪装可使测验分数虚高 0.89 个标准差，并导致其效标关联效度从 r \= 0.33 骤降至 r \= 0.0910。  
因此，一套经得起心理测量学检验与法律合规审查的HR AI能力评测方案，必须摒弃单一自评表，采用“四模块混合型问卷 \+ 岗位风险分层 \+ 高利害实操闭环”**的工程架构：问卷端应由**客观知识与缺陷识别题（Job Knowledge）**、知识导向型情境判断测验（Knowledge-based SJT）与瑟斯顿IRT迫选模块（TIRT Forced-Choice）构成核心能力得分，将自评元能力量表严格限定于L\&D培训诊断；对关键岗位及高风险AI系统监督岗，则必须配套30至60分钟的**真实工作样本（Work Sample）**及**行为锚定评分量表（BARS）5，并全程遵循SIOP/AERA心理测量验证规范及《欧盟人工智能法案》（EU AI Act）、美国EEOC等监管要求5。

## **一、全球权威AI使用能力框架谱系与核心维度收敛**

2024至2026年间，全球AI能力评测标准在国际教育政策、国家级劳动力治理与企业组织实践中同步成型。尽管各机构目标人群与术语体系存在差异，但围绕“人类如何在真实任务中与AI系统安全、高效地协同”，各框架已呈现出清晰的维度交集1。

| 框架名称 | 发布机构与时间版本 | 核心评测维度与结构 | 能力进阶与分层逻辑 | 对HR评测的适用性与局限 |
| :---- | :---- | :---- | :---- | :---- |
| UNESCO AI能力框架 | 联合国教科文组织（2024年8月发布）17 | 教师版5维15项能力（人本思维、AI伦理、基础与应用、AI教学法、专业学习）；学生版4维12项能力（人本思维、伦理、技术与应用、系统设计）18 | 教师：获取、深化、创造；学生：理解、应用、创造18 | 国际认知度最广，适合跨国企业确立通用人本价值观与伦理底线1；局限在于偏重教育教学，缺少商业工作流颗粒度。 |
| OECD-EC AILit框架 | 经合组织与欧盟委员会（2025年5月草案，2026年6月18日发布最终版）17 | 明确区分“AI素养”与“工具使用”20；涵盖4大领域（含Engage with AI及最终版由Design AI更名的Shape AI）、4类知识及批判思维、协作、创造力、问题解决、计算思维、防拟人化沟通等7项技能1 | 强调跨界面迁移的持续判断力，不绑定具体软件19 | 严谨界定了“知识-技能-态度”与人类不可替代能力19；但明确声明面向中小学教育且非合规执法指南，不能直接替代企业岗级标准19。 |
| DigComp 3.0 | 欧盟委员会联合研究中心JRC（2025年11月发布第五版）1 | 保留5大数字能力域、21项能力，将AI（含生成式AI）横向嵌入全部21项能力并标注AI显性/隐性关联13；新增逾500条按“知识/技能/态度”分类的学习成果22 | 包含修订后的高阶（Highly advanced）熟练度分级24 | 极适合成人与职场HR落地，可直接对接职业档案界定、资格认证与《欧盟AI法案》第4条成人素养要求13。 |
| US DOL AI素养框架 | 美国劳工部（2026年2月13日发布Notice 07-25）3 | 5大基础内容域：理解AI原理、探索AI应用、有效指令AI（Direct AI Effectively）、评估AI输出、负责任使用AI；配套7项培训交付原则3 | 强调在具体职业情境中嵌入学习，并强化批判思维等互补人类技能3 | 据AI教育框架分析站点AILitKit梳理，这是目前唯一将“提示引导（Direct AI Effectively）”列为基础能力域的国家级框架1，极贴合企业岗位招聘与胜任力评估。 |
| 4D AI流畅度框架 | Rick Dakan、Joseph Feller与Anthropic联合提出（配套2026年2月AI流畅度指数）2 | 4D模型（每维细分为3个子能力）：委派（Delegation）、描述（Description）、鉴别（Discernment）、尽责（Diligence）2；覆盖自动化、增强与智能体代理三种模式2 | 实践进阶路径：素养基线（Literate）→ 尝试（Experimenting）→ 流畅（Fluent）→ 流程重塑（Redesigning）11 | 企业HR与用人经理实操性最强，直接对应“何时用、怎么给上下文、如何核错、谁来担责”四个可观测行为环节11。 |
| NIST AI RMF 1.0 & NICE增强版 | 美国NIST（AI RMF 2023及2024年7月GenAI专篇NIST AI 600-1；NICE于2025年引入AI安全能力域）4 | AI RMF包含治理、映射、度量、管理四大风险功能4；NICE拓展聚焦人机编组、提示工程、模型验证与伦理监督30 | 侧重风险管控成熟度与有意义的人类监督（Meaningful Human Oversight）4 | 适用于IT安全、关键基础设施、高风险业务管理层及合规岗，补充了系统漂移监测与审计追踪视角4。 |
| 企业级胜任力参考（Korn Ferry等） | 咨询与行业机构（2025–2026年）6 | 光辉国际（Korn Ferry）提出AI流畅度、批判思维与判断（分析+决策）、自适应解题、学习敏捷度、人机协同、变革领导力6；行业资讯所引Gartner 8维框架涵盖认知、工具熟练、应用、批判思维、创新、协作、伦理与业务影响31 | 光辉国际强调“对结果负责而非仅操作工具”6；第三方所引Gartner模型采用1–5分制31 | 补齐了教育与政策框架中缺失的商业价值转化、智能体（Agentic AI）协同管理及变革敏捷度维度6（注：Gartner 8维分值系转引自第三方网站31）。 |

从全球演进趋势看，科学的HR评测维度必须**独立于具体软件品牌或界面操作技巧**19。行业分析引述普华永道（PwC）《全球AI就业晴雨表》指出，AI暴露岗位所需的技能变化速度比普通岗位快66%33；世界经济论坛（WEF）《2025年未来就业报告》亦预计，到2030年将有39%的核心岗位技能发生更替34。此外，随着自主智能体（Agentic AI）进入日常工作流，人才评估机构Correlation One在对Anthropic 4D与SHL AI准备度因子进行交叉映射时指出，除交互技巧外，企业还必须补入**价值判断（Value Judgment）与系统思维（Systems Thinking）**32。  
综合国际权威共识，HR评测应围绕以下核心维度构建能力模型与题库蓝图：  
第一，**概念原理与边界认知（Conceptual & Platform Awareness）**。该维度不要求编程基础，而是考查受测者是否理解AI依赖数据模式识别而非人类真实理解的本质，能否预判模型训练数据带来的隐含偏见，以及生成式AI在概率推理下产生“自信且流畅但完全虚构”结果的机制1。  
第二，**任务拆解与人机委派（Task Delegation & Judgment）**。受测者需在理解业务目标和不同模型边界的前提下，合理切分工作流：将结构化整理、初稿生成、信息提取等任务交给AI自动化或增强完成，而将涉及复杂语境理解、价值权衡、人际共情与高后果决策的环节保留给人类，并能在“使用AI”与“传统人工/确定性方法”之间做出理性取舍2。  
第三，**有效指令与上下文设计（Directing & Description）**。重点考查受测者是否能将模糊意图转化为结构化输入，主动向AI交代目标、受众、风格、格式限制、内部参考材料与边界条件，并通过多轮反馈迭代或智能体规则配置（Agency）引导系统稳定产出可用结果，而非直接复制粘贴原始任务描述2。  
第四，**输出批判性评估与校验（Discernment & Verification）**。这是全球五大主流框架（UNESCO、OECD AILit、PISA 2029、US DOL、Anthropic）出现频率最高的“最大公约数”1。评测重点在于受测者面对语法极度通顺、排版看似完美的AI输出时，是否依然保持怀疑习惯，能够对照原始数据、代码测试或权威文献核实事实、数字、引用出处及逻辑自洽性5。  
第五，**负责任使用与结果问责（Diligence & Accountability）**。考查受测者在日常交互中的安全与合规自觉，包括严禁将个人隐私信息（PII）或商业机密输入未授权工具、遵守版权与AI辅助使用披露义务，以及最终对采纳或交付的AI辅助成果承担完全的职业责任2。  
第六，**心理变革与持续调适力（Meta-Competencies，限L\&D发展诊断）**。结合学术界对非技术群体AI适应心理的研究，在培训需求诊断与人才盘点中还需评估个体的AI自我效能感、迭代挫败时的情绪调节能力、持续更新技能的学习敏捷度，以及识别AI拟人化交互对自身判断产生心理诱导的“说服素养（Persuasion Literacy）”6。

## **二、HR评测的心理学陷阱与主流测量方法论实证**

在将能力维度转化为问卷之前，HR必须避开当前AI测评领域最普遍的科学误区：工具数量激增但方法论严重滞后。一项涵盖2014年至2025年12月共47种AI素养独立测量工具的系统综述指出，测量工具的开发速度远快于概念与方法论的收敛速度38；另有学术统计显示，现有研究工具中自陈报告式问卷（13种）数量远超基于真实表现的客观测试（3种）39。

### **1\. 主观自评与客观能力之间的断层（Dunning-Kruger实证）**

在企业实践中，让员工自我评分“我有多擅长使用AI”几乎不具备选拔或精准定级价值。来自同一德国研究项目的三项直接检验主观AI素养评分（MAILS系列）与客观AI素养测试（Hornberger测试及AICOS测试）同一样本相关性的研究，揭示了二者惊人的低相关性：Koch等（2024）在120名德语成年人样本中测得主观总分与Hornberger客观测试的相关系数仅为 r \= 0.21；Markus等（2025）在514人样本中发现MAILS主观自评与51题版AICOS客观分数的相关性跌至 r \= 0.04；Markus等（2026）在2,131人的更大样本中复现简版MAILS与AICOS-S测试，相关系数依然只有 r \= 0.058。尽管这三项实证均源自同一研究团队的MAILS对比项目，但其一致指向了一个核心结论：主观自信与客观胜任力之间存在巨大鸿沟8。  
这一现象的背后是生成式AI所放大的邓宁-克鲁格效应与“理解深度幻觉（Illusion of Explanatory Depth）”9。AI产出的结果往往结构严谨、格式似是而非，容易让缺乏专业鉴别根基的非专家用户误将“生成了像样的文本”等同于“自己具备高阶判断力”9。AI测评厂商AISA于2026年11月公布的候选人测试博客数据（N \= 1,596名预测对比样本）也印证了类似趋势：各岗位受测者普遍高估自己的AI流畅度（平均高估17.8分），预测得分高度扎堆在60.3至69.1分之间，而实际得分却分散在35.2至54.3分；其中学生群体平均高估31.5分（预测66.7分、实得35.2分），数据从业者高估18.1分，创始人高估幅度最小（7.1分）40。另有学界关于“AI素养更高反而伴随更强盲目自信”的讨论亦提示41，若所谓“AI素养”本身依赖自陈评分而非客观测试，研究便可能受到“习惯高估自我者同时高估任务表现”的同源偏差干扰42。这对HR的启示非常明确：严禁将主观自评得分作为招聘筛选或晋升定级的依据。

### **2\. 高利害HR选拔中的作弊失真与效度重排**

即便问卷改用常见的工作场景选择题，只要用于招聘、定薪或绩效考核，求职者与在职员工便会启动强烈的社会赞许性伪装（Faking）。实验研究证实，当受测者被置于“尽力表现良好以通过选拔”的作弊条件下，常规情境判断测验（SJT）得分会被人为抬高 d \= 0.89 个标准差，进而导致测验对真实表现的效标关联效度从 r \= 0.33 暴跌至 r \= 0.09，并摧毁其相对于认知能力与人格测验的增量效度10。  
同时，Sackett、Zhang、Berry与Lievens（2022年发表于《Journal of Applied Psychology》）对近百年人事选拔元分析的重算，也为HR设计AI测评方法论确立了全新的效度坐标系44。Sackett团队修正了早期研究对“全距限制”的系统性过度校正问题，使各类选拔工具的真实操作效度普遍下调 0.10 至 0.20 并重排了优劣顺序44：结构化面试（0.42）跃居所有常用方法之首，工作知识测试（Job-Knowledge Tests，0.40；注：后续一项涵盖122项研究的专门JKT元分析测得其整体操作效度为 0.28，其中岗位专属型JKT可达 0.3446）**位居第二，其后依次为**实证赋权履历数据（Empirically keyed biodata，0.38）、**工作样本测试（Work Samples，0.33，较1998年的 0.54 大幅下修）以及一般认知能力测验（GMA，0.31，在后续更新数据中进一步降至 0.23，且在美国数据中呈现最大的群体均值差异）**44。  
结合Sackett（2022）的效度基准与抗作弊心理学研究，HR在构建问卷及配套选拔系统时必须采取两项关键改良：一是在SJT中采用“知识导向指导语”（询问“在专业标准下应当怎么做”，并要求同时选出“最佳”与“最差”选项），实证显示该形式较询问“你会怎么做”更能抵御伪装作弊10；二是引入瑟斯顿项目反应理论（Thurstonian IRT, TIRT）迫选测验（Forced-Choice），将社会赞许性等值的选项两两或三三成组，迫使受测者做出相对权重取舍50。元分析对比显示，相比传统单刺激自评量表，迫选格式能将作弊导致的均值虚高从 d \= 0.75 压低至 d \= 0.41（高情境赞许特质则从 d \= 0.99 降至 d \= 0.61），并在存在作弊动机的场景下保留更高的效标关联效度51；测评厂商Xobin发布的内部研究亦报告，其迫选型SJT与社会赞许性量表的相关性接近于零（r ≈ 0.05）52。

### **3\. 学术界已验证AI能力量表的心理测量学特性对比**

HR在研发自主题库时，可充分借鉴学术界已完成因子结构与信度验证的成熟量表蓝本，同时须针对其自评本质与文化适用性局限做好取舍：

| 工具名称与文献来源 | 测量范式与题量格式 | 核心维度覆盖 | 已发表心理测量指标 | 对HR问卷设计的参考价值与局限 |
| :---- | :---- | :---- | :---- | :---- |
| AILS（Wang et al., 2023）53 | 主观自评；由65题经三步检验精简至12题53 | 认知（Awareness）、使用（Usage）、评估（Evaluation）、伦理（Ethics）53 | 复现研究各维度 Cronbach's α 为 0.631–0.788（评估维度 0.631）55；另有适配研究报告 CFI \= 0.99, TLI \= 0.99, RMSEA \= 0.01, SRMR \= 0.0356 | 题目极为精炼，可作为极简版全员认知摸底参考；但“评估”维度内部一致性偏低，且不具备抗作弊能力。 |
| MAILS（Carolus et al., 2023）7 | 主观自评；34题，11点李克特量表（另有简版）58 | AI素养（使用、理解、识别、伦理）、创造AI，以及心理元能力（AI自我效能、说服素养、情绪调节）7 | 基于300名德语成人完成因子确认60；2026年后续研究测得3题说服素养维度 α \= 0.63637 | 极少数系统纳入情绪调节与说服素养等心理改变构念的量表7，极具L\&D诊断参考价值；但文献综述批评其缺乏严谨内容效度与跨文化验证，存在地板效应，且与客观测试几乎零相关8。 |
| Pinski & Benlian（2023）54 | 主观自评；专门面向非技术职场员工57 | 社会技术胜任力：人机交互、AI处理机制认知、任务知识54 | 具备良好的信度与稳健性验证54 | 理论视角高度贴合工作任务与人机协同场景57，适合指导HR编写贴合业务岗位的任务匹配题。 |
| Critical AI Literacy Scale（2025/2026）58 | 主观自评；初稿40题经57名博士生预试，于314名师范生样本验证58 | 知识维度、操作维度、批判维度、伦理维度58 | 四维度 α \= 0.838–0.912；CFI \= 0.960, RMSEA \= 0.044158 | 统计拟合度优异，强化了“批判”与“伦理”的操作化表征58；仍受制于自评范式与教育样本背景。 |
| GLAT（生成式AI素养评估测验）54 | 客观能力测试；基于Ng等四维蓝图面向生成式AI构建54 | 知晓与理解、使用与应用、评估与创造、伦理54 | CFI \= 0.97；实证显著预测GenAI辅助任务的真实表现，表现优于自评ChatGPT熟练度54 | 极具说服力的方法论标杆：直接证明了面向生成式AI的客观能力测试具备超越主观熟练度自评的外部预测效度54。 |
| 医疗职场AI素养量表（JMIR, 2026）62 | 面向在职医疗工作者的行业实践量表62 | 涵盖评估AI工具表现、识别潜在错误、理解输出不确定性等62 | 总量表 α \= 0.937, ω \= 0.938；分维度 0.635–0.797；CITC \= 0.570–0.785，高/低分组区分显著（P \< 0.001）62 | 为垂直专业岗位（如风控、法务、研发、临床）编写“输出不确定性判断”高区分度题项提供了完整范本62。 |

## **三、面向HR的科学、具说服力AI能力评测问卷设计蓝图**

要让评测结果既能说服业务部门用于选拔定级，又能有效指导培训资源分配，HR应放弃单一通卷模式，采用“岗位风险分层 \+ 四模块混合问卷 \+ 高利害工作样本复核”的三层设计架构。

### **1\. 第一步：建立基于AI风险敞口的岗位分层定权机制**

参照《欧盟人工智能法案》第4条操作指南（Interface-EU 2026框架）的核心理念，企业不应机械地按行政职级或“是否技术背景”划分AI能力要求，而应基于员工**与AI系统的交互频率、工作性质以及决策后果的风险敞口**建立累积式层级模型13。同时结合波士顿咨询（BCG 2026）的调研发现——74%的一线员工已每周数次或每天使用AI，67%的员工表示AI接管简单任务后留给人类的是更复杂的判断工作，而48%的管理者报告因AI带来的监督与决策负担而承受更高心理压力63——建议将企业岗位划分为四个评测层级，并配置差异化的权重与工具组合：

| 岗位风险层级 | 典型覆盖人群 | 核心评测能力权重重心 | 推荐评测工具组合与达标门槛 |
| :---- | :---- | :---- | :---- |
| L0：全员合规基线层（Baseline）13 | 全体正式员工、外包人员及通用行政支持岗13 | 原理与边界认知、公司准入工具清单、隐私与机密红线、异常上报渠道11 | 问卷模块A（基础原理与合规判断）+ 培训后达标测验；要求数据合规题零失误，作为开通企业AI工具权限的前提5。 |
| L1：一线运营与知识工作层（Operational）13 | 市场、销售、运营、客服、HR、法务及常规数据分析师11 | 任务拆解与委派、上下文指令设计（Description）、幻觉与事实核查（Discernment）、披露与尽责2 | 问卷模块A（客观排雷）+ 模块B（知识型SJT）+ 模块C（TIRT迫选）；L\&D盘点可加测模块D；外部高利害招聘加测30分钟工作样本5。 |
| L2：管理与高风险监督层（Oversight & Leadership）6 | 部门负责人、项目主管，以及操作/监督招聘、绩效、信贷等高风险AI系统的指定人员13 | 系统漂移与算法偏见识别、人工介入与否决机制（Override）、人机工作流重塑、变革领导与责任归属6 | 问卷模块A/B/C（含高风险监督与权责情境）+ 结构化行为面试 \+ 情景模拟/工作样本；高风险监督岗须每年或系统更新时复评并留档13。 |
| 专岗：AI赋能与技术开发层（Enabling / Technical）3 | 数据/算法工程师、内部AI卓越中心骨干（AI Champions）、流程自动化架构师34 | 提示工程与智能体编排（Agentic Orchestration）、模型鲁棒性与可解释性评估、伦理内嵌设计（Ethics-by-Design）2 | 深度技术工作样本 \+ 模块A/B（系统级治理与架构权衡）+ 实战项目评审5。 |

### **2\. 第二步：构建“四模块混合型”核心评测问卷结构**

在具体题型编排上，问卷主体应严格遵循“客观表现与抗作弊判断定级，主观元能力仅作辅导参考”的原则。在题量体量上，可参照现有成熟量表区间（如极简排查参考AILS的12题53，全面诊断参考MAILS的34题及AICOS的51题8）结合岗位层级动态配置，将模块A、B、C合成为核心AI胜任力总分，模块D单独出分：

| 问卷模块 | 理论依据与测量构念 | 题型机制与防作弊（Anti-Faking）设计 | 题目编写范式（设计示例逻辑） |
| :---- | :---- | :---- | :---- |
| 模块A：客观知识与“排雷”测试 | 依托Sackett（2022）效度排名第二的工作知识测试（JKT）原理及GLAT客观测试实证，重点测量原理认知与输出鉴别（Discernment）44。 | 客观单选题 \+ AI产出缺陷诊断题。题目存在唯一或最优客观事实答案，彻底消除自我夸大空间，并支持围绕特定岗位知识（如财税、代码、招聘合规）定制高预测力题库46。 | 不问“你是否懂得识别AI幻觉”，而是直接呈现一段AI生成的行业调研摘要（内部暗含1处不存在的虚假法条/文献引用、1处相关性混淆因果的推论以及1处百分比基数计算错误），要求受测者在四个选项中准确识别实质缺陷并选出最可靠的校验路径5。 |
| 模块B：知识导向型情境判断测验（Knowledge-based SJT） | 借助SJT对任务委派、提示优化、合规红线及管理监督等跨构念复合判断的高捕获能力10。 | 必须采用“知识导向型提问”（询问“按专业最佳实践，最有效与最不可取的应对分别是什么”），并要求同时勾选“最佳选项”与“最差选项”，采用专家共识计分（Consensus Scoring），以显著削弱伪装作弊效应10。 | 情境：需在2小时内起草一份敏感岗位调整沟通函，手头有含员工绩效与薪资的内部明细表。选项设计涵盖“直接上传原始表格生成全稿”、“彻底脱敏并剔除个人标识后仅用AI梳理异议沟通框架，再由人工逐字定稿”、“出于安全顾虑彻底禁用AI而超时交付”等，考查受测者在效率与合规间的边界判断5。 |
| 模块C：迫选法行为习惯块（TIRT Forced-Choice） | 针对难以通过单一知识题考查的日常工作习惯，如时间紧迫时是否坚持核查、面对AI初稿时的迭代耐心及人机责任意识。 | 采用瑟斯顿IRT（TIRT）三选题（Triads）或对偶组，每组内的各陈述句均须在预测试中验证“社会赞许性（Social Desirability）”高度等值，要求选出“最符合”与“最不符合”自身真实工作习惯的一项，从而显著压缩高赞许特质作弊空间50。 | 同一三选题中并列三个看似均具积极职场价值的陈述：“1. 即使临近截止期限，我也会对照原始材料逐项核实AI输出的数据与引用出处，再决定是否采纳（核查尽责度）；2. 我习惯先用结构化目标、受众和约束条件多轮打磨提示词，让AI直接生成接近成稿的结果（指令迭代力）；3. 在打开AI工具前，我会先独立梳理问题框架并划定哪些思考必须由自己完成（委派判断力）。” |
| 模块D：心理元能力与变革准备度（仅限L\&D诊断） | 借鉴MAILS量表架构，测量AI自我效能感、学习敏捷度、应对工具挫败的情绪调节及防拟人化诱导的说服素养6。 | 7点或11点李克特自评量表。严禁纳入任何选拔、晋升或淘汰算分公式，作答前明确向员工承诺“结果仅用于匹配个性化培训与辅导资源”，以降低防御性作答偏差7。 | 参考MAILS经验证构念编写正向与反向计分题，例如：“当AI助手多次无法理解我的复杂意图并输出错误结果时，我能保持冷静并重构拆解思路（情绪调节）”60；“当AI用充满同理心和肯定感的话术回复我时，我能有意识地检验其观点是否存在迎合偏差（说服素养）”37。 |

### **3\. 第三步：高利害选拔场景的“工作样本 \+ BARS”复核闭环**

正如Sackett等（2022）在选拔方法效度评估中所指出的，结构化面试（0.42）与工作样本测试（0.33）是观察真实工作行为的关键手段，虽然不同方法之间存在一定效度重叠，但将标准化初筛与实操观察结合仍能显著提升人岗匹配质量44。对于外部招聘核心岗位、中高层管理者及L2高风险AI监督岗，问卷得分通过门槛后，应安排30至60分钟的岗位真实任务实操（Work Sample）5。  
在实操评估中，用人经理与HR面试官应结合行业实操指南（如Hyrr提出的可观测AI流畅度评分框架），使用统一的行为锚定评分量表（BARS），将“最终产出质量”与“人机交互过程行为”分开独立打分5：

| 评估维度 | 初级（Novice） | 胜任（Competent） | 熟练（Proficient） | 专家（Expert） |
| :---- | :---- | :---- | :---- | :---- |
| 任务拆解与提示框架（Task Framing）5 | 直接粘贴原始任务，不补充任何业务上下文、受众或约束5。 | 交代了基本目标与格式要求；经面试官或系统提示后能补充少量背景信息5。 | 主动在首轮指令中清晰定义目标、受众、格式约束与参考数据源，并将大任务拆解为子步骤5。 | 动手前先制定完整解法路径，主动判定哪些环节根本不适合交由AI，仅将高契合度子任务封装委派5。 |
| 多轮迭代控制（Iteration）5 | 直接采纳首次生成结果，或仅随机点击重新生成5。 | 仅使用“帮我改得更专业/更好”等宽泛指令进行调整5。 | 将首次输出视为草稿，能提出具体明确的纠偏要求；单一提示路线卡壳时能果断切换方法5。 | 围绕清晰的质量标准展开结构化协同，一旦结果达到业务标准即收手定稿，不陷入无效微调5。 |
| 系统校验与排雷（Verification）5 | 不做核查，完全漏掉测试材料中刻意植入的事实或数据错误5。 | 仅能发现拼写、语病或常识性的明显疏漏5。 | 能主动对照原始数据、测试用例或权威文档核验关键结论，捕获大部分植入错误5。 | 建立系统化的交叉验证流程，精准捕获隐蔽性错误与逻辑漏洞，并能清晰复盘发现错误的方法5。 |
| 工具取舍判断力（Judgment）5 | 万事依赖AI完成，或无正当理由地拒绝使用AI5。 | 在明确提醒下，能够避开明显不适合交由AI处理的高风险任务5。 | 能够自主分辨AI在何处提效、在何处存在短板，并能条理清晰地解释取舍原因5。 | 在每个步骤动态权衡速度、质量与失误代价；若选择人工直接完成某步骤，能给出极具说服力的理由5。 |
| 数据安全与责任担当（Responsible Use）5 | 未经脱敏便将个人敏感信息或机密数据粘贴进未授权工具5。 | 经明确提醒后，能避开将明显敏感的字段输入AI工具5。 | 无需额外提示即主动对隐私及机密信息做脱敏处理，严格遵守组织AI使用政策5。 | 主动识别并预警测试任务本身潜藏的数据与合规风险，并能流利解释、捍卫所提交成品的每一处细节5。 |

参考业界在AI流畅度面试中的实操风控规则，BARS落地时须严守三项纪律5：第一，**工具与规则对等**，为所有受测者提供完全一致的AI工具版本、权限、时长与事前许可说明，避免因候选人个人付费订阅与免费模型差异导致测量偏差；第二，**设立关键合规底线（Floor）**，若受测者在“数据安全与负责任使用”维度出现将敏感隐私投入非授权工具等严重违规行为，即便其提示词与迭代技巧达到专家级，也应一票否决；第三，**不惩罚合理的“非AI选择”**，如果受测者因手写代码或人工核对更快、更可控而放弃调用AI并能充分说明理由，应在“判断力”维度给予高分肯定5。

## **四、心理测量学验证路径、合规风控与组织落地闭环**

要使自研或定制的AI能力评测问卷成为企业人才体系中站得住脚的“科学证据”，HR必须按照《人事选拔程序验证与使用原则》（SIOP Principles）及AERA/APA/NCME联合测试标准完成全流程验证15，同时严防2026年全球AI雇佣合规红线14。

### **1\. 问卷研发的五步心理测量学验证流程**

> 1. **内容效度与跨领域专家审定**：基于前述维度蓝图编写初始题库（建议储备最终目标题量的2倍以上冗余题项，例如AILS开发过程中从65题经三步检验筛选至12题53），邀请业务专家、AI技术专家、合规法务及组织心理学专家开展德尔菲法（Delphi）评审，剔除依赖特定厂商UI界面、表述含糊或脱离岗位场景的题项19。  
> 2. **认知访谈与预测试项目分析**：抽取涵盖不同年龄段、职能与技术背景的员工样本开展预测试（参考国际同类量表验证样本规模，通常建议不少于150至300人58）。在TIRT迫选模块，必须通过独立评分测算各陈述句的社会赞许性均值，确保同一题组内选项赞许性匹配50。在客观题与量表题中，剔除区分度不足及校正后题项-总分相关（CITC）过低的题项（参考2026年医疗职场AI素养量表的优秀标准，保留题项CITC位于 0.570 至 0.785 之间62）。  
> 3. **探索性与验证性因子分析（EFA & CFA）**：检验实测数据的潜变量结构是否与预设能力维度一致，清除跨因子严重交叉载荷的题项58。参照已有验证量表基准，良好结构效度的拟合优度应达到比较拟合指数 CFI \> 0.90、TLI \> 0.90（理想 ≥ 0.95），以及近似误差均方根 RMSEA \< 0.08、标准化残差均方根 SRMR \< 0.0854。  
> 4. **多维内部一致性与时间稳定性检验**：检验总量表及各分维度的 Cronbach's α 与 McDonald's ω 系数，行业常规优秀水平集中在 0.80 至 0.94 之间，分维度一般应不低于 0.7062；同时抽取部分样本在间隔4周后进行重测（参考AILQ一月重测总分相关 r \= 0.94361），确保测评结果在工具快速迭代周期内保持稳定的构念测量精度。  
> 5. **已知群体效度与外部实证效标检验**：对比内部公认的AI标杆骨干（AI Champions）与普通员工在核心得分上的差异，验证区分效度62；更重要的是，检验问卷核心分（模块A+B+C）与独立盲评的30至60分钟工作样本实操分数、以及后续实际业务绩效指标之间的关联程度，用实证效度回应业务部门对“纸上谈兵”的质疑44。

### **2\. 公平性审查与2026年全球HR AI合规红线**

科学测评不仅要求高信效度，还必须经受公平性与反歧视法规的严格审视14。学术研究已经观察到不同性别群体在主观AI素养自评上可能出现显著置信度差异（如一项医学学生实证研究发现女性自评总分显著低于男性39），而传统一般认知能力测试（GMA）在美国常模中存在明显的群体均值差异44。因此，HR在预测试与常态化运行阶段必须对所有核心题项执行**项目功能差异（DIF）检验**，排查并剔除因表述偏向特定专业背景、文化习惯或性别群体而导致“同等真实能力却得分系统性偏低”的偏差题项15。在选拔应用层面，须持续追踪各受保护群体的通过率：按照美国平等就业机会委员会（EEOC）《统一雇员选拔程序指南》的**五分之四原则（Four-Fifths Rule）**，若某一群体的通过率低于最高群体通过率的80%，即触发潜在不利影响（Adverse Impact）警报，企业必须同步满足纽约市地方法律144号（NYC LL 144）及伊利诺伊州HB 3773等针对自动化雇佣评估工具的偏见审计与告知义务5。  
在欧洲及跨国运营合规方面，HR设计的AI能力评测系统还必须精准应对《欧盟人工智能法案》（EU AI Act）的双重条款要求。一方面，法案第4条（AI素养义务）已于2025年2月2日正式适用，并在2026年7月27日通过《数字综合法案》（Regulation (EU) 2026/1744）修订为要求AI系统的提供者与部署者“采取措施支持AI素养发展”13；政策落地框架明确指出，企业应依据岗位角色、实际使用模式、职责等级和风险敞口留存相称的培训与能力评估书面依据，但切忌急于引入形式主义的“AI素养打卡发证”以致沦为流于表面的合规走过场13。另一方面，法案附件III第4条将所有用于**招聘、简历筛选排序、晋升、任务分配、绩效评估与解雇决策**的AI系统界定为**高风险AI系统（原定适用节点为2026年8月，具体执行日程随监管动态微调，须以官方最新文本为准）**64。这意味着，如果HR在评测人类AI能力的过程中使用了“AI自动评分或自动化淘汰工具”（例如利用大模型自动批改候选人的工作样本或SJT开放作答），该评测工具本身就会落入高风险AI监管范围，必须满足事前准确性测试、全链路日志记录、GDPR候选人数据透明告知及实质性的人类监督复核义务73。

### **3\. 从评测到价值闭环：柯氏四级评估与组织赋能联动**

问卷评测只是人才管理的起点，而非终点。行业分析引述SHRM于2025年12月对1,908名HR专业人士的调查指出，高达56%的HR部门从未正式衡量过AI投入的成败，仅有16%使用了明确定义的ROI指标79；而麦肯锡（McKinsey）《2026年组织现状报告》（N \= 10,018）更显示，86%的领导者感到组织尚未准备好将AI真正融入日常运营，建议企业在AI技术上每投入1美元，就应在人员与组织能力建设上配套投入5美元80。  
因此，成熟的HR体系应将AI能力评测问卷嵌入柯氏四级评估（Kirkpatrick Model）的长期追踪闭环79：在一级（反应）**与**二级（学习，即培训前后问卷A/B/C模块得分变化）完成后，必须将问卷精准诊断出的维度短板（例如L1员工“提示能力达标但校验排雷严重缺位”）转化为嵌入日常工作流的微学习课程与内部AI骨干网络（AI Champions）带教34——行业资料援引BCG研究与企业实践指出，接受至少5小时结构化培训的员工定期使用AI的比例会显著跃升81，且系统化培养项目的采纳率可达纯员工自学的3至4倍34；随后，HR应在培训或定级后的第30、60、90天追踪三级（行为改变）指标，包括内部合规AI工具的周活跃留存率、未经授权的“影子AI（Shadow AI）”使用减少幅度以及主管基于BARS观察到的工作流重塑79；最终在第90至180天将能力提升对接至四级（业务结果），追踪交付周期压缩、错误率下降与人效转化，从而彻底打通“科学评测—精准赋能—商业价值验证”的HR战略闭环63。

#### **引用的著作**

> 1. AI literacy frameworks explained: what UNESCO, OECD, PISA, DOL, [https\://ailitkit.com/blog/ai-literacy-frameworks-explained](https://ailitkit.com/blog/ai-literacy-frameworks-explained)  
> 2. four core competencies of AI Fluency \- Anthropic, [https\://www-cdn.anthropic.com/4286688a2f9d88c74d98f740778a9fc81fb18ba7.pdf](https://www-cdn.anthropic.com/4286688a2f9d88c74d98f740778a9fc81fb18ba7.pdf)  
> 3. Artificial Intelligence (AI) Literacy Framework — U.S. Department of, [https\://learnworkecosystemlibrary.com/initiatives/artificial-intelligence-literacy-framework-u-s-department-of-labor/](https://learnworkecosystemlibrary.com/initiatives/artificial-intelligence-literacy-framework-u-s-department-of-labor/)  
> 4. NIST AI Risk Management Framework (AI RMF 1.0) and Playbook, [https\://aigovernance.com/policy/nist-ai-rmf](https://aigovernance.com/policy/nist-ai-rmf)  
> 5. AI Fluency Assessment: How to Test AI Skills in Hiring, [https\://hyrr.ai/blog/ai-fluency-assessment](https://hyrr.ai/blog/ai-fluency-assessment)  
> 6. The AI Skills Your Workforce Needs—and How to Build Them, [https\://www\.kornferry.com/insights/featured-topics/gen-ai-in-the-workplace-articles/the-ai-skills-your-workforce-needs-and-how-to-build-them](https://www.kornferry.com/insights/featured-topics/gen-ai-in-the-workplace-articles/the-ai-skills-your-workforce-needs-and-how-to-build-them)  
> 7. (PDF) MAILS \- Meta AI literacy scale: Development and testing of an, [https\://www\.researchgate.net/publication/374496904\_MAILS\_-\_Meta\_AI\_literacy\_scale\_Development\_and\_testing\_of\_an\_AI\_literacy\_questionnaire\_based\_on\_well-founded\_competency\_models\_and\_psychological\_change-\_and\_meta-competencies](https://www.researchgate.net/publication/374496904_MAILS_-_Meta_AI_literacy_scale_Development_and_testing_of_an_AI_literacy_questionnaire_based_on_well-founded_competency_models_and_psychological_change-_and_meta-competencies)  
> 8. Beyond AI Literacy: A Structured Review and Exploratory Meta, [https\://arxiv.org/html/2609.15624v1](https://arxiv.org/html/2609.15624v1)  
> 9. (PDF) Dunning-Kruger effect in the era of generative AI, [https\://www\.researchgate.net/publication/405772562\_Dunning-Kruger\_effect\_in\_the\_era\_of\_generative\_AI](https://www.researchgate.net/publication/405772562_Dunning-Kruger_effect_in_the_era_of_generative_AI)  
> 10. (PDF) Situational Judgment Tests and their Predictiveness of, [https\://www\.researchgate.net/publication/233990483\_Situational\_Judgment\_Tests\_and\_their\_Predictiveness\_of\_College\_Students'\_Success\_The\_Influence\_of\_Faking](https://www.researchgate.net/publication/233990483_Situational_Judgment_Tests_and_their_Predictiveness_of_College_Students'_Success_The_Influence_of_Faking)  
> 11. AI fluency framework: 4 levels from literacy to ... \- Johannes Sundlo, [https\://sundlo.com/ai-fluency-framework/](https://sundlo.com/ai-fluency-framework/)  
> 12. AI fluency, what it means and how to recognise it at work, [https\://fluencyfox.ai/blog/ai-fluency](https://fluencyfox.ai/blog/ai-fluency)  
> 13. An operational framework for AI literacy in the workplace, [https\://www\.interface-eu.org/publications/ai-literacy-workplace-framework](https://www.interface-eu.org/publications/ai-literacy-workplace-framework)  
> 14. Maki People review: score 67/100 (D) \- HireAIScore, [https\://www\.hireaiscore.com/vendors/maki-people](https://www.hireaiscore.com/vendors/maki-people)  
> 15. (PDF) Principles for the Validation and Use of Personnel Selection, [https\://www\.researchgate.net/publication/330544995\_Principles\_for\_the\_Validation\_and\_Use\_of\_Personnel\_Selection\_Procedures](https://www.researchgate.net/publication/330544995_Principles_for_the_Validation_and_Use_of_Personnel_Selection_Procedures)  
> 16. Six global frameworks for human-centred AI literacy and competency, [https\://www\.tandfonline.com/doi/full/10.1080/10494820.2026.2648342](https://www.tandfonline.com/doi/full/10.1080/10494820.2026.2648342)  
> 17. AI Literacy Frameworks Compared (UNESCO, OECD, ETS), [https\://lumination.ai/ai-literacy-frameworks-compared/](https://lumination.ai/ai-literacy-frameworks-compared/)  
> 18. UNESCO AI Competency Frameworks for Teachers & Students, [https\://www\.sparkschool.ai/resources/blog/unesco-ai-competency-frameworks](https://www.sparkschool.ai/resources/blog/unesco-ai-competency-frameworks)  
> 19. European AI Literacy Framework for Schools 2026, [https\://instituteofinnertechnology.com/learning-hub/european-ai-literacy-framework-for-schools-2026/](https://instituteofinnertechnology.com/learning-hub/european-ai-literacy-framework-for-schools-2026/)  
> 20. (PDF) AILit 2026 – a new framework for AI literacy in primary and, [https\://www\.researchgate.net/publication/408704051\_AILit\_2026\_-\_a\_new\_framework\_for\_AI\_literacy\_in\_primary\_and\_secondary\_education](https://www.researchgate.net/publication/408704051_AILit_2026_-_a_new_framework_for_AI_literacy_in_primary_and_secondary_education)  
> 21. AI Act Article 4 and AI literacy: 2026 update \| Crow Group, [https\://crowgroup.eu/insights/ai-literacy-ai-act-article-4/](https://crowgroup.eu/insights/ai-literacy-ai-act-article-4/)  
> 22. DigComp 3.0 European Digital Competence Framework \| Ikanos, [https\://ikanos.eus/wp-content/uploads/2025/12/DigComp-3.0-European-Digital-Competence-Framework.pdf](https://ikanos.eus/wp-content/uploads/2025/12/DigComp-3.0-European-Digital-Competence-Framework.pdf)  
> 23. DigComp 3.0: European Digital Competence Framework, [https\://publications.jrc.ec.europa.eu/repository/handle/JRC144121](https://publications.jrc.ec.europa.eu/repository/handle/JRC144121)  
> 24. DigComp 3.0 \- Joint Research Centre \- European Commission, [https\://joint-research-centre.ec.europa.eu/scientific-activities/key-competences-lifelong-learning/digital-competence-framework-digcomp/digcomp-30\_en](https://joint-research-centre.ec.europa.eu/scientific-activities/key-competences-lifelong-learning/digital-competence-framework-digcomp/digcomp-30_en)  
> 25. 2026-22615.pdf \- Federal Register, [https\://public-inspection.federalregister.gov/2026-22615.pdf](https://public-inspection.federalregister.gov/2026-22615.pdf)  
> 26. What the U.S.Workforce Framework Signals for 2026 \| AI Week, [https\://joinaiweek.com/blog/from-ai-literacy-to-ai-leadership-what-the-usworkforce-framework-signals-for-2026](https://joinaiweek.com/blog/from-ai-literacy-to-ai-leadership-what-the-usworkforce-framework-signals-for-2026)  
> 27. Anthropic教育レポート：AI活用力指標（AI Fluency Index）, [https\://academy.claude.com/ja/tutorials/the-ai-fluency-index](https://academy.claude.com/ja/tutorials/the-ai-fluency-index)  
> 28. Chapter 0.3. AI Fluency: The 4Ds \- The AI Agent Factory, [https\://agentfactory.panaversity.org/how-ai-works/ai-fluency/overview/](https://agentfactory.panaversity.org/how-ai-works/ai-fluency/overview/)  
> 29. From Classroom to Cyber Front: AI Literacy for National Security, [https\://www\.researchgate.net/publication/414299797\_From\_Classroom\_to\_Cyber\_Front\_AI\_Literacy\_for\_National\_Security\_Workforces](https://www.researchgate.net/publication/414299797_From_Classroom_to_Cyber_Front_AI_Literacy_for_National_Security_Workforces)  
> 30. CYBERSECURITY FOR THE FRONTLINE \- AFCEA International, [https\://www\.afcea.org/signal/resources/content/AFCEA\_International\_Cybersecurity\_for\_the\_Frontline\_-\_Vol.\_2.pdf](https://www.afcea.org/signal/resources/content/AFCEA_International_Cybersecurity_for_the_Frontline_-_Vol._2.pdf)  
> 31. AI Literacy Framework for Employees: Role-Based Training, [https\://iternal.ai/ai-literacy-framework](https://iternal.ai/ai-literacy-framework)  
> 32. AI Workforce Transformation · Reskilling, New Roles & the Future of, [https\://www\.trantorinc.com/insights/ai-workforce-transformation](https://www.trantorinc.com/insights/ai-workforce-transformation)  
> 33. AI-ready workforce: build teams that thrive with AI \- SkillPanel, [https\://skillpanel.com/blog/workforce-ai-readiness/](https://skillpanel.com/blog/workforce-ai-readiness/)  
> 34. AI-Driven Skill Frameworks: The Complete Guide to Smarter, [https\://skywork.ai/skypage/en/ai-skill-frameworks-workforce-development/2064611678614388736](https://skywork.ai/skypage/en/ai-skill-frameworks-workforce-development/2064611678614388736)  
> 35. It's not the bots, it's the jobs. What AI-driven workforce transformation, [https\://www\.weadvance.ch/resources/Advance\_McKinsey\_Whitepaper\_Its-not-the-bots-its-the-jobs2.pdf](https://www.weadvance.ch/resources/Advance_McKinsey_Whitepaper_Its-not-the-bots-its-the-jobs2.pdf)  
> 36. Case Study: Mapping Durable AI Skills \| Correlation One, [https\://www\.correlation-one.com/case-studies/mapping-durable-ai-skills](https://www.correlation-one.com/case-studies/mapping-durable-ai-skills)  
> 37. Artificial intelligence in higher education: assessing literacy for, [https\://www\.frontiersin.org/journals/education/articles/10.3389/feduc.2026.1846955/pdf](https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2026.1846955/pdf)  
> 38. (PDF) Measuring Artificial Intelligence Literacy: A Systematic Review, [https\://www\.researchgate.net/publication/406079659\_Measuring\_Artificial\_Intelligence\_Literacy\_A\_Systematic\_Review\_of\_Instrument\_Development\_Conceptual\_Foundations\_and\_Psychometric\_Quality](https://www.researchgate.net/publication/406079659_Measuring_Artificial_Intelligence_Literacy_A_Systematic_Review_of_Instrument_Development_Conceptual_Foundations_and_Psychometric_Quality)  
> 39. Encompassing AI attitudes: the role of AI literacy and several human, [https\://www\.researchgate.net/publication/393403374\_Encompassing\_AI\_attitudes\_the\_role\_of\_AI\_literacy\_and\_several\_human\_and\_technology-oriented\_variables](https://www.researchgate.net/publication/393403374_Encompassing_AI_attitudes_the_role_of_AI_literacy_and_several_human_and_technology-oriented_variables)  
> 40. AI Overconfidence by Role: Who's Worst? \[Data\] \| AISA, [https\://aisa.to/blog/overconfidence-gap-by-role](https://aisa.to/blog/overconfidence-gap-by-role)  
> 41. AI use makes us overestimate our cognitive performance \- EurekAlert\!, [https\://www\.eurekalert.org/news-releases/1103616](https://www.eurekalert.org/news-releases/1103616)  
> 42. Study on AI users and the Dunning Kruger effect : r/aiwars \- Reddit, [https\://www\.reddit.com/r/aiwars/comments/1wh4uxp/study\_on\_ai\_users\_and\_the\_dunning\_kruger\_effect/](https://www.reddit.com/r/aiwars/comments/1wh4uxp/study_on_ai_users_and_the_dunning_kruger_effect/)  
> 43. Situational judgment tests and their predictiveness of college, [https\://ink.library.smu.edu.sg/cgi/viewcontent.cgi?article=6569\&context=lkcsb\_research](https://ink.library.smu.edu.sg/cgi/viewcontent.cgi?article=6569&context=lkcsb_research)  
> 44. What predicts job performance? The research, in plain words, [https\://hire.center/guides/what-predicts-job-performance](https://hire.center/guides/what-predicts-job-performance)  
> 45. 8 Skills Assessment Test Examples for Remote Roles \- Virtustant, [https\://www\.virtustant.com/blog/skills-assessment-test-examples](https://www.virtustant.com/blog/skills-assessment-test-examples)  
> 46. Revisiting Meta-Analytic Estimates of Validity in Personnel Selection, [https\://www\.researchgate.net/publication/357440267\_Revisiting\_meta-analytic\_estimates\_of\_validity\_in\_personnel\_selection\_Addressing\_systematic\_overcorrection\_for\_restriction\_of\_range](https://www.researchgate.net/publication/357440267_Revisiting_meta-analytic_estimates_of_validity_in_personnel_selection_Addressing_systematic_overcorrection_for_restriction_of_range)  
> 47. Revisiting the design of selection systems in light of new findings, [https\://www\.cambridge.org/core/journals/industrial-and-organizational-psychology/article/revisiting-the-design-of-selection-systems-in-light-of-new-findings-regarding-the-validity-of-widely-used-predictors/A20984B138319E3D432E643978BF026D](https://www.cambridge.org/core/journals/industrial-and-organizational-psychology/article/revisiting-the-design-of-selection-systems-in-light-of-new-findings-regarding-the-validity-of-widely-used-predictors/A20984B138319E3D432E643978BF026D)  
> 48. Revisiting Meta-Analytic Estimates of Validity in Personnel Selection, [https\://www\.ovid.com/journals/japsy/fulltext/10.1037/apl0000994\~revisiting-meta-analytic-estimates-of-validity-in-personnel](https://www.ovid.com/journals/japsy/fulltext/10.1037/apl0000994~revisiting-meta-analytic-estimates-of-validity-in-personnel)  
> 49. Faking on a situational judgment test in a medical school selection, [https\://repub.eur.nl/pub/119429/Repub\_119429\_O-A.pdf](https://repub.eur.nl/pub/119429/Repub_119429_O-A.pdf)  
> 50. Effects of Faking on the Predictive Validity of a Quasi-Ipsative ... \- MDPI, [https\://www\.mdpi.com/2071-1050/13/8/4398](https://www.mdpi.com/2071-1050/13/8/4398)  
> 51. Forced-choice pre-employment personality assessment: Construct, [https\://www\.researchgate.net/publication/300424990\_Forced-choice\_pre-employment\_personality\_assessment\_Construct\_validity\_and\_resistance\_to\_faking](https://www.researchgate.net/publication/300424990_Forced-choice_pre-employment_personality_assessment_Construct_validity_and_resistance_to_faking)  
> 52. Xobin Psychometric Test: Reliability and Validity Evidence, [https\://xobin.com/research/articles/psychometric-test-validity-2025/](https://xobin.com/research/articles/psychometric-test-validity-2025/)  
> 53. Validity and Reliability of AI Literacy Scale \| PDF \| Artificial Intelligence, [https\://www\.scribd.com/document/761533302/Measuringusercompetenceinusingartificialintelligencevalidityandreliabilityofartificialintelligenceliteracyscale](https://www.scribd.com/document/761533302/Measuringusercompetenceinusingartificialintelligencevalidityandreliabilityofartificialintelligenceliteracyscale)  
> 54. (PDF) GLAT: The Generative AI Literacy Assessment Test, [https\://www\.researchgate.net/publication/385510828\_GLAT\_The\_Generative\_AI\_Literacy\_Assessment\_Test](https://www.researchgate.net/publication/385510828_GLAT_The_Generative_AI_Literacy_Assessment_Test)  
> 55. Aligning the Operationalization of Digital Competences with ... \- MDPI, [https\://www\.mdpi.com/2227-7102/15/12/1582](https://www.mdpi.com/2227-7102/15/12/1582)  
> 56. Artificial Intelligence Literacy: An Adaptation Study \- DergiPark, [https\://dergipark.org.tr/tr/download/article-file/3585640](https://dergipark.org.tr/tr/download/article-file/3585640)  
> 57. MAILS \- Meta AI literacy scale \- Uni Würzburg, [https\://downloads.hci.informatik.uni-wuerzburg.de/Carolus-and-Kocch-(2023)-MAILS.pdf](https://downloads.hci.informatik.uni-wuerzburg.de/Carolus-and-Kocch-\(2023\)-MAILS.pdf)  
> 58. (PDF) AI Literacy in Higher Education: \- ResearchGate, [https\://www\.researchgate.net/publication/395432520\_AI\_Literacy\_in\_Higher\_Education](https://www.researchgate.net/publication/395432520_AI_Literacy_in_Higher_Education)  
> 59. MAILS-S \- MAILS \- Meta AI Literacy Scale (short version), [https\://psychology.me/instruments/ai-literacy/mails](https://psychology.me/instruments/ai-literacy/mails)  
> 60. Carolus Et Al. 2023\. Meta AI Literacy Scale \| PDF \| Artificial Intelligence, [https\://www\.scribd.com/document/1056015113/Carolus-Et-Al-2023-Meta-AI-Literacy-Scale](https://www.scribd.com/document/1056015113/Carolus-Et-Al-2023-Meta-AI-Literacy-Scale)  
> 61. (PDF) Validity and Reliability Assessment of the Artificial Intelligence, [https\://www\.researchgate.net/publication/415560944\_Validity\_and\_Reliability\_Assessment\_of\_the\_Artificial\_Intelligence\_Literacy\_Questionnaire\_AILQ\_in\_an\_Iranian\_Sample\_ORCID](https://www.researchgate.net/publication/415560944_Validity_and_Reliability_Assessment_of_the_Artificial_Intelligence_Literacy_Questionnaire_AILQ_in_an_Iranian_Sample_ORCID)  
> 62. The Scale for AI Literacy in Health Care Workers: Development and, [https\://www\.jmir.org/2026/1/e92373/PDF](https://www.jmir.org/2026/1/e92373/PDF)  
> 63. AI at Work: Why Strategy Matters More Than Tools \| BCG, [https\://www\.bcg.com/publications/2026/ai-at-work-why-strategy-matters-more-than-tools](https://www.bcg.com/publications/2026/ai-at-work-why-strategy-matters-more-than-tools)  
> 64. EU AI Act for HR: Recruitment and Employment AI Rules, [https\://vdf.ai/blog/eu-ai-act-hr-employment/](https://vdf.ai/blog/eu-ai-act-hr-employment/)  
> 65. Workplace AI literacy: Build skills that count \- SkillPanel, [https\://skillpanel.com/blog/ai-literacy-in-the-workplace/](https://skillpanel.com/blog/ai-literacy-in-the-workplace/)  
> 66. "Workforce AI Enablement \- 2026 Guide to Training Teams ... \- Rework, [https\://resources.rework.com/libraries/organizational-competencies/workforce-ai-enablement](https://resources.rework.com/libraries/organizational-competencies/workforce-ai-enablement)  
> 67. Best and Worst Predictors of Job Performance \| eSkill, [https\://www\.eskill.com/resources/blog/the-best-and-worst-predictor-of-job-performance](https://www.eskill.com/resources/blog/the-best-and-worst-predictor-of-job-performance)  
> 68. A Meta-Analysis of the Faking Resistance of Forced-Choice ... \- PMC, [https\://pmc.ncbi.nlm.nih.gov/articles/PMC8511514/](https://pmc.ncbi.nlm.nih.gov/articles/PMC8511514/)  
> 69. Technology in Staffing (Part II) \- The Cambridge Handbook of, [https\://www\.cambridge.org/core/books/cambridge-handbook-of-technology-and-employee-behavior/technology-in-staffing/C7FBE80D26A424A44404A16978763695](https://www.cambridge.org/core/books/cambridge-handbook-of-technology-and-employee-behavior/technology-in-staffing/C7FBE80D26A424A44404A16978763695)  
> 70. Psychometric Properties of Generative AI Literacy Scale for, [https\://ijte.net/index.php/ijte/article/download/6082/3057/8235](https://ijte.net/index.php/ijte/article/download/6082/3057/8235)  
> 71. Toward AI-Augmented Technical Interviewing \- Preprints.org, [https\://www\.preprints.org/manuscript/202603.0313](https://www.preprints.org/manuscript/202603.0313)  
> 72. The Cambridge Handbook of Technology and Employee \- Scribd, [https\://www\.scribd.com/document/775653510/The-Cambridge-Handbook-of-Technology-and-Employee-Behavior-BooksRack-net](https://www.scribd.com/document/775653510/The-Cambridge-Handbook-of-Technology-and-Employee-Behavior-BooksRack-net)  
> 73. Can Companies Auto-Reject You in 2026? Know Your Rights, [https\://techchaintalent.xyz/insights/ai-hiring-candidate-rights](https://techchaintalent.xyz/insights/ai-hiring-candidate-rights)  
> 74. EU AI Act Annex III and Recruitment \- RecruitmentAds.com, [https\://recruitmentads.com/resources/guides/eu-ai-act-recruitment](https://recruitmentads.com/resources/guides/eu-ai-act-recruitment)  
> 75. Recruitment and the EU AI Act \| Solvism, [https\://solvism.nl/eu-ai-act-hiring/](https://solvism.nl/eu-ai-act-hiring/)  
> 76. The AI Act in HR & Recruitment \- 2026 \- AI Chamber, [https\://aichamber.eu/wp-content/uploads/2026/09/The-AI-Act-in-HR-Recruitment-2026.pdf](https://aichamber.eu/wp-content/uploads/2026/09/The-AI-Act-in-HR-Recruitment-2026.pdf)  
> 77. AI Hiring Compliance Guide (2026): GDPR, EU AI Act and ... \- Zyverno, [https\://www\.zyverno.app/en-GB/guides/ai-hiring-compliance](https://www.zyverno.app/en-GB/guides/ai-hiring-compliance)  
> 78. AI in HR and recruitment: where it helps and where to be careful, [https\://www\.qikbuild.com/blog/ai-in-hr-and-recruitment/](https://www.qikbuild.com/blog/ai-in-hr-and-recruitment/)  
> 79. Measuring AI Adoption: Metrics for Business Impact in 2026, [https\://intuitionlabs.ai/articles/measuring-ai-adoption-metrics-impact](https://intuitionlabs.ai/articles/measuring-ai-adoption-metrics-impact)  
> 80. The State of Organizations 2026 \- McKinsey, [https\://www\.mckinsey.com/\~/media/mckinsey/business%20functions/people%20and%20organizational%20performance/our%20insights/the%20state%20of%20organizations/2026/the-state-of-organizations-2026.pdf](https://www.mckinsey.com/~/media/mckinsey/business%20functions/people%20and%20organizational%20performance/our%20insights/the%20state%20of%20organizations/2026/the-state-of-organizations-2026.pdf)  
> 81. AI Skills Gap Consulting \| Close Gaps in 90 Days \| CloudMotiv, [https\://cloudmotiv.ai/blog/ai-skills-gap-consulting](https://cloudmotiv.ai/blog/ai-skills-gap-consulting)