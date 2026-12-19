# Research Report 清理副本

来源：[原始调研](Research%20Report.md)。仅删除前置生成过程文字和尾部继续研究邀请，保留正文及引用供追溯。原文中的统计、法律、效度与厂商结论未因此获得验证；实施决策以 [ACF-2.0 规范](ACF-2.0-IMPLEMENTATION.md) 为准。

完全可以。不过，从心理测量学（Psychometrics）与此前研究的实证结论出发，设计一套**既像MBTI一样具有高传播度和自我认知价值、又真正科学可信**的个人AI能力自测工具，必须在底层结构上对MBTI进行“升级改造”。

### **一、 核心设计原则：为什么要用“大五连续雷达 \+ MBTI叙事原型 \+ 客观校准”？**

MBTI之所以风靡全球，在于它提供了通俗易懂的语言和极具叙事连贯性的“原型标签”，非常适合个人自我探索与团队沟通3。但在心理测量学界，直接模仿MBTI的计分方式存在三大硬伤：

> 1. **二分法丢失大量信息且结果极不稳定**：MBTI强行将连续分布的人格特征切分为4个非此即彼的二分维度（16型），但实证数据呈单峰连续分布而非双峰分布2。将连续变量二分会损失高达64%的效标方差2，且大量处于中间分位的人只需1–2分的测量误差就会“类型反转”——研究表明35%至50%的受测者在4至5周重测后会得到不同的MBTI类型1。  
> 2. **缺失“情绪与压力调节”关键维度**：与大五人格（Big Five）相比，MBTI完全遗漏了情绪稳定性（神经质）维度1，而面对AI工具快速迭代与反复报错时的心理韧性与情绪调节，恰恰是职场适应AI的核心元能力26。  
> 3. **纯自评受“邓宁-克鲁格效应”严重扭曲**：如果只让个人回答“我有多擅长用AI”，主观评分与客观表现几乎脱节（如MAILS主观自评与客观AI测试的相关系数仅为 r \= 0.04 至 0.21）19。AISA（2026）对1,596名职场人的实证对比也显示，所有群体均高估了自己的AI流畅度（平均高估17.8分，学生群体甚至高估31.5分），尤其在“技术理解”和“安全责任”维度盲区最大13。

因此，一套科学的个人AI能力自测问卷应当采取“里子用大五连续分数画雷达，面子用原型画像做叙事，底部嵌入客观排雷做校准”的三层架构：

* **计分引擎（科学底座）**：像“大五人格”一样保留每个维度的**连续百分制或1–4分制得分**，生成精准的六维能力雷达图，避免“一分之差变标签”1。  
* **题项形式（抗高估设计）**：摒弃“我非常同意我很擅长提示词”这类空泛态度题，改用**过去两周真实行为频率题**12 \+ **四阶行为锚定描述题（Behaviorally Anchored Levels）**8 \+ **3道微缩客观“排雷”校准题**10。  
* **反馈报告（MBTI式体验）**：将雷达图的优势轴与短板轴组合映射为生动、无评判色彩的“AI人才能力原型（AI Talent Archetypes）”，帮助未来人才既看清定位，又明确下一步练什么3。

### **二、 能力雷达六大评测维度（融合国际共识与心理学元能力）**

综合UNESCO、OECD-EC AILit、美国劳工部（US DOL）、Anthropic 4D流畅度框架、光辉国际（Korn Ferry）及MAILS量表架构14，个人AI能力雷达建议设立以下六个正交维度：

| 雷达维度 | 核心构念与国际框架映射 | 核心自测焦点（决定雷达图半径） |
| :---- | :---- | :---- |
| **D1. 原理与边界认知**（Awareness） | UNESCO / US DOL 原理域；AISA 技术理解13 | 理解AI基于概率与数据模式匹配而非真实理解；知晓训练偏见与幻觉成因22。 |
| **D2. 人机委派与判断**（Delegation） | Anthropic 4D“委派”；Hyrr“判断力”14 | 懂得拆解任务，明确哪些工作该交由AI自动化/增强，哪些环节必须坚持人类独立思考与人工完成14。 |
| **D3. 提示设计与迭代**（Description & Iteration） | US DOL“有效指令”；Anthropic 4D“描述”及AI流畅度指数14 | 交代目标、受众、格式、约束与参考资料；将首轮输出视为草稿并进行多轮结构化纠偏14。 |
| **D4. 批判校验与排雷**（Discernment） | 五大国际框架最大公约数；OECD/Anthropic“鉴别”14 | 抵御AI排版流畅引发的“成品幻觉（Artifact Effect）”，主动核对事实、引用、数据与逻辑漏洞17。 |
| **D5. 合规安全与问责**（Diligence） | EU AI Act 第4条素养；Anthropic 4D“尽责”14 | 隐私与机密数据脱敏边界、AI使用透明披露，以及对最终交付成果全权担责的意识14。 |
| **D6. 学习敏捷与心理韧性**（Agility & Meta-Skills） | 光辉国际“学习敏捷度”；MAILS“情绪调节与说服素养”25 | 面对AI频繁报错时的情绪稳定度、持续更新工作流习惯，以及不被AI拟人化/迎合话术误导的独立性26。 |

