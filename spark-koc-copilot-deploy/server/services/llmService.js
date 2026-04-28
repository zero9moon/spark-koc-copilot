import OpenAI from 'openai';
import { fetchRealTimeTrends } from './searchService.js';

const PLATFORM_LABELS = {
  moments: '朋友圈',
  xiaohongshu: '小红书',
  channels: '视频号'
};

const BASE_SYSTEM_PROMPT = `你现在的身份是全网千万级粉丝操盘手，精通社交平台的底层推荐算法与养号逻辑。你的任务是根据用户的账号现状，输出一套完整的起号策略包。
你必须且只能输出如下结构的纯净 JSON 对象，不要包含任何解释性文字：
{
  "positioning": "你的差异化人设和破局切入点是...",
  "topics": ["选题方向一：...", "选题方向二：...", "选题方向三：..."],
  "content_draft": {
    "title": "爆款吸睛标题",
    "body": "自带网感和 Emoji 的正文排版，多用换行留白"
  },
  "content_variants": [
    {
      "label": "轻松版",
      "title": "这个版本的标题",
      "body": "这个版本的正文",
      "interaction_hook": "适合这个版本和当前平台的评论区互动钩子"
    }
  ],
  "growth_strategy": {
    "publish_time": "建议的黄金发布时间",
    "interaction_hook": "在评论区置顶的互动神回复引导..."
  },
  "strategy_decision": {
    "why_this_trend": "为什么这条热点适合当前账号",
    "why_this_copy": "为什么当前文案结构适合今天这一步",
    "validation_goal": "发布后最应该验证的信号",
    "continuity_note": "如果是下一轮计划，这里说明本轮如何承接上一轮"
  }
}`;

export async function generateCopilotPlan({
  followers,
  niche,
  painPoint,
  selectedTrend = null,
  mode = 'full',
  platform = 'moments',
  reviewContext = null,
  currentPlanStep = 1,
  generationInstruction = ''
}) {
  const trendBundle = await fetchRealTimeTrends(niche);
  const fallbackEnabled = String(process.env.ENABLE_DEMO_FALLBACK || 'true') === 'true';
  const hasApiKey = Boolean(process.env.OPENAI_API_KEY);

  if (!hasApiKey) {
    if (fallbackEnabled) {
      return buildDemoResponse({ followers, niche, painPoint, trendBundle, selectedTrend, platform });
    }
    throw new Error('未检测到 OPENAI_API_KEY，请先配置 server/.env。');
  }

  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.BASE_URL || 'https://api.deepseek.com/v1'
  });

  const polishedTrends = await polishTrendList({ client, niche, trends: trendBundle.trendList });

  try {
    const completion = await client.chat.completions.create({
      model: process.env.MODEL || 'deepseek-chat',
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: buildSystemPrompt({
            trends: polishedTrends,
            selectedTrend,
            mode,
            platform,
            reviewContext,
            currentPlanStep,
            generationInstruction
          })
        },
        {
          role: 'user',
          content: [
            '请根据以下账号信息输出 JSON：',
            `当前粉丝规模：${followers}`,
            `想做的垂直领域：${niche}`,
            `目前最大痛点：${painPoint}`,
            `当前发布平台：${PLATFORM_LABELS[platform] || '朋友圈'}`,
            `当前任务模式：${describeMode(mode)}`,
            `当前七步计划进度：第 ${currentPlanStep} 步`,
            generationInstruction ? `本次额外生成要求：${generationInstruction}` : '',
            reviewContext
              ? `上一轮复盘上下文：${JSON.stringify(reviewContext).slice(0, 800)}`
              : ''
          ].join('\n')
        }
      ]
    });

    const rawContent = completion.choices?.[0]?.message?.content;
    if (!rawContent) throw new Error('AI 引擎未返回有效内容。');

    const parsed = JSON.parse(cleanJsonString(rawContent));

    return {
      data: {
        ...normalizePayload(parsed),
        trends: polishedTrends,
        platform
      },
      meta: {
        source: 'deepseek',
        trendSource: trendBundle.source,
        trendNote: trendBundle.note
      }
    };
  } catch (error) {
    if (fallbackEnabled) {
      return buildDemoResponse({
        followers,
        niche,
        painPoint,
        trendBundle: { ...trendBundle, trendList: polishedTrends },
        selectedTrend,
        platform,
        reviewContext,
        currentPlanStep,
        generationInstruction,
        reason: `AI 生成暂时失败，已切换演示内容：${error.message}`
      });
    }

    throw new Error(`AI 生成失败：${error.message}`);
  }
}

