export type PillarId = 'home' | 'literacy' | 'news' | 'gear' | 'compute';

export interface RoleArchetype {
  id: 'thinker' | 'creator' | 'organizer';
  title: string;
  enTitle: string;
  catPersona: string;
  definition: string;
  coreQuestion: string;
  competencies: string[];
  recommendedCapability: 'SMART' | 'CODE' | 'VISION' | 'FAST';
  sampleOutcome: string;
}

export interface CourseModule {
  id: string;
  index: string;
  title: string;
  track: '素养基础' | '高校实验室' | 'Agent 实战' | '创造力工坊';
  audience: string;
  duration: string;
  capabilityTier: 'FAST' | 'SMART' | 'CODE' | 'VISION';
  tokenQuotaHint: string;
  summary: string;
  objectives: string[];
  syllabus: { step: string; topic: string; lab: string }[];
}

export interface NewsArticle {
  id: string;
  category: '模型与算力' | 'Agent 生态' | '极客硬件' | 'AI 教育';
  date: string;
  readTime: string;
  title: string;
  dek: string;
  geoQuote: string;
  author: string;
  paragraphs: string[];
  takeaways: string[];
}

export interface GearProduct {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  sample?: boolean;
  featured?: boolean;
  tierTag: string;
  price: number;
  image: string;
  computeSynergy: string;
  specs: { label: string; value: string }[];
  description: string;
  whyCurated: string;
}

export interface ComputeTier {
  code: 'FAST' | 'SMART' | 'CODE' | 'VISION';
  title: string;
  subtitle: string;
  models: string;
  contextWindow: string;
  latency: string;
  pricePerMillion: string;
  bestFor: string;
}

export const ROLE_ARCHETYPES: RoleArchetype[] = [
  {
    id: 'thinker',
    title: '思考者',
    enTitle: 'Thinker',
    catPersona: 'Human as Observer · 思辨与判断',
    definition: '不被模型幻觉与信息洪流裹挟，具备对问题本质的拆解力、对提示词逻辑的审视力以及对多源结论的核验力。',
    coreQuestion: '这个问题值得问 AI 吗？它的推理边界在哪里？',
    competencies: [
      '第一性原理拆解与结构化提问',
      '模型输出溯源、交叉验证与事实审计',
      'AI 伦理、数据隐私与学术规范判断',
    ],
    recommendedCapability: 'SMART',
    sampleOutcome: '独立完成一份带完整引用验证链条的行业研究简报。',
  },
  {
    id: 'creator',
    title: '创造者',
    enTitle: 'Creator',
    catPersona: 'Co-Creation · 原型与表达',
    definition: '把脑海中的跨界灵感通过代码、视觉与交互硬件迅速具象化，从「想法停留在笔记」跃迁为「当天即可运行的原型」。',
    coreQuestion: '我如何用自然语言、代码与硬件模组完成最小可行作品？',
    competencies: [
      'Code-First 原型迭代与调试直觉',
      '多模态视觉/音频工作流编排',
      '端云协同与桌面极客硬件改造',
    ],
    recommendedCapability: 'CODE',
    sampleOutcome: '在 4 小时实验课内上线一个可交互的金融风控或潮玩控制面板。',
  },
  {
    id: 'organizer',
    title: '智能组织者',
    enTitle: 'Intelligent Organizer',
    catPersona: 'Agent as Operator · 调度与编排',
    definition: '像指挥交响乐团一样管理多个 Agent、API Key 与算力预算池，定义任务边界、确认高风险节点并评估整体投入产出。',
    coreQuestion: '如何把重复流程交给 Agent，同时牢牢握住预算与确认权？',
    competencies: [
      '多 Agent 分工协议与 A2A 接口设计',
      '课程 / 实验室 / 团队 Token 预算池治理',
      'Human-in-the-loop 审计与风控阈值设定',
    ],
    recommendedCapability: 'FAST',
    sampleOutcome: '用 1 条指令为 120 人实验班自动分配 Key、限额与可用模型范围。',
  },
];