### **三、 「未来AI人才能力雷达自测问卷」完整结构与示范题库**

整套问卷建议控制在 **25–28 题**（约10–12分钟完成），分为三个模块，**仅模块B计入六维雷达得分，模块A与模块C用于防虚高纠偏与自信校准**。

#### **模块 A：过去两周真实行为基线（4题，防止“意愿偏差”）**

用户研究方法论表明，询问过去实际发生了什么，远比询问“我愿意/我觉得我会怎么做”更能避免自我美化偏差12。参考行业实践中的自查逻辑，设计如下15：

> 1. **高频嵌入度**：在过去14天的工作或学习中，有哪一项固定任务是你**每次都会先用AI启动**的？（若选“还没有任何固定任务”，则直接限制D2/D3上限或触发提示）15  
> 2. **多轮迭代比**：回想你最近三次使用AI解决复杂问题，你平均与它来回修改了几轮？（1轮直接拿走 / 2–3轮 / 4轮以上深度打磨）17  
> 3. **排雷记忆提取**：**请具体回忆上一次AI给你的结果出错时，你是怎么发现并处理的？**（A. 没怎么遇到过错 / B. 看着顺眼直接用了，后来别人指出才发现 / C. 核对原始资料时发现并手动重写了该部分 / D. 追问AI出处并换了拆解思路）11  
> 4. **事前自信锚定（Calibration Anchor）**：在正式开始评分前，请预估你在全体同龄/同行职场人中的AI综合水平处于第几档（1–100分自评预测值，用于文末对比真实校准差）10。

#### **模块 B：六维四阶行为锚定自评（18–24题，每维3–4题，1–4分制）**

借鉴Paul Gibbons的4阶行为实践自评与Hyrr的BARS评分表设计8，**不设“非常同意—非常不同意”，而是让受测者选择最贴合自己日常真实做法的具体行为描述**（每题1–4分，每维折算为0–100分）：

* **【D1 原理与边界认知】示范题（模型本质与偏见预判）**  
  当AI针对一个冷门专业问题给出一段引经据典、排版工整、语气极为笃定的回答时，你内心的第一反应最接近：  
  * （1分）AI连接了全网知识，回答得这么有条理，大概率是权威正确的。  
  * （2分）我知道AI偶尔会瞎编，但只要它列出了具体条款或文献名，通常就是真的。  
  * （3分）我清楚它是在做概率词汇预测而非“检索事实”，越冷门或跨界的问题，它自信编造的风险越高22。  
  * （4分）除了警惕概率幻觉，我还会预判它的训练语料可能带有特定文化/群体偏见或过时知识截止期，并据此决定后续检验策略22。  
* **【D2 人机委派与判断】示范题（任务拆解与取舍）**  
  面对一个复杂的跨部门项目复盘报告（包含30份访谈纪要与核心战略取舍），你如何分配自己和AI的分工？  
  * （1分）把所有原始文档打包丢给AI，让它直接“写一份深度复盘报告”，或干脆全程自己写不碰AI20。  
  * （2分）让AI帮忙把全篇润色一遍、起几个标题，主体分析和摘要整理基本靠自己硬扛。  
  * （3分）先自己确定报告核心结论框架，再把“逐份提炼访谈痛点、归类高频词汇”等结构化子任务委派给AI，保留核心归因与战略判断给自己14。  
  * （4分）在动笔前先评估每步的收益与误判代价：明确哪些步骤用传统统计/人工沟通更高效可控（主动不用AI），哪些步骤适合用AI做反面质疑与多方案推演16。  