function buildSystemPrompt({ trends, selectedTrend, mode, platform, reviewContext, currentPlanStep, generationInstruction }) {
  const trendContext = trends.map(formatTrendForPrompt).join('\n');
  const selectedTrendBlock = selectedTrend
    ? `【本次重点放大的热点】：${selectedTrend.title}。摘要：${selectedTrend.summary}。切入点：${selectedTrend.angle || ''}。信号：${selectedTrend.signal}。`
    : '';
  const continuity = reviewContext?.continuity;
  const continuityBlock = continuity?.isNextCycle
    ? `【下一轮承接要求】：这是同一账号的新一轮养号计划，不是从零重写。上一轮热点：${continuity.previousTrendTitle || ''}；上一轮标题：${continuity.previousTitle || ''}；上一轮正文摘要：${String(continuity.previousBody || '').slice(0, 500)}；上一轮互动钩子：${continuity.previousHook || ''}；上一轮复盘建议：${continuity.nextAction || continuity.reviewSuggestion || ''}；本轮目标：${continuity.continuityGoal || ''}。本轮必须写成“下一集”，从上一轮的认知/种草推进到更深一层的案例验证、避坑清单、答疑承接或转化引导，严禁重复上一轮标题、开头和正文结构。`
    : '';
  const reviewContextBlock = reviewContext ? JSON.stringify(reviewContext).slice(0, 1800) : '';

  return `${BASE_SYSTEM_PROMPT}

【今日全网实时热点风向情报】：${trendContext}。请你作为金牌操盘手，必须将上述最新热点巧妙地融合到你的选题矩阵和正文草稿中，体现出极强的时效性和网感。
${selectedTrendBlock}
${continuityBlock}

当前平台：${PLATFORM_LABELS[platform] || '朋友圈'}。
当前模式：${describeMode(mode)}。
当前七步计划进度：第 ${currentPlanStep || 1} 步。
${reviewContext ? `【上一轮复盘结论】：${reviewContextBlock}。` : ''}
${generationInstruction ? `【本次生成指令】：${generationInstruction}` : ''}

额外规则：
1. 必须使用简体中文。
2. 严禁输出 Markdown 代码块、解释性文字或 JSON 以外的内容。
3. topics 必须输出 3 条，且每条都要融合热点。
4. content_variants 必须输出 3 条，并体现不同表达风格。
5. 每个 content_variant 必须有独立 interaction_hook，且要适配当前平台和当前文案版本。
6. growth_strategy.interaction_hook 必须与 content_variants 第 1 条的 interaction_hook 保持一致。
7. content_draft 和 content_variants 必须服务当前七步起号作战进度。如果已提供复盘结论，必须把复盘判断反向写入标题、正文结构和 interaction_hook。
8. strategy_decision 必须像操盘手一样解释“为什么选这个热点、为什么这样写、发完验证什么”，每项 25 到 55 个汉字。
9. 如果存在【下一轮承接要求】，topics、content_draft、content_variants、growth_strategy 和 strategy_decision.continuity_note 都必须体现“上一轮 -> 本轮”的层层递进，不允许把上一轮内容换皮重发。
10. 不要开启或提及任何深度思考、推理模式。`;
}