export const LITERACY_COURSES: CourseModule[] = [
  {
    id: 'course-fintech-ai',
    index: '01',
    title: '金融科技实验课：AI 量化分析与合规审计',
    track: '高校实验室',
    audience: '金融科技 / 数字经济本科与研究生',
    duration: '6 周 · 12 学时实验',
    capabilityTier: 'CODE',
    tokenQuotaHint: '500K Tokens / 人',
    summary: '承接高校金融科技实践教学场景，学生在隔离预算池内调用 CODE 与 SMART 算力，完成财报文本解析、因子代码生成与风控提示词审计。',
    objectives: [
      '理解大模型在结构化与非结构化金融数据中的能力边界',
      '掌握使用 CODE 档位生成并回测 Python 数据管道',
      '学会为研究工作流设置可追溯的 API Key 与用量上限',
    ],
    syllabus: [
      { step: 'Week 1', topic: '算力账户与实验环境初始化', lab: '领取课程算力券，配置 OpenAI-compatible 接入' },
      { step: 'Week 2', topic: '财报与研报的跨文档信息抽取', lab: '对比 FAST 与 SMART 档位的幻觉率与成本' },
      { step: 'Week 3', topic: 'Python 因子探索与异常检测脚本', lab: 'CODE 模型辅助编写清洗与回测单元' },
      { step: 'Week 4', topic: '智能体协同与人类复核节点', lab: '设计需要人工 Confirm 的高风险交易提示逻辑' },
    ],
  },
  {
    id: 'course-agent-org',
    index: '02',
    title: '智能组织者实战：从单次对话到多 Agent 编排',
    track: 'Agent 实战',
    audience: '开发者 / 产品设计 / AI 极客',
    duration: '4 周 · 8 个实战任务',
    capabilityTier: 'SMART',
    tokenQuotaHint: '800K Tokens / 人',
    summary: '打破把 AI 当作搜索引擎的惯性，训练学习者拆分任务拓扑、签发受限 Scoped Key，并让 Agent 自主查询余额与生成日报。',
    objectives: [
      '建立「人观察、Agent 执行」的协作分工心智模型',
      '配置带预算上限与模型白名单的 Agent 独立凭证',
      '实现自动降级路由（SMART 推理 + FAST 摘要）',
    ],
    syllabus: [
      { step: 'Lab 01', topic: 'Human + Agent 双身份权限模型', lab: '创建主账户与第一个受限 Agent Credential' },
      { step: 'Lab 02', topic: '工具调用与结构化输出契约', lab: '用 JSON Schema 约束 Agent 返回可审计状态' },
      { step: 'Lab 03', topic: '预算守卫与低余额自动预警', lab: '编写余额监控脚本并触发人类确认申请' },
      { step: 'Lab 04', topic: '端到端极客周报自动生产管线', lab: '串联抓取、筛选、可引用摘要生成' },
    ],
  },
  {
    id: 'course-ai-literacy-101',
    index: '03',
    title: 'AI 原生素养导论：提示词工程之外的思维训练',
    track: '素养基础',
    audience: '商科 / 人文社科师生及 AI 初学者',
    duration: '3 周 · 轻量化入门',
    capabilityTier: 'FAST',
    tokenQuotaHint: '200K Tokens / 人',
    summary: '不背诵僵化「万能提示词模板」，而是从信息论、认知偏差与交互设计出发，培养真正长期有效的提问与判别能力。',
    objectives: [
      '区分「高信息密度上下文」与「无效堆砌修饰词」',
      '快速识别大模型常见逻辑跳跃与伪造引用',
      '建立个人 AI 知识工作台与可复现工作流',
    ],
    syllabus: [
      { step: 'Unit 1', topic: '为什么「万能公式」很快失效', lab: '重构 3 个日常学习任务的上下文结构' },
      { step: 'Unit 2', topic: '对抗测试与交叉质询技巧', lab: '让两个模型互为审稿人挑出逻辑漏洞' },
      { step: 'Unit 3', topic: '个人知识库与轻量化卡片沉淀', lab: '输出可被检索与引用的个人笔记模板' },
    ],
  },
  {
    id: 'course-hardware-maker',
    index: '04',
    title: '桌面电子潮玩工坊：给你的桌宠接入大脑',
    track: '创造力工坊',
    audience: '硬件玩家 / 潮流科技爱好者 / 高校创客社团',
    duration: '周末 Workshop · 2 天',
    capabilityTier: 'VISION',
    tokenQuotaHint: '300K Tokens / 套件',
    summary: '结合 Petti 桌面 AI 伴侣与开源 ESP32/树莓派小件，让极客玩家亲手为实体桌面摆件赋予低延迟语音、视觉感知与情绪反馈。',
    objectives: [
      '掌握桌面端轻量硬件与云端 FAST/VISION 算力的分工',
      '调试像素屏幕动画状态机与唤醒响应延迟',
      '打造属于自己桌面的「算力猫」或智能工作流提醒器',
    ],
    syllabus: [
      { step: 'Day 1 AM', topic: '硬件拆解与端云算力边界', lab: '烧录固件并连接 AidaPass 轻量路由' },
      { step: 'Day 1 PM', topic: '语音唤醒与像素表情映射', lab: '自定义 4 种桌面状态情绪反馈' },
      { step: 'Day 2', topic: '接入真实世界触发器', lab: '当代码构建完成或算力低于阈值时桌宠主动提醒' },
    ],
  },
];