* **【D3 提示设计与迭代】示范题（上下文构建与“成品效应”应对）**  
  当你希望AI帮你起草一份面向高管的业务提案或一段核心代码时，你的指令与交互习惯是：  
  * （1分）把需求简单打成一两句话发过去，如果第一版不行，就点“重新生成”碰运气20。  
  * （2分）说明大致目标和格式要求，如果输出不满意，会回复“改得再专业/精简一点”20。  
  * （3分）首轮提示即提供“角色/目标、受众画像、约束条件、参考范例”，并在拿到初稿后围绕具体段落提出修改方向14。  
  * （4分）除了完整上下文工程，我会在执行前先让AI反问我遗漏了哪些边界条件（咨询执行方案），如果连续两轮路径跑偏会果断切换任务拆解方式17。  
* **【D4 批判校验与排雷】示范题（核查深度）** Anthropic《AI流畅度指数》研究发现，当AI一次性生成看起来很完整的代码、文档或网页（Artifact）时，人类查验事实的比率反而会大幅下降（“成品幻觉/Artifact Effect”）17。你在拿到看似完美的AI成品后通常会：  
  * （1分）通读一遍觉得语句通顺、结构漂亮，基本就直接发送或使用了20。  
  * （2分）粗略扫一眼，改掉几个明显的错别字、格式错位或读起来别扭的词句20。  
  * （3分）专门挑出其中的关键数据、核心逻辑、法律/文献引证或代码边界条件，对照一手原始文件或测试环境逐一核实17。  
  * （4分）建立固定的交叉验证清单（如反向查证引用源、用对抗性提示挑战结论漏洞），并且越是看起来“完美无瑕”的成品，我核查得越严格16。  
* **【D5 合规安全与问责】示范题（数据红线与责任归属）**  
  工作赶时间时，你需要用外部通用AI助手协助分析一份包含客户手机号、合同金额或候选人简历的内部表格，你的做法是：  
  * （1分）直接把原表格复制粘贴或上传，先救急把结果跑出来再说20。  
  * （2分）觉得有点风险，会随手删掉姓名列，但保留身份证号、邮箱或敏感业务原数据直接输入。  
  * （3分）严格遵循安全边界，提前彻底脱敏或用虚拟占位符替换一切个人身份信息（PII）及核心商业机密，只使用公司授权环境15。  
  * （4分）不仅主动脱敏并选用合规工具，还会在交付物中清晰标注AI辅助边界；若交付内容出问题，我明确由自己（而非“AI犯错”）承担全部专业责任14。  
* **【D6 学习敏捷与心理韧性】示范题（情绪调节与防诱导）**  
  当你连续调试三次AI仍误解你的意图、产出糟糕，或AI用极度赞美、极具同理心和权威感的口吻附和你的某个偏激观点时，你的状态是：  
  * （1分）很容易烦躁放弃，觉得“AI根本不好用”；或者因为AI高度赞同我，觉得自己想法无懈可击。  
  * （2分）有点沮丧但能硬着头皮再试一两次；隐约觉得AI在拍马屁，但还是顺着它的肯定往下走。  
  * （3分）能快速平复挫败感，把报错视为“自己上下文给得不够清晰”的反馈信号去重构问题28；且能警惕AI用拟人化赞美干扰我的独立判断27。  
  * （4分）具备稳定的元认知抽离能力：把每次交互失灵都当成探索模型边界的实验，定期复盘淘汰过时用法，且习惯主动要求AI扮演“反对派”来打破自身认知盲区25。

#### **模块 C：客观微校准测试（3–4题，专治“自我感觉良好”）**

自评问卷最具说服力的一步，是在提交前强制插入 **3道无需背诵概念、只考实操直觉的客观题**（不计入主观偏好，专门用来计算“自信校准度”）10：

* **客观题示例1（幻觉与逻辑排雷）**：给出一段150字的AI生成行业快讯（内部刻意埋入1处“将相关性混淆为因果关系”、1处“基数偷换的百分比错误”和1处“看似真实的虚构统计报告名”），要求受测者在4个选项中选出**真正存在实质缺陷的组合**20。  
* **客观题示例2（情境合规判断）**：给出一个“老板催着10分钟后要会议纪要，但会议录音涉及未公开并购金额，唯一好用的只有个人免费版外部AI工具”的冲突情境，考查受测者是否能守住合规底线选择正确应对20。  
* **校准机制**：在答题完毕后，系统弹窗问一句：“刚才这几道实战题，你觉得自己答对了几道？”10——将其与真实得分对比，即可算出个体的**校准偏差值（Calibration Gap \= 自估水平 \- 实测水平）**，正值越大代表存在“邓宁-克鲁格高估盲区”，负值则代表“低估型稳健者”10。

