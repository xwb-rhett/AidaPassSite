// Editorial content: source links are official destinations, checked 2026-11-21.
// Illustrations are AidaPass concept art, not photographs of the linked products.
export const art = {
  cockpit: '/assets/products/mecha_cockpit_bay_schematic_1794982546308.jpg',
  core: '/assets/products/mecha_hardware_core_module_1794982547888.jpg',
  orbit: '/assets/products/mecha_orbital_telemetry_deck_1794982547280.jpg',
  keyboard: '/assets/products/gear_geek_mech_keyboard_1794928344364.jpg',
  cube: '/assets/products/gear_desktop_compute_cube_1794928343240.jpg',
  pet: '/assets/products/gear_petti_desk_companion_1794928344002.jpg',
};
export type Dispatch = {id:string; tag:string; title:string; intro:string; image:string; paragraphs:string[]; source?:string; sourceLabel?:string; next:string; nextLabel:string; author?:string; createdAt?:string; prompt?:string; published?:boolean};
export const signals: Dispatch[] = [
  {id:'agent-on-your-desk',tag:'新鲜科技',title:'Agent 走进桌面：把灵感变成可执行的项目',intro:'从对话窗口到项目工作台，先认识工具，再决定要不要把它放进日常。',image:art.orbit,paragraphs:['OpenCode 将编程 Agent 带到桌面与终端。对喜欢自己做工具的玩家来说，它提供了从想法到代码的另一种入口。这里关注的是工作方式，不把自动生成等同于成品质量。','第一次尝试可以从一个独立的小项目开始：例如整理自己的装备清单，或制作桌面信息屏。先备份文件，再检查每一项修改，避免让自动操作触及重要资料。','客户端、模型服务和运行设备是不同环节。下载客户端不等于已经拥有模型额度，选择前应分别查看系统要求、服务条款与费用。'],source:'https://opencode.ai/',sourceLabel:'OpenCode 官方产品与下载',next:'/compute#opencode',nextLabel:'到能量仓查看 OpenCode'},
  {id:'keyboard-as-expression',tag:'品牌发现',title:'一张桌面的个性，可以从一把键盘开始',intro:'布局、手感、配色与可定制性，是认识机械键盘品牌的四个入口。',image:art.keyboard,paragraphs:['Keychron 的官方产品目录涵盖不同配列、连接方式和定制方向。与其只看外观，不如先确认自己是否需要数字区、方向键和多设备切换。','想换键帽、轴体或调整键位，需要逐款核对支持范围。热插拔、磁轴、机械轴与软件映射并非所有型号通用。','品牌发现不是本站实测背书。下单前请在品牌页面核对型号、配件、发货地区和售后条件，再决定它是否适合自己的桌面。'],source:'https://www.keychron.com/',sourceLabel:'Keychron 官方产品目录',next:'/gear/mechanical-keyboard',nextLabel:'查看键盘选购要点'},
  {id:'small-board-big-ideas',tag:'装备观察',title:'小型开发板，把桌面变成你的实验场',intro:'信息屏、交互装置、个人小工具：从一个能完成的玩法开始。',image:art.core,paragraphs:['Raspberry Pi 5 是可用于个人项目的单板计算机。购买前需要同时考虑电源、散热、存储与外壳，而不只是主板本身。','对桌面玩家，一个天气或日程信息屏可以成为起点。先确定显示方式和数据来源，再查阅官方文档确认接口与供电要求。','不要把开发板等同于高性能 AI 工作站。模型运行能力取决于硬件和模型条件，需要云端模型时可以另外配置 API 服务。'],source:'https://www.raspberrypi.com/products/raspberry-pi-5/',sourceLabel:'Raspberry Pi 5 官方介绍与购买入口',next:'/literacy/mint-tin-cyberdeck',nextLabel:'看看铁盒电脑项目'},
];
export const playbooks: Dispatch[] = [
  {
    id: 'ai-desk-list', tag: 'AI 工作流', title: '用 AI 整理一份桌面装备清单',
    intro: '把零散笔记变成一张能核对的表。先整理现有设备，再判断还缺什么。',
    image: art.cockpit,
    paragraphs: [
      '第一步，准备一段不含个人信息的笔记。试试把“显示器用 HDMI，笔记本有两个 USB-C 口，键盘用蓝牙，鼠标接收器是 USB-A”当作输入。',
      '第二步，把下方指令和笔记一起交给桌面 AI 客户端。让它标出缺失的信息，别急着让它列购物清单。',
      '第三步，对着实物或说明书逐行确认。比如仅凭 USB-C 的接口外形无法确定视频输出能力，这一格应标记为待确认。补齐后再决定是否需要转接器。'
    ],
    prompt: '请把下面的设备笔记整理成表格，列出设备、连接方式、占用接口、待确认项。每行附上笔记中的原句。未提及的参数写“待确认”，不要推断兼容性。最后列出我需要核对的三个问题。\n设备笔记：',
    next: '/compute#cherry-studio', nextLabel: '看看桌面 AI 客户端'
  },
  {id:'mint-tin-cyberdeck',tag:'玩家故事',title:'把一台 Cyberdeck 装进薄荷糖铁盒',intro:'玩家 Mason 的微型电脑项目，让旧物、手工键盘与单板计算机相遇。',image:art.core,paragraphs:['Raspberry Pi 官方博客在 2026 年 8 月介绍了 Exercising Ingenuity 的 Mason 制作的微型 Cyberdeck。他把 Raspberry Pi Zero、小屏幕与自制键盘组合进一只 Altoids 铁盒。','这个项目的趣味来自空间限制：支架经过多次调整，屏幕也需要解决软件兼容问题。它展示了玩家如何围绕自己的审美和使用方式重新组织设备，而不只是购买一套现成配置。','本文为官方报道的简要导读。完整制作过程与真实作品请看原文；涉及焊接、电池和供电的部分应具备相应经验后再尝试。'],source:'https://www.raspberrypi.com/news/curiously-minty-raspberry-pi-zero-cyberdeck/',sourceLabel:'阅读 Raspberry Pi 官方玩家报道',next:'/gear/maker-computer',nextLabel:'发现开发板与桌面装置'},
  {id:'desk-loadout',tag:'极客玩法',title:'把桌面整备成一座个人驾驶舱',intro:'留出操作区、收好线材，再用一件喜欢的装备建立视觉重心。',image:art.cockpit,paragraphs:['先画出屏幕、键盘、鼠标和手臂的活动区域。把每天使用的设备放在容易触及的位置，装饰放到视线两侧，让桌面既好看也能长时间使用。','用白、灰或蓝作为大面积底色，红黄只留给少量键帽、线材或小摆件。选择一个视觉主角，比堆满所有发光设备更容易形成个人风格。','最后检查插座负载、线材弯折和设备通风。先调整已有装备，再决定是否需要购买新的支架、键盘或扩展设备。'],next:'/gear',nextLabel:'寻找桌面装备'},
  {id:'keyboard-remix',tag:'改造手记',title:'键盘换装，从可逆的小改造开始',intro:'一组键帽、一套键位、一点自己的颜色。',image:art.keyboard,paragraphs:['先查清键盘配列、键帽尺寸与轴体接口，拍照记录原始键位。用兼容的拔键器操作，避免直接拉扯轴体和稳定器。','从方向键或功能区换色开始，确认手感与高度后再扩大范围。键帽高度不同会改变打字体验，外观相近也不代表适配。','改造前确认保修条件。不熟悉焊接、供电或电池结构时，不拆改电路。记录每次改动，保留原件，方便恢复和比较。'],next:'/gear/mechanical-keyboard',nextLabel:'查看键盘选购方向'},
  {id:'nomad-kit',tag:'玩家视角',title:'数字游民的随身清单：少带一点，多用一点',intro:'围绕一次真实出行，整理自己的移动工作站。',image:art.cube,paragraphs:['先列出这次出行要完成的事情：写作、设计、会议还是代码。根据任务挑设备，而不是把桌面上的所有东西都装进包里。','核对充电器功率、线缆规格、转换接口与离线文件。带一套经过测试的组合，通常比临时增加多个陌生配件更可靠。','给网络不稳定留一个备选方案：重要资料离线可用，云端工具提前确认登录与服务地区。本文是编辑玩法建议，不是虚构的玩家采访或使用见证。'],next:'/compute#energy-tools',nextLabel:'为移动工作站补给工具'},
];
export const equipment = [
  {id:'mechanical-keyboard',tag:'桌面表达',name:'机械键盘与定制配件',intro:'从布局、手感到配色，找到自己的输入节奏。',image:art.keyboard,brand:'Keychron',url:'https://www.keychron.com/',checks:['确认配列与桌面空间','核对轴体、键帽和系统兼容性','查看具体型号的发货与售后'],related:'/literacy/keyboard-remix'},
  {id:'maker-computer',tag:'动手创造',name:'开发板与桌面装置',intro:'把一个小想法，做成桌面上能运行的东西。',image:art.cube,brand:'Raspberry Pi 5',url:'https://www.raspberrypi.com/products/raspberry-pi-5/',checks:['一并规划电源、散热与存储','确认显示与外设接口','先选玩法，再选硬件配置'],related:'/news/small-board-big-ideas'},
];
export const supplies = [
  {name:'阿里云百炼',type:'模型 API',text:'为支持对应接口的客户端与应用接入模型服务。开通、计费与额度在阿里云账户中管理。',url:'https://www.aliyun.com/product/bailian',cta:'到官方查看开通与价格'},
  {name:'阿里云 GPU 云服务器',type:'GPU 算力',text:'适合需要自行部署运行环境的项目。选择地域、规格与计费方式，确认库存和总费用后购买。',url:'https://www.aliyun.com/product/egs',cta:'到官方选型与购买'},
];
export const tools = [
  {id:'opencode',summary:'想写个小工具，让 AI 帮你改代码。',name:'OpenCode',type:'编程 Agent',text:'面向代码项目的 Agent 工具。下载后按官方指引配置模型，并逐项检查它对项目的修改。',url:'https://opencode.ai/'},
  {id:'cherry-studio',summary:'在桌面上接入不同的模型服务。',name:'Cherry Studio',type:'AI 客户端',text:'将模型服务接入桌面工作流。系统支持、接入方式与可用功能以官方版本说明为准。',url:'https://cherryai.com/download'},
  {id:'ollama',summary:'在本机运行模型，先核对内存需求。',name:'Ollama',type:'模型运行工具',text:'探索本地模型运行。先核对设备内存与模型要求；本地运行和云端服务的条件不同。',url:'https://ollama.com/download'},
];