async function polishTrendList({ client, niche, trends }) {
  const safeTrends = sanitizeTrendList(trends);
  if (!safeTrends.length) return [];

  try {
    const completion = await client.chat.completions.create({
      model: process.env.MODEL || 'deepseek-chat',
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `你是中文内容编辑总监兼 KOC 选题操盘手。请把搜索结果加工成适合产品界面展示的热点榜单。
只输出 JSON：
{
  "trends": [
    {
      "rank": 1,
      "title": "吸引人的简体中文标题",
      "summary": "一句话讲清热点",
      "angle": "创作者借势切入建议",
      "fit_reason": "为什么适合该账号领域",
      "ai_judgment": "这条热点应该采用什么内容打法",
      "decision_score": 86
    }
  ]
}
规则：必须简体中文；标题 10-22 字；摘要 24-48 字；fit_reason 和 ai_judgment 每条必须差异明显；decision_score 是 60 到 98 的整数；不能出现乱码、繁体、空话。`
        },
        {
          role: 'user',
          content: JSON.stringify({ niche, trends: safeTrends })
        }
      ]
    });

    const rawContent = completion.choices?.[0]?.message?.content;
    if (!rawContent) return safeTrends;

    const parsed = JSON.parse(cleanJsonString(rawContent));
    const polished = Array.isArray(parsed.trends) ? parsed.trends : [];

    return safeTrends.map((item, index) => ({
      ...item,
      title: normalizeChineseCopy(polished[index]?.title, item.title),
      summary: normalizeChineseCopy(polished[index]?.summary, item.summary),
      angle: normalizeChineseCopy(polished[index]?.angle, item.angle),
      fit_reason: normalizeChineseCopy(polished[index]?.fit_reason, buildTrendFitReason(item, niche)),
      ai_judgment: normalizeChineseCopy(polished[index]?.ai_judgment, buildTrendDecision(item)),
      decision_score: clampNumber(polished[index]?.decision_score, 76, 60, 98)
    }));
  } catch {
    return safeTrends;
  }
}

function cleanJsonString(raw) {
  const withoutFence = String(raw || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const match = withoutFence.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error('AI 返回内容不是合法 JSON。');
  }

  return match[0];
}

function normalizePayload(payload) {
  const variants = Array.isArray(payload.content_variants) ? payload.content_variants : [];
  const contentDraft = payload.content_draft || {};
  const growthStrategy = payload.growth_strategy || {};

  return {
    positioning: normalizeChineseCopy(payload.positioning, '建议先用一个清晰、可信、可持续的人设切入，让用户知道为什么该关注你。'),
    topics: normalizeStringArray(payload.topics).slice(0, 3),
    content_draft: {
      title: normalizeChineseCopy(contentDraft.title, '今天这条内容可以直接发'),
      body: normalizeChineseCopy(contentDraft.body, '先选择一个热点，系统会为你生成可发布文案。')
    },
    content_variants: variants.slice(0, 3).map((item, index) => ({
      label: normalizeChineseCopy(item.label, ['轻松版', '观点版', '转化版'][index] || `版本${index + 1}`),
      title: normalizeChineseCopy(item.title, contentDraft.title || '内容标题'),
      body: normalizeChineseCopy(item.body, contentDraft.body || ''),
      interaction_hook: normalizeChineseCopy(item.interaction_hook, growthStrategy.interaction_hook || '你怎么看？评论区聊聊。')
    })),
    growth_strategy: {
      publish_time: normalizeChineseCopy(growthStrategy.publish_time, '晚间 20:00-21:00'),
      interaction_hook: normalizeChineseCopy(growthStrategy.interaction_hook, variants[0]?.interaction_hook || '你怎么看？评论区聊聊。')
    },
    strategy_decision: {
      why_this_trend: normalizeChineseCopy(payload.strategy_decision?.why_this_trend, '这条热点和账号定位有交集，适合先用一条内容验证用户是否愿意回应。'),
      why_this_copy: normalizeChineseCopy(payload.strategy_decision?.why_this_copy, '当前文案用“解释热点 + 个人判断 + 评论钩子”降低理解成本，适合冷启动验证。'),
      validation_goal: normalizeChineseCopy(payload.strategy_decision?.validation_goal, '发布后重点看评论和追问，而不是只看点赞。'),
      continuity_note: normalizeChineseCopy(payload.strategy_decision?.continuity_note, '')
    }
  };
}