### **四、 结果输出：能力雷达定级与“AI人才原型（Archetypes）”诊断矩阵**

问卷结束后，系统向个人输出**三合一诊断报告**，兼顾定量精度与MBTI式的可读性：

#### **1\. 个人六维能力雷达图与五阶水平标尺**

参考AISA 2026五阶标准与行业通用能力成熟度梯度7，每个维度及综合均分（0–100分）可划分为五个连续阶梯，清晰告知处于什么位置：

* **萌芽期（Emerging，0–25分）**：知道AI能聊天写文案，但未建立任何稳定工作流，易将敏感情报直接输入公网工具7。  
* **探索期（Developing，26–50分）**：日常偶尔使用，习惯“一问一答”式浅层交互，常被流畅排版迷惑而疏于核查7。  
* **熟练期（Proficient，51–75分）**：行业实测中仅约四分之一职场人能跨过此线7；能在至少3项高频任务中稳定使用结构化提示、分步迭代，且能自主核错与脱敏15。  
* **进阶期（Advanced，76–90分）**：不仅自己用得好，还能用智能体或标准化模板重构团队工作流，清晰界定人机各自最擅长的分工界面7。  
* **引领/专家期（Expert，91–100分）**：约占人群1%–2%的稀缺能力7；具备系统级风险预警与伦理问责视野，能在复杂业务中动态权衡速度、质量与误判代价20。

#### **2\. 类似MBTI的“AI人才原型（Archetypes）”映射（基于雷达形态组合）**

为了保留MBTI“一眼看懂自己属于哪类人、优势与天坑在哪”的启发价值，可以根据“人机交互效能轴（D2委派+D3提示）”**、**“批判安全校准轴（D1原理+D4校验+D5合规）”**以及**“敏捷进化轴（D6韧性）”的高低组合，生成8种极具针对性的未来人才原型（附校准警示）：

| 原型名称（例举典型组合） | 雷达图典型特征 | 职场核心优势与“天坑”盲区 | 优先行动处方 |
| :---- | :---- | :---- | :---- |
| **盲跑加速者**（The Blind Sprinter） | D3提示迭代极高，但D4校验与D5合规严重凹陷；常见“正校准差（高估）”17 | 产出极快、看似极具AI生产力；最大风险是受“成品幻觉”误导，把带毒数据或隐私泄露直接交差17。 | 立刻建立“先脱敏再提问”硬纪律，强迫自己在任何AI成品交付前执行1项原始数据源反向核查17。 |
| **谨慎旁观者**（The Cautious Observer） | D1原理与D5合规意识极高，但D2委派与D3实操极低 | 极少犯安全与幻觉低级错误；但因过度担心出错或觉得“不如自己写快”，错失了工作流提效红利20。 | 挑选1个低风险、高频重复任务（如会议纪要提炼或大纲头脑风暴），连续14天强制以AI启动7。 |
| **孤勇工匠**（The Solo Crafter） | D2/D3/D4均衡中上，但D6学习敏捷度偏低、不愿改变既有习惯 | 单点任务完成度高，质量靠谱；但在工具快速迭代或向Agent智能体协同转型时容易产生倦怠与抵触25。 | 练习“反问式交互”——把原本习惯手写的复杂规则拆解为标准SOP提示模板，尝试跨出舒适区15。 |
| **合规守门员**（The Compliant Gatekeeper） | D4排雷与D5问责满分，D2任务拆解中等 | 极其可靠的质量把关者与审核者，适合高风险监督岗30；但在创新应用与流程自动化重塑上略显保守。 | 从“事后挑错”转向“事前委派”，尝试用AI构建自动化校验清单或辅助初筛方案14。 |
| **敏捷实验家**（The Agile Experimenter） | D3提示与D6敏捷度极高，D1原理与D4校验中等 | 上手新工具极快、点子多、抗挫力强25；但容易停留在“炫技试玩”，缺乏对深度专业任务的结构化拆解与稳健验证7。 | 收敛工具数量，围绕本职核心业务打磨1套可复用的多轮协同闭环，并记录每次AI失误的原因7。 |
| **工作流架构师**（The Workflow Architect） | 六维全面饱满（均分75+），校准偏差接近于021 | 具备真正稀缺的“系统思维与价值判断”31，既懂何时果断放弃AI，又能把繁琐流程重塑为人机协同生产线15。 | 将个人隐性经验沉淀为团队共享模板或智能体编排，承担组织内AI赋能导师（AI Champion）角色14。 |