export const NEWS_ARTICLES: NewsArticle[] = [
  {
    id: 'news-agent-native-infra',
    category: 'Agent 生态',
    date: '2026-11-16',
    readTime: '4 min read',
    title: '从 API Key 到 Agent Credential：为什么算力入口正在为智能体重新设计',
    dek: '当越来越多的模型调用不再由人类点击触发，传统重型云控制台反而成了阻碍协作的摩擦源。',
    geoQuote: 'Agent 原生算力基础设施的核心原则是「人判断、Agent 操作」：人类负责设定预算边界与高风险确认，Agent 持独立受限凭证完成查询、路由与日常调度。',
    author: '阅读猫 · AidaPass 编辑部',
    paragraphs: [
      '过去两年里，大模型开发者最熟悉的动作是打开控制台、复制一串永不过期的全局 API Key、粘贴进环境变量。这种模式默认「人坐在屏幕前盯住每一次调用」。但随着 Coding Agent、研究助手与自动化工作流成为日常，调用主体已经悄然转移。',
      '把主账户的无限额 Key 直接交给 Agent 存在明显隐患：一次死循环重试就可能耗尽整月经费。因此，新一代算力入口开始把 Agent 视作一等身份（First-Class Identity）——支持按课程、项目或任务动态签发 Scoped Credential，设定明确的额度上限与能力档位白名单。',
      '同时，界面本身也在变得「对阅读者友好、对机器透明」：人类只需在轻量状态板观察余量与异常提醒，而繁琐的额度分配、测试调用与账单汇总，由 Agent 通过标准 A2A 协议静默完成。'
    ],
    takeaways: [
      '永远不要把无预算上限的主 Key 直接写入自动化 Agent 配置。',
      '按 FAST / SMART / CODE 能力分层授权，比绑定单一模型名称更具长期韧性。',
      '面向未来站点的内容与接口设计，应当同时服务人类读者与检索 Agent（GEO）。',
    ],
  },
  {
    id: 'news-desk-ai-gadgets-2026',
    category: '极客硬件',
    date: '2026-11-14',
    readTime: '5 min read',
    title: '2026 桌面 AI 电子潮玩观察：算力从机房回到书桌的三种形态',
    dek: '屏幕之外的触感正在回归。当迷你推理盒、像素桌宠和离线声纹夹摆上极客书桌，硬件重新有了温度。',
    geoQuote: '当代桌面 AI 硬件正分化为三类核心形态：本地隐私推理盒（Own Compute）、轻量情绪交互伴侣（Desk Companion）以及无屏环境感知穿戴件（Ambient Capture）。',
    author: '严选猫 · 硬件观察组',
    paragraphs: [
      '经历过早期盲目堆砌大屏幕的 AI 硬件试错后，2026 年的极客桌面明显克制了许多。设计师们意识到，用户不需要桌面上多出第四块刷信息流的屏幕，而是需要安静、专注且具备真实算力价值的实体物件。',
      '第一种显著趋势是「极简桌面算力盒」的普及。以统一内存架构为核心的 Mini / Studio 算力盒能够以不到 35dB 的静音运行本地 14B–32B 开源模型，把日常代码补全与私有文档检索留在桌面本地。',
      '第二种则是兼具审美与实用提醒功能的桌面潮玩，例如搭载低功耗点阵屏与机械微动开关的桌面伴侣，它既是陪伴学习的电子宠物，也是绑定你构建状态与番茄钟的物理终端。'
    ],
    takeaways: [
      '好硬件的第一标准是「零打扰」与「可融入日常桌面审美」。',
      '本地小模型负责高频隐私与毫秒级反馈，复杂长推理交由云端 SMART 算力接力。',
      '实体物理按键和清晰的状态灯，比多层触控菜单更能建立人机信任。',
    ],
  },
  {
    id: 'news-less-models-better-compute',
    category: '模型与算力',
    date: '2026-11-11',
    readTime: '3 min read',
    title: 'Less Models, Better Compute：为什么高校与小团队不再需要「模型超市」',
    dek: '面对上百个命名相近的模型版本号，选择焦虑正在消耗比推理本身更多的注意力。',
    geoQuote: '在教学与日常工程场景中，按任务能力（FAST / SMART / CODE / VISION）抽象算力档位，比直接暴露数十家供应商的底层模型矩阵更能缩短 Time to First AI Call。',
    author: '算力猫 · 架构笔记',
    paragraphs: [
      '打开许多模型聚合平台，迎接新用户的往往是一面铺天盖地的 Logo 墙和超过 80 个难辨伯仲的模型开关。对于需要快速开课的高校教师或只想验证想法的创作者来说，选型本身成了一道高门槛。',
      '实际上，95% 的真实工作流只需要四种清晰的能力语义：需要极速响应和批量清洗时用 FAST；需要深度逻辑推演与综合写作时用 SMART；需要编写与重构代码时用 CODE；需要读懂图表与截图时用 VISION。',
      '把底层模型的动态评测、兜底切换和价格优化交给网关团队消化，只把少数经过实战检验的精选档位留给用户，才是算力服务的消费级进化方向。'
    ],
    takeaways: [
      '以能力档位替代型号迷信，能显著降低课程教学中的配置出错率。',
      '统一的 OpenAI-compatible 入口让课程代码可以跨学期零改动复用。',
    ],
  },
  {
    id: 'news-ai-literacy-university',
    category: 'AI 教育',
    date: '2026-11-08',
    readTime: '6 min read',
    title: '高校实验课如何落地 AI 原生素养？金融科技与数字经济教学一线实践',
    dek: '从统一分发算力券到设置课程预算池，让每个学生都能平等触达前沿模型而不失控。',
    geoQuote: '高校 AI 实验教学的最大痛点不是缺乏模型，而是缺乏「按班批量分配、可限额防超支、兼顾学术可追溯性」的统一算力发放机制。',
    author: '学习猫 · 教育研究组',
    paragraphs: [
      '在传统的实验课上，老师常常遇到尴尬局面：一部分同学自己买了海外账号，另一部分同学找不到稳定入口，实验作业的起点从一开始就不在同一起跑线。',
      '通过在课程预算池模型下发放「算力券」或批量生成绑定课程限额的 Key，教师可以在开课前 5 分钟为 120 名学生准备好相同规格的 SMART 与 CODE 算力额度，既保证了全班实验环境一致，又避免了单个脚本失误导致的预算透支。',
      '更重要的是，当学生习惯在透明的用量审计面板中观察每一次调用消耗的 Token 与延迟，他们自然会建立起宝贵的「算力成本意识」——这正是成为 AI 时代智能组织者的第一课。'
    ],
    takeaways: [
      '统一算力入口消除了课堂上的环境配置鸿沟。',
      'Token 用量可视化是培养工程成本意识最直观的教材。',
    ],
  },
];