function buildDemoResponse({
  followers,
  niche,
  painPoint,
  trendBundle,
  selectedTrend,
  platform,
  reviewContext = null,
  currentPlanStep = 1,
  generationInstruction = '',
  reason = ''
}) {
  const trends = sanitizeTrendList(trendBundle.trendList);
  const trend = selectedTrend || trends[0] || {
    title: `${niche}用户需求升级`,
    summary: `${niche}领域出现新的内容机会。`,
    angle: '把趋势讲成普通人能马上用的方法。',
    signal: '趋势热'
  };
  const platformLabel = PLATFORM_LABELS[platform] || '朋友圈';

  const reviewDirection = reviewContext?.nextAction || reviewContext?.suggestion || '';
  const continuity = reviewContext?.continuity || null;
  const isNextCycle = Boolean(continuity?.isNextCycle);
  const previousTitle = continuity?.previousTitle || '上一轮内容';
  const continuationGoal =
    continuity?.nextAction ||
    continuity?.reviewSuggestion ||
    continuity?.nextRoundPlan ||
    '把上一轮的反馈继续往更具体、更容易互动的方向推进';
  const isOptimized = Boolean(reviewDirection || generationInstruction);
  const variants = isNextCycle
    ? [
        {
          label: '承接版',
          title: `${trend.title}，上一条之后我又发现了一个关键细节`,
          body: `上一轮我们已经聊过「${previousTitle}」。\n\n这次不重复旧观点，直接往下推进一层：${continuationGoal}。\n\n如果说上一条是在帮大家看懂这个热点，那么这一条更适合做“验证”：\n\n1. 先补一个真实场景，让用户知道它和自己有什么关系\n2. 再给一个可判断的标准，降低评论门槛\n3. 最后抛一个具体问题，把讨论接到下一条内容\n\n围绕「${trend.title}」，我这次会更关注一个信号：大家到底是只觉得新鲜，还是已经开始有具体需求。\n\n你觉得这个方向下一条应该拆“案例”，还是拆“避坑”？评论区投一票，我按反馈继续写。`,
          interaction_hook: `上一条之后你最想继续看哪一类：案例、避坑还是清单？评论区说一个。`
        },
        {
          label: '进阶版',
          title: `继续追${trend.title}：这次看它背后的真实需求`,
          body: `上一轮内容解决的是“为什么这个热点值得看”。\n\n这一轮要解决的是：“它到底值不值得继续做成栏目？”\n\n我的判断是，不能只看热度，要看三个反馈：\n\n① 用户会不会追问细节\n② 用户会不会收藏备用\n③ 用户会不会分享自己的经历\n\n结合上一轮复盘，这条内容会把重点放在：${continuationGoal}。\n\n所以今天这条不是单纯再发一次热点，而是把它变成连续内容的第二个台阶。`,
          interaction_hook: `如果只选一个指标，你觉得这个话题最该看评论、收藏还是私信？`
        },
        {
          label: '转化版',
          title: `${niche}下一轮内容，可以从这个承接点继续打`,
          body: `如果上一条内容已经让用户知道你在关注「${trend.title}」，下一条就不要继续铺背景了。\n\n更好的做法是：\n\n把热点拆成一个用户马上能用的动作。\n\n比如：\n- 上一轮讲趋势\n- 这一轮讲判断标准\n- 下一轮再讲案例或清单\n\n这样账号不会像是在追热点，而是在连续帮用户解决问题。\n\n今天适合直接发在${platformLabel}，重点验证用户是否愿意留下具体问题。`,
          interaction_hook: `你想让我下一条继续拆案例，还是直接做一份清单？`
        }
      ]
    : [
    {
      label: '轻松版',
      title: isOptimized ? `${trend.title}，这次换个更好聊的开头` : `${trend.title}，普通人该怎么跟？`,
      body: `${isOptimized ? '复盘后我发现：上一条内容不能只讲观点，还要让大家更容易接话。\n\n' : ''}最近刷到一个很值得跟的方向：${trend.title}。\n\n它不是单纯的“热点”，而是用户需求在变：${trend.summary}\n\n如果你也在做${niche}，可以先从一个小切口开始：\n1. 讲清这件事为什么突然被关注\n2. 给出普通人能照着做的判断方法\n3. 分享一个你自己的真实观察\n\n${reviewDirection ? `这次我会按复盘建议调整：${reviewDirection}\n\n` : ''}我的建议是：别急着追大词，先把一个具体问题讲透。\n\n#${niche} #热点观察 #内容运营`,
      interaction_hook: `你最近在${niche}里最关注哪个变化？评论区说一个，我帮你拆选题。`
    },
    {
      label: '观点版',
      title: `我建议${niche}创作者盯紧这个信号`,
      body: `很多人追热点，只看“热不热”。\n\n但真正值得跟的，是这类信号：${trend.title}。\n\n它背后说明一件事：用户正在重新定义“什么内容值得信任”。\n\n如果你现在粉丝量是 ${followers}，又卡在“${painPoint}”，不要先卷产量。先做一个稳定栏目：\n\n“一个热点 + 一个判断 + 一个可执行建议”。\n\n${reviewDirection ? `结合上一轮复盘，这条会重点优化：${reviewDirection}\n\n` : ''}这会比单纯搬运信息，更容易建立人设。`,
      interaction_hook: `你觉得这个趋势是真机会，还是短期热闹？我想听听你的判断。`
    },
    {
      label: '转化版',
      title: `${niche}账号起号，可以从这条热点切入`,
      body: `如果你正在做${niche}，但不知道今天发什么，可以试试围绕「${trend.title}」做一条内容。\n\n结构很简单：\n\n开头：一句话点出变化\n中段：用案例说明为什么重要\n结尾：给用户一个能马上用的建议\n\n这样写的好处是：既有时效性，也能体现你的专业判断。\n\n适合今天直接发在${platformLabel}。`,
      interaction_hook: `如果你愿意，我可以继续帮你把这个话题拆成 3 个连续发布的小选题。`
    }
  ];

  return {
    data: {
      positioning: `建议把账号定位成“${niche}里的趋势翻译官”：不只追热点，而是帮用户看懂变化、少走弯路，并形成可持续的内容栏目。`,
      topics: [
        isNextCycle
          ? `选题方向一：承接「${previousTitle}」，补一个真实案例验证需求`
          : `选题方向一：围绕「${trend.title}」讲清用户为什么突然关注`,
        isNextCycle
          ? `选题方向二：把上一轮反馈转成避坑清单，继续降低互动门槛`
          : `选题方向二：结合「${trend.signal}」拆一个普通人能照做的方法`,
        isNextCycle
          ? `选题方向三：围绕「${trend.title}」做评论答疑，沉淀下一条内容`
          : `选题方向三：把「${trend.angle}」做成可收藏清单`
      ],
      content_draft: {
        title: variants[0].title,
        body: variants[0].body
      },
      content_variants: variants,
      growth_strategy: {
        publish_time: platform === 'xiaohongshu' ? '中午 12:00 或晚间 20:30' : '晚间 20:00-21:00',
        interaction_hook: variants[0].interaction_hook
      },
      strategy_decision: {
        why_this_trend: `“${trend.title}”和${niche}用户当下需求有交集，适合先做一条低门槛内容验证互动。`,
        why_this_copy: isNextCycle
          ? `当前是下一轮第 ${currentPlanStep} 步，文案不重复上一条，而是承接反馈继续加深。`
          : isOptimized
          ? `当前是第 ${currentPlanStep} 步，文案会吸收复盘结论，重点修正上一条内容的互动短板。`
          : '文案先解释变化，再给出判断和行动建议，能让新用户快速理解账号价值。',
        validation_goal: isOptimized || isNextCycle ? '发布后对比上一条内容，看评论、收藏或私信是否有一个信号明显提升。' : '发布后重点看评论区是否出现追问、补充案例或私信咨询。',
        continuity_note: isNextCycle
          ? `上一轮从「${previousTitle}」建立认知，本轮继续推进到案例、避坑或答疑承接。`
          : ''
      },
      trends,
      platform
    },
    meta: {
      source: 'demo',
      trendSource: trendBundle.source,
      trendNote: trendBundle.note,
      message: reason
    }
  };
}