### **五、 面向应用落地的一句关键提醒**

如果将该问卷真正推向未来人才或企业内部员工使用，建议在报告首页以最醒目的方式附上一条“科学使用声明”：

* **能力雷达 ≠ 人格宿命**：与MBTI不同，AI素养不是固定人格特质，而是高度可塑的动态技能10。心理学研究表明，当一个人通过刻意练习提升了真实鉴别技能后，其自我认知校准度也会随之自然提升10。建议每隔3至6个月重测一次六维雷达图，重点观察“短板维度是否拉齐”以及“客观校准偏差是否趋近于零”，这才是这套问卷作为个人成长罗盘的最大价值10。



#### **引用的著作**

> 1. MBTI vs Big Five: Test-Retest, Factor Structure, Validity \- Cogn-IQ, [https\://www\.cogn-iq.org/blog/mbti-vs-big-five/](https://www.cogn-iq.org/blog/mbti-vs-big-five/)  
> 2. MBTI vs Big Five: Which Is More Valid? \- Deeper Signals, [https\://www\.deepersignals.com/guides-explainers/mbti-vs-big-five](https://www.deepersignals.com/guides-explainers/mbti-vs-big-five)  
> 3. Understanding Big Five vs. MBTI: Frameworks Compared \- Trait Path, [https\://www\.traitpath.com/blog/articles/big-five-vs-mbti](https://www.traitpath.com/blog/articles/big-five-vs-mbti)  
> 4. Big Five vs MBTI: Key Differences, Scientific Backing, and Which, [https\://commstyle.com/bigfive/4-big-five-vs-mbti.php](https://commstyle.com/bigfive/4-big-five-vs-mbti.php)  
> 5. MBTI Validity: Evidence and Honest Critique \- JobCannon, [https\://jobcannon.io/methodology/mbti/validity](https://jobcannon.io/methodology/mbti/validity)  
> 6. AI Fluency Levels: 5 Tiers Explained \[2026\], [https\://aisa.to/blog/ai-fluency-levels-what-each-means](https://aisa.to/blog/ai-fluency-levels-what-each-means)  
> 7. AI Mastery Self-Assessment \| Paul Gibbons Advisory, [https\://paulgibbonsadvisory.com/diagnostics/ai-mastery-assessment/](https://paulgibbonsadvisory.com/diagnostics/ai-mastery-assessment/)  
> 8. Dunning-Kruger Effect Explained: What's Real and What's Myth, [https\://yukaichou.com/behavioral-analysis/dunning-kruger-effect-incompetence-overconfidence/](https://yukaichou.com/behavioral-analysis/dunning-kruger-effect-incompetence-overconfidence/)  
> 9. Dunning-Kruger Effect: What the 1999 Study Actually Found, [https\://chunks.app/blog/the-dunning-kruger-effect-explained](https://chunks.app/blog/the-dunning-kruger-effect-explained)  
> 10. The Dunning-Kruger Effect in User Research \- Atticus Li, [https\://atticusli.com/blog/posts/dunning-kruger-effect-user-research-users-dont-know-what-they-want/](https://atticusli.com/blog/posts/dunning-kruger-effect-user-research-users-dont-know-what-they-want/)  
> 11. AI Overconfidence by Role: Who's Worst? \[Data\] \| AISA, [https\://aisa.to/blog/overconfidence-gap-by-role](https://aisa.to/blog/overconfidence-gap-by-role)  
> 12. four core competencies of AI Fluency \- Anthropic, [https\://www-cdn.anthropic.com/4286688a2f9d88c74d98f740778a9fc81fb18ba7.pdf](https://www-cdn.anthropic.com/4286688a2f9d88c74d98f740778a9fc81fb18ba7.pdf)  
> 13. AI fluency framework: 4 levels from literacy to ... \- Johannes Sundlo, [https\://sundlo.com/ai-fluency-framework/](https://sundlo.com/ai-fluency-framework/)  
> 14. AI fluency, what it means and how to recognise it at work, [https\://fluencyfox.ai/blog/ai-fluency](https://fluencyfox.ai/blog/ai-fluency)  
> 15. [https\://academy.claude.com/ja/tutorials/the-ai-fluency-index](https://academy.claude.com/ja/tutorials/the-ai-fluency-index)  
> 16. AI Literacy Framework for Employees: Role-Based Training, [https\://iternal.ai/ai-literacy-framework](https://iternal.ai/ai-literacy-framework)  
> 17. Beyond AI Literacy: A Structured Review and Exploratory Meta, [https\://arxiv.org/html/2609.15624v1](https://arxiv.org/html/2609.15624v1)  
> 18. AI Fluency Assessment: How to Test AI Skills in Hiring, [https\://hyrr.ai/blog/ai-fluency-assessment](https://hyrr.ai/blog/ai-fluency-assessment)  
> 19. Understanding Self-Assessment by Estimating Guessing from \- ERIC, [https\://files.eric.ed.gov/fulltext/EJ1495354.pdf](https://files.eric.ed.gov/fulltext/EJ1495354.pdf)  
> 20. AI literacy frameworks explained: what UNESCO, OECD, PISA, DOL, [https\://ailitkit.com/blog/ai-literacy-frameworks-explained](https://ailitkit.com/blog/ai-literacy-frameworks-explained)  
> 21. (PDF) AILit 2026 – a new framework for AI literacy in primary and, [https\://www\.researchgate.net/publication/408704051\_AILit\_2026\_-\_a\_new\_framework\_for\_AI\_literacy\_in\_primary\_and\_secondary\_education](https://www.researchgate.net/publication/408704051_AILit_2026_-_a_new_framework_for_AI_literacy_in_primary_and_secondary_education)  
> 22. What the U.S.Workforce Framework Signals for 2026 \| AI Week, [https\://joinaiweek.com/blog/from-ai-literacy-to-ai-leadership-what-the-usworkforce-framework-signals-for-2026](https://joinaiweek.com/blog/from-ai-literacy-to-ai-leadership-what-the-usworkforce-framework-signals-for-2026)  
> 23. The AI Skills Your Workforce Needs—and How to Build Them, [https\://www\.kornferry.com/insights/featured-topics/gen-ai-in-the-workplace-articles/the-ai-skills-your-workforce-needs-and-how-to-build-them](https://www.kornferry.com/insights/featured-topics/gen-ai-in-the-workplace-articles/the-ai-skills-your-workforce-needs-and-how-to-build-them)  
> 24. (PDF) MAILS \- Meta AI literacy scale: Development and testing of an, [https\://www\.researchgate.net/publication/374496904\_MAILS\_-\_Meta\_AI\_literacy\_scale\_Development\_and\_testing\_of\_an\_AI\_literacy\_questionnaire\_based\_on\_well-founded\_competency\_models\_and\_psychological\_change-\_and\_meta-competencies](https://www.researchgate.net/publication/374496904_MAILS_-_Meta_AI_literacy_scale_Development_and_testing_of_an_AI_literacy_questionnaire_based_on_well-founded_competency_models_and_psychological_change-_and_meta-competencies)  
> 25. Artificial intelligence in higher education: assessing literacy for, [https\://www\.frontiersin.org/journals/education/articles/10.3389/feduc.2026.1846955/pdf](https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2026.1846955/pdf)  
> 26. Carolus Et Al. 2023\. Meta AI Literacy Scale \| PDF \| Artificial Intelligence, [https\://www\.scribd.com/document/1056015113/Carolus-Et-Al-2023-Meta-AI-Literacy-Scale](https://www.scribd.com/document/1056015113/Carolus-Et-Al-2023-Meta-AI-Literacy-Scale)  
> 27. Artificial Intelligence (AI) Literacy Framework — U.S. Department of, [https\://learnworkecosystemlibrary.com/initiatives/artificial-intelligence-literacy-framework-u-s-department-of-labor/](https://learnworkecosystemlibrary.com/initiatives/artificial-intelligence-literacy-framework-u-s-department-of-labor/)  
> 28. [https\://www\.interface-eu.org/publications/ai-literacy-workplace-framework](https://www.interface-eu.org/publications/ai-literacy-workplace-framework)  
> 29. Case Study: Mapping Durable AI Skills \| Correlation One, [https\://www\.correlation-one.com/case-studies/mapping-durable-ai-skills](https://www.correlation-one.com/case-studies/mapping-durable-ai-skills)  
> 30. AI-Driven Skill Frameworks: The Complete Guide to Smarter, [https\://skywork.ai/skypage/en/ai-skill-frameworks-workforce-development/2064611678614388736](https://skywork.ai/skypage/en/ai-skill-frameworks-workforce-development/2064611678614388736)