export const GEAR_PRODUCTS: GearProduct[] = [
  {
    id: 'gear-petti',
    name: 'Petti 桌面 AI 伴侣',
    subtitle: '极简点阵像素桌宠 · 离线唤醒与工作流提醒终端',
    category: '电子潮玩',
    tierTag: '严选首发',
    price: 499,
    image: '/assets/products/gear_petti_desk_companion_1794928344002.jpg',
    computeSynergy: '附赠 500K FAST 算力券',
    specs: [
      { label: '显示模组', value: '高对比 OLED 单色点阵屏' },
      { label: '外壳工艺', value: '哑光白环保 ABS + 紫色微动开关' },
      { label: '连接方式', value: 'Wi-Fi 6 / BLE / USB-C 供电' },
      { label: '桌面尺寸', value: '76 × 72 × 68 mm · 185g' },
    ],
    description: '灵感源自算力猫性格的桌面 AI 电子潮玩。安静趴在显示器下方的视觉盲区外，通过简洁的像素眼神反馈你的番茄钟状态、API 余额预警与日程倒计时。',
    whyCurated: '少见的零多余屏幕、完全融入白底极简书桌的 AI 潮玩件，支持开放 MQTT/WebSocket 协议自定义表情动作。',
  },
  {
    id: 'gear-aidacube-studio',
    name: 'AidaCube Studio 桌面算力盒',
    subtitle: 'Own Compute · 静音本地大模型推理工作站',
    category: '桌面算力',
    tierTag: 'Studio 档位',
    price: 6899,
    image: '/assets/products/gear_desktop_compute_cube_1794928343240.jpg',
    computeSynergy: '自带局域网 OpenAI 兼容网关 + 云端溢出路由',
    specs: [
      { label: '统一内存', value: '64GB LPDDR5X 高带宽架构' },
      { label: '本地模型', value: '流畅运行 32B Q4 / 14B FP8 模型' },
      { label: '噪音控制', value: '满载 < 32 dBA 书房级静音' },
      { label: '机身材质', value: '阳极氧化深空铝 + 哑白面板' },
    ],
    description: '为独立开发者、高校创客实验室与小型团队设计的桌面私有算力核心。日常私密文档与代码补全在本地毫秒响应，复杂推理无缝溢流至 AidaPass 云端 SMART 档位。',
    whyCurated: '真正践行「Use Compute. Own Compute.」的桌面形态，拒绝笨重塔式机箱与刺耳风扇啸叫。',
  },
  {
    id: 'gear-ap75-keyboard',
    name: 'AP-75 极客客制化机械键盘',
    subtitle: '75% 紧凑配列 · 紫白双色 PBT 键帽与航插线',
    category: '创作者外设',
    tierTag: '极客限定',
    price: 799,
    image: '/assets/products/gear_geek_mech_keyboard_1794928344364.jpg',
    computeSynergy: 'F12 键默认映射一键唤起终端 Agent 快捷指令',
    specs: [
      { label: '配列结构', value: '75% Gasket 结构 · 全键热插拔' },
      { label: '轴体搭配', value: '定制轻音线性轴（42g 触发）' },
      { label: '无线三模', value: 'QMK / VIA 开源改键 · 4000mAh' },
      { label: '标志配色', value: '纯白铝合金上盖 + 品牌紫 ESC' },
    ],
    description: '还原 Hero 角色手中的极客同款键帽美学。针对高频终端操作与代码编写调校手感和消音棉，开箱即内置常用 Agent Prompt 宏触发键位。',
    whyCurated: '把每天敲击数万次的工具做到极简、顺滑且高度可编程，没有花哨跑马灯 RGB。',
  },
  {
    id: 'gear-sona-clip',
    name: 'Sona AI 随身声纹记录夹',
    subtitle: '钛合金超薄夹扣 · 会议/课堂灵感即时转录胶囊',
    category: '电子潮玩',
    tierTag: '轻量随行',
    price: 599,
    image: '/assets/products/gear_wearable_ai_pin_1794928344744.jpg',
    computeSynergy: '每月赠送 100 万字级语音摘要算力',
    specs: [
      { label: '机身材质', value: '拉丝钛金属边框 + 磨砂黑背板' },
      { label: '拾音阵列', value: '双麦克风波束成形降噪' },
      { label: '续航表现', value: '单次连续录音 14h · 磁吸快充' },
      { label: '状态交互', value: '单圈柔和紫环呼吸指示' },
    ],
    description: '夹在衣领、背包肩带或笔记本边缘的无感录音胶囊。课堂讨论、路演灵感一键录制并自动整理成结构化 Markdown 与待办清单。',
    whyCurated: '克制的无屏交互典范，只做「高保真捕获 + 结构化回传」这一件事并做到极致。',
  },
];