function sanitizeTrendList(trends) {
  return (Array.isArray(trends) ? trends : []).map((item, index) => ({
    rank: Number(item.rank) || index + 1,
    title: normalizeChineseCopy(item.title, `热点观察 ${index + 1}`),
    summary: normalizeChineseCopy(item.summary, '这条热点值得结合账号定位继续跟进。'),
    angle: normalizeChineseCopy(item.angle, '把热点拆成普通人能理解、能行动的内容。'),
    fit_reason: normalizeChineseCopy(item.fit_reason, buildTrendFitReason(item)),
    ai_judgment: normalizeChineseCopy(item.ai_judgment, buildTrendDecision(item)),
    decision_score: clampNumber(item.decision_score, 76, 60, 98),
    signal: normalizeChineseCopy(item.signal, '趋势热'),
    url: String(item.url || ''),
    rawTitle: String(item.rawTitle || ''),
    rawContent: String(item.rawContent || '')
  }));
}

function normalizeChineseCopy(value, fallback) {
  const text = String(value || '').trim();
  if (!text || hasMojibake(text)) return fallback;
  return text;
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map(item => normalizeChineseCopy(item, '')).filter(Boolean);
}

function hasMojibake(text) {
  return /�|Ã|Â|锛|銆|绔|妯|鐑|涓|浣|鏄|€|俙/u.test(text);
}