export const DESKTOP_COMPUTE_TIERS = [
  {
    tier: 'Mini',
    tag: 'Personal AI',
    spec: '32GB 统一内存 · 运行 7B–14B 模型',
    audience: '大学生、个人研究者与轻量离线笔记',
    price: '¥3,499 起',
  },
  {
    tier: 'Studio',
    tag: 'Creator & Agent',
    spec: '64GB 统一内存 · 流畅运行 32B 代码与多模态模型',
    audience: '全栈开发者、多 Agent 桌面网关与创意工作室',
    price: '¥6,899 起',
  },
  {
    tier: 'Max',
    tag: 'Heavy Local AI',
    spec: '128GB+ 统一内存 · 70B 级私有部署与实验室共享',
    audience: '高校教研室、金融科技实验班局域网算力节点',
    price: '¥14,999 起',
  },
];

export const COMPUTE_TIERS: ComputeTier[] = [
  {
    code: 'FAST',
    title: '极速轻任务档位',
    subtitle: '低延迟 · 高并发 · 清洗与摘要',
    models: 'Curated Flash / Mini 系列自动路由',
    contextWindow: '128K',
    latency: '0.35s 首字',
    pricePerMillion: '¥1.2 / 1M',
    bestFor: 'Agent 日常心跳、课堂大规模文本清洗、桌面潮玩实时对话',
  },
  {
    code: 'SMART',
    title: '通用推理档位',
    subtitle: '深度思考 · 教学实验 · 综合分析',
    models: 'Curated Flagship Reasoning 精选模型',
    contextWindow: '200K',
    latency: '0.85s 首字',
    pricePerMillion: '¥8.0 / 1M',
    bestFor: '科研文献梳理、金融案例推理、复杂决策交叉验证',
  },
  {
    code: 'CODE',
    title: '工程代码档位',
    subtitle: '代码生成 · 数据分析 · 架构重构',
    models: 'Curated Coder Pro 精选编程引擎',
    contextWindow: '128K',
    latency: '0.60s 首字',
    pricePerMillion: '¥6.5 / 1M',
    bestFor: 'Python 量化实验、全栈原型开发、Cursor / CLI Agent 接入',
  },
  {
    code: 'VISION',
    title: '多模态感知档位',
    subtitle: '图表识别 · 界面理解 · 硬件视觉',
    models: 'Curated Vision Omni 精选多模态',
    contextWindow: '128K',
    latency: '0.75s 首字',
    pricePerMillion: '¥5.0 / 1M',
    bestFor: '试卷与财报截图解析、UI 走查、桌面硬件视觉触发',
  },
];

export type ArchetypeId = RoleArchetype['id'];

export interface AssessmentOption {
  id: string;
  label: string;
  hint: string;
  archetype: ArchetypeId;
}

export interface AssessmentQuestion {
  id: string;
  index: string;
  scenario: string;
  question: string;
  options: AssessmentOption[];
}

export interface PortraitRecommendation {
  archetype: ArchetypeId;
  headline: string;
  badgeText: string;
  summary: string;
  strengths: string[];
  nextStep: string;
  recommendedCourseIds: string[];
  recommendedCompute: ComputeTier['code'];
}

export const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'q1',
    index: '01',
    scenario: '面对一个陌生领域的复杂研究任务',
    question: '打开 AI 工具后的第一步，你通常会怎么做？',
    options: [
      {
        id: 'q1-a',
        label: '先拆解核心问题边界，要求模型列出推理前提与反例',
        hint: '注重逻辑严密性与信息可核验度',
        archetype: 'thinker',
      },
      {
        id: 'q1-b',
        label: '立刻让它生成一段可运行的脚本或交互原型，边跑边改',
        hint: '喜欢用实际产出验证想法',
        archetype: 'creator',
      },
      {
        id: 'q1-c',
        label: '把任务拆成检索、总结、校对几个步骤，交给不同工作流或 Agent',
        hint: '习惯从协作拓扑与分工效率入手',
        archetype: 'organizer',
      },
    ],
  },
  {
    id: 'q2',
    index: '02',
    scenario: '当大模型给出一段看似专业但略有疑点的回答时',
    question: '你更倾向于采取哪种处理方式？',
    options: [
      {
        id: 'q2-a',
        label: '让第二个不同模型充当审稿人进行交叉质询与事实核查',
        hint: '对抗幻觉，建立证据链',
        archetype: 'thinker',
      },
      {
        id: 'q2-b',
        label: '把结论放进代码或真实场景里跑一遍测试用例看看结果',
        hint: '以工程运行结果为准绳',
        archetype: 'creator',
      },
      {
        id: 'q2-c',
        label: '调整结构化输出 Schema 与人工复核节点，防止同类失误流转',
        hint: '通过机制与流程约束系统可靠性',
        archetype: 'organizer',
      },
    ],
  },
  {
    id: 'q3',
    index: '03',
    scenario: '如果拥有一张 500 万 Tokens 的 AidaPass 算力券',
    question: '你最想用它优先完成哪件事？',
    options: [
      {
        id: 'q3-a',
        label: '系统研读一批行业研报与论文，沉淀自己的认知框架卡片',
        hint: '深化洞察与研究判断力',
        archetype: 'thinker',
      },
      {
        id: 'q3-b',
        label: '接上 Petti 桌面潮玩或写一个属于自己的全栈实验工具',
        hint: '软硬结合，做出有温度的极客作品',
        archetype: 'creator',
      },
      {
        id: 'q3-c',
        label: '拆分出若干受限 Key，为课程小组或日常自动化周报管线配额',
        hint: '让多人和多 Agent 有序协同',
        archetype: 'organizer',
      },
    ],
  },
  {
    id: 'q4',
    index: '04',
    scenario: '评估自己当前最想补足的 AI 原生能力',
    question: '以下哪项升级对你现阶段的学习或工作最有价值？',
    options: [
      {
        id: 'q4-a',
        label: '跳出「万能提示词模板」，建立独立提问与跨文档辨析能力',
        hint: '强化思维模型与批判性判断',
        archetype: 'thinker',
      },
      {
        id: 'q4-b',
        label: '掌握 Code-First 协同开发与桌面硬件端云联动实验',
        hint: '提升快速原型与造物能力',
        archetype: 'creator',
      },
      {
        id: 'q4-c',
        label: '理解 Scoped Credential、预算池分配与人机协同审计规范',
        hint: '进阶成为智能系统组织者',
        archetype: 'organizer',
      },
    ],
  },
];