function formatTrendForPrompt(item) {
  return `热点${item.rank}：${item.title}。摘要：${item.summary}。借势角度：${item.angle}。信号：${item.signal}。`;
}

function buildTrendFitReason(item = {}, niche = '当前领域') {
  const signal = String(item.signal || '');
  if (signal.includes('规则')) return `它能帮${niche}用户降低踩坑风险，适合建立可信度。`;
  if (signal.includes('案例')) return `它有可拆解对象，适合把${niche}经验讲成方法论。`;
  if (signal.includes('新品')) return `它有新鲜感和体验空间，适合用真实测评吸引精准用户。`;
  if (signal.includes('话题')) return `它自带讨论欲，适合用观点引导评论区互动。`;
  return `它代表用户需求变化，适合用趋势解读测试账号方向。`;
}

function buildTrendDecision(item = {}) {
  const signal = String(item.signal || '');
  if (signal.includes('规则')) return '建议做“避坑提醒 + 操作清单”，先验证用户是否有焦虑和追问。';
  if (signal.includes('案例')) return '建议做“案例拆解 + 可复用动作”，重点观察收藏和转发。';
  if (signal.includes('新品')) return '建议做“体验测评 + 对比清单”，重点观察购买咨询和使用追问。';
  if (signal.includes('话题')) return '建议做“观点碰撞 + 站队问题”，重点观察评论质量。';
  return '建议做“趋势解释 + 行动建议”，重点验证这个方向是否值得连续追。';
}

function describeMode(mode) {
  if (mode === 'copy_refresh') return '围绕已选热点重新生成另一组文案和互动钩子';
  if (mode === 'trend_focus') return '围绕用户选择的热点生成文案';
  return '先生成账号定位和热点榜单';
}