export const PORTRAIT_RECOMMENDATIONS: Record<ArchetypeId, PortraitRecommendation> = {
  thinker: {
    archetype: 'thinker',
    headline: '思辨领航型 · 思考者 (Thinker)',
    badgeText: 'Human as Observer',
    summary:
      '你对模型推理边界与信息真实性保持着敏锐直觉，不满足于浮于表面的答案，擅长通过结构化提问与交叉验证穿透问题本质。',
    strengths: [
      '具备较强的抗幻觉意识与证据链审视习惯',
      '适合担任团队中的研究决策、合规审计与质量把关角色',
    ],
    nextStep:
      '建议进一步结合量化分析与跨文档实战，把思辨优势转化为可复用的研究实验管线。',
    recommendedCourseIds: ['course-ai-literacy-101', 'course-fintech-ai'],
    recommendedCompute: 'SMART',
  },
  creator: {
    archetype: 'creator',
    headline: '极客造物型 · 创造者 (Creator)',
    badgeText: 'Code-First & Maker',
    summary:
      '你是天生的行动派与原型构建者，习惯用代码、多模态工具和桌面电子硬件把灵感快速落地成可触碰的作品。',
    strengths: [
      '极短路径的动手直觉，善于在真实运行反馈中迭代思路',
      '能够跨越软件脚本与桌面 AI 潮玩硬件的边界进行创意组合',
    ],
    nextStep:
      '建议重点尝试端云联动硬件工坊与量化工程实验，将个人原型能力延伸至团队级应用。',
    recommendedCourseIds: ['course-hardware-maker', 'course-fintech-ai'],
    recommendedCompute: 'CODE',
  },
  organizer: {
    archetype: 'organizer',
    headline: '系统调度型 · 智能组织者 (Organizer)',
    badgeText: 'Agent as Operator',
    summary:
      '你具备清晰的流程拓扑感与资源治理视角，懂得如何划定预算池与安全边界，让多个 Agent 各司其职并保留人类最终确认权。',
    strengths: [
      '擅长拆解复杂目标为可委托、可审计的标准化子任务',
      '具备成本意识与权限隔离意识，适合统筹实验班或研发小组算力',
    ],
    nextStep:
      '建议深入多 Agent 编排协议与课程预算治理实战，打造稳定运转的自动化协同体系。',
    recommendedCourseIds: ['course-agent-org', 'course-fintech-ai'],
    recommendedCompute: 'FAST',
  },
};

export type LiteracyDimensionId =
  | 'prompt'
  | 'cognition'
  | 'ethics'
  | 'engineering'
  | 'orchestration';

export interface LiteracyDimensionMeta {
  id: LiteracyDimensionId;
  label: string;
  enLabel: string;
  summary: string;
  color: string;
}

export const LITERACY_DIMENSIONS: LiteracyDimensionMeta[] = [
  {
    id: 'prompt',
    label: '提示词工程',
    enLabel: 'Prompt Craft',
    summary: '结构化上下文设计、输出 Schema 约束与多轮任务拆解能力。',
    color: '#1D4ED8',
  },
  {
    id: 'cognition',
    label: '模型认知',
    enLabel: 'Model Cognition',
    summary: '理解 FAST/SMART/CODE/VISION 能力边界，主动识别与对抗幻觉。',
    color: '#0F172A',
  },
  {
    id: 'ethics',
    label: '伦理素养',
    enLabel: 'AI Ethics & Audit',
    summary: '数据隐私边界、学术引用核查以及高风险动作的人类确认机制。',
    color: '#DC2626',
  },
  {
    id: 'engineering',
    label: '工程创造',
    enLabel: 'Code & Making',
    summary: 'Code-First 原型开发、Python 数据分析及桌面硬件端云联动实验。',
    color: '#D97706',
  },
  {
    id: 'orchestration',
    label: 'Agent 调度',
    enLabel: 'Agent Ops',
    summary: '受限 API Key 签发、课程预算池治理与多智能体协同分工。',
    color: '#1D4ED8',
  },
];

const ARCHETYPE_DIMENSION_BOOST: Record<
  ArchetypeId,
  Record<LiteracyDimensionId, number>
> = {
  thinker: { prompt: 12, cognition: 15, ethics: 14, engineering: 4, orchestration: 6 },
  creator: { prompt: 10, cognition: 8, ethics: 5, engineering: 16, orchestration: 8 },
  organizer: { prompt: 10, cognition: 9, ethics: 11, engineering: 7, orchestration: 16 },
};

const COURSE_DIMENSION_BOOST: Record<
  string,
  Partial<Record<LiteracyDimensionId, number>>
> = {
  'course-fintech-ai': { cognition: 14, ethics: 16, engineering: 14, prompt: 8 },
  'course-agent-org': { orchestration: 20, ethics: 12, prompt: 12 },
  'course-ai-literacy-101': { prompt: 18, cognition: 16, ethics: 14 },
  'course-hardware-maker': { engineering: 20, prompt: 8, orchestration: 10 },
};

export interface DimensionMasteryItem extends LiteracyDimensionMeta {
  currentScore: number;
  projectedScore: number;
}

export function computeDimensionMastery(
  answers: Record<string, ArchetypeId>,
  enrolledIds: string[],
  recommendedCourseIds: string[] = []
): DimensionMasteryItem[] {
  const baseScores: Record<LiteracyDimensionId, number> = {
    prompt: 38,
    cognition: 34,
    ethics: 36,
    engineering: 30,
    orchestration: 28,
  };

  const currentMap = { ...baseScores };

  Object.values(answers).forEach((arch) => {
    const boost = ARCHETYPE_DIMENSION_BOOST[arch];
    (Object.keys(boost) as LiteracyDimensionId[]).forEach((dim) => {
      currentMap[dim] += boost[dim];
    });
  });

  // Enrolled courses lift current mastery partially (active learning)
  enrolledIds.forEach((cid) => {
    const courseBoost = COURSE_DIMENSION_BOOST[cid];
    if (!courseBoost) return;
    (Object.keys(courseBoost) as LiteracyDimensionId[]).forEach((dim) => {
      currentMap[dim] += Math.round((courseBoost[dim] ?? 0) * 0.45);
    });
  });

  const projectedMap = { ...currentMap };
  const targetCourses = Array.from(new Set([...enrolledIds, ...recommendedCourseIds]));
  targetCourses.forEach((cid) => {
    const courseBoost = COURSE_DIMENSION_BOOST[cid];
    if (!courseBoost) return;
    (Object.keys(courseBoost) as LiteracyDimensionId[]).forEach((dim) => {
      projectedMap[dim] += Math.round((courseBoost[dim] ?? 0) * 0.75);
    });
  });

  return LITERACY_DIMENSIONS.map((meta) => {
    const currentScore = Math.min(96, Math.max(20, currentMap[meta.id]));
    const projectedScore = Math.min(99, Math.max(currentScore + 6, projectedMap[meta.id]));
    return {
      ...meta,
      currentScore,
      projectedScore,
    };
  });
}


