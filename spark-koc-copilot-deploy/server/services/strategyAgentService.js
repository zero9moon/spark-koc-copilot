import OpenAI from 'openai';

const PLATFORM_LABELS = {
  moments: '朋友圈',
  xiaohongshu: '小红书',
  channels: '视频号'
};

export async function generateStrategyAgentPack({
  followers = '',
  niche = '',
  painPoint = '',
  platform = 'moments',
  positioning = '',
  trends = []
}) {
  const fallbackEnabled = String(process.env.ENABLE_DEMO_FALLBACK || 'true') === 'true';
  const fallback = buildFallbackPack({ followers, niche, painPoint, platform, positioning, trends });

  if (!process.env.OPENAI_API_KEY) {
    if (fallbackEnabled) return { ...fallback, source: 'fallback' };
    throw new Error('未配置 OPENAI_API_KEY。');
  }

  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.BASE_URL || 'https://api.deepseek.com/v1'
  });

  try {
    const completion = await client.chat.completions.create({
      model: process.env.MODEL || 'deepseek-chat',
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `你是千万级粉丝 KOC 起号操盘 Agent。请根据账号信息、定位和热点，输出账号诊断与七步起号作战计划。
只能输出 JSON：
{
  "diagnosis": {
    "stage": "冷启动/破圈测试/稳定放大/转化沉淀",
    "summary": "一句话诊断",
    "stage_reason": "为什么判断为这个阶段",
    "current_blocker": "当前最影响起号的阻塞点",
    "today_focus": "今天最应该完成的一件事",
    "evidence": ["判断依据1", "判断依据2"],
    "risks": ["风险1", "风险2"],
    "strengths": ["优势1", "优势2"]
  },
  "seven_day_plan": [
    { "day": 1, "theme": "当天目标", "action": "具体动作", "ai_reason": "为什么这么做", "success_signal": "判断是否有效的信号" }
  ],
  "agent_log": "一句产品化操盘日志"
}
规则：必须简体中文；不要出现大模型、API、后端、推理等技术词；不要输出分数；七步计划必须正好 7 条；第 1 步必须围绕“发布当前生成文案 + 首轮互动跟进”；后续步骤依次安排复盘、优化、评论复用、对比和下一轮选题；success_signal 必须是系统或用户动作可验证的条件，不要写泛泛的“收到评论/点赞”。
推荐判断路径：
第 1 步：文案已复制，或已出现互动/复盘记录。
第 2 步：置顶评论、前 3 条回复、私信或评论引导全部完成。
第 3 步：已保存当前平台要求的复盘数据。
第 4 步：已生成复盘建议和下一条行动方向。
第 5 步：基于复盘建议完成一条优化版内容。
第 6 步：对比两条内容数据，明确保留角度和调整点。
第 7 步：形成可连续发布的栏目模板或下一轮选题。`
        },
        {
          role: 'user',
          content: JSON.stringify({
            followers,
            niche,
            painPoint,
            platform: PLATFORM_LABELS[platform] || '朋友圈',
            positioning,
            trends: Array.isArray(trends) ? trends.slice(0, 5) : []
          })
        }
      ]
    });

    const raw = completion.choices?.[0]?.message?.content;
    if (!raw) throw new Error('AI 未返回策略包。');

    const parsed = JSON.parse(cleanJsonString(raw));
    return normalizePack(parsed, fallback);
  } catch (error) {
    if (fallbackEnabled) {
      return {
        ...fallback,
        source: 'fallback',
        note: error instanceof Error ? error.message : '策略 Agent 生成失败'
      };
    }
    throw error;
  }
}

function cleanJsonString(raw) {
  const withoutFence = String(raw || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const match = withoutFence.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('AI 返回内容不是合法 JSON。');
  return match[0];
}

function normalizePack(parsed, fallback) {
  const diagnosis = parsed.diagnosis || {};
  const plan = Array.isArray(parsed.seven_day_plan) ? parsed.seven_day_plan : [];

  return {
    source: 'ai',
    diagnosis: {
      stage: normalizeText(diagnosis.stage, fallback.diagnosis.stage),
      summary: normalizeText(diagnosis.summary, fallback.diagnosis.summary),
      stage_reason: normalizeText(diagnosis.stage_reason, fallback.diagnosis.stage_reason),
      current_blocker: normalizeText(diagnosis.current_blocker, fallback.diagnosis.current_blocker),
      today_focus: normalizeText(diagnosis.today_focus, fallback.diagnosis.today_focus),
      evidence: normalizeStringArray(diagnosis.evidence, fallback.diagnosis.evidence).slice(0, 3),
      risks: normalizeStringArray(diagnosis.risks, fallback.diagnosis.risks).slice(0, 3),
      strengths: normalizeStringArray(diagnosis.strengths, fallback.diagnosis.strengths).slice(0, 3)
    },
    seven_day_plan: normalizePlan(plan, fallback.seven_day_plan),
    agent_log: normalizeText(parsed.agent_log, fallback.agent_log)
  };
}

function normalizePlan(plan, fallbackPlan) {
  return Array.from({ length: 7 }, (_, index) => {
    const item = plan[index] || fallbackPlan[index] || {};
    return {
      day: Number(item.day) || index + 1,
      theme: normalizeText(item.theme, `第 ${index + 1} 步动作`),
      action: normalizeText(item.action, '围绕当前热点完成一条可发布内容。'),
      ai_reason: normalizeText(item.ai_reason, '先用稳定动作验证账号方向。'),
      success_signal: normalizeText(item.success_signal, '用户完成对应动作或系统记录到对应状态。')
    };
  });
}

function normalizeStringArray(value, fallback = []) {
  if (Array.isArray(value)) return value.map(item => normalizeText(item, '')).filter(Boolean);
  if (typeof value === 'string' && value.trim()) return [normalizeText(value, '')].filter(Boolean);
  return fallback;
}

function normalizeText(value, fallback) {
  const text = String(value || '').trim();
  if (!text || hasMojibake(text)) return fallback;
  return text;
}

function hasMojibake(text) {
  return /�|Ã|Â|锛|銆|绔|妯|鐑|涓|浣|鏄|€|俙/u.test(text);
}

function buildFallbackPack({ followers, niche, painPoint, platform, positioning, trends }) {
  const platformLabel = PLATFORM_LABELS[platform] || '朋友圈';
  const mainTrend = Array.isArray(trends) && trends.length ? trends[0] : null;
  const trendTitle = mainTrend?.title || `${niche || '账号'}近期热点`;
  const followerNumber = Number.parseInt(String(followers).replace(/\D/g, ''), 10) || 0;

  return {
    source: 'fallback',
    diagnosis: {
      stage: followerNumber > 3000 ? '稳定放大' : '冷启动',
      summary:
        positioning ||
        `当前账号适合先用“热点解释 + 真实经验 + 可执行建议”的方式建立信任，降低用户理解成本。`,
      stage_reason:
        followerNumber > 3000
          ? '已有一定受众基础，当前关键不是从零破冰，而是把高互动选题沉淀成稳定栏目。'
          : '粉丝和互动样本还少，当前更需要先验证一个清晰切口，而不是同时尝试多个方向。',
      current_blocker: painPoint || '缺少可连续复用的选题结构，容易发一条算一条。',
      today_focus: `围绕“${trendTitle}”发布一条内容，并在评论区收集第一批真实反馈。`,
      evidence: [
        `当前粉丝阶段：${followers || '未填写'}`,
        `账号领域：${niche || '未填写'}`,
        `当前痛点：${painPoint || '选题和互动不稳定'}`
      ],
      risks: [
        painPoint ? `当前卡点是“${painPoint}”，需要避免只追热点不沉淀栏目。` : '内容容易散，需要固定栏目结构。',
        `在${platformLabel}发布时，要把互动问题前置，否则评论率容易偏低。`
      ],
      strengths: [
        `${niche || '当前领域'}有稳定内容需求，适合做连续栏目。`,
        `热点“${trendTitle}”可以作为第一轮破圈测试。`
      ]
    },
    seven_day_plan: [
      {
        day: 1,
        theme: '首条发布与首评',
        action: `发布当前生成的“${trendTitle}”内容，发布后 30 分钟内完成置顶评论和前 3 条回复。`,
        ai_reason: '第一步先验证这个热点能不能带来真实互动，而不是急着做完整转化。',
        success_signal: '文案已复制，或已出现互动/复盘记录。'
      },
      {
        day: 2,
        theme: '热点拆解',
        action: '把第一条热点换成清单式内容，输出 3 个普通人能照做的建议。',
        ai_reason: '清单更容易被收藏，也更容易验证用户真实需求。',
        success_signal: '置顶评论、前 3 条回复、私信或评论引导全部完成。'
      },
      {
        day: 3,
        theme: '评论钩子测试',
        action: '发布观点型内容，结尾使用二选一问题引导评论。',
        ai_reason: '冷启动阶段要先降低评论门槛。',
        success_signal: '已保存当前平台要求的复盘数据。'
      },
      {
        day: 4,
        theme: '用户问题复用',
        action: '挑选评论区一个真实问题，做成“答疑型”内容。',
        ai_reason: '让用户感到账号在持续回应，而不是单向输出。',
        success_signal: '已生成复盘建议和下一条行动方向。'
      },
      {
        day: 5,
        theme: '平台表达适配',
        action: `把表现最好的一条内容改写成更适合${platformLabel}的表达。`,
        ai_reason: '同一策略需要适配平台语感，而不是复制粘贴。',
        success_signal: '基于复盘建议完成一条优化版内容。'
      },
      {
        day: 6,
        theme: '数据复盘',
        action: '录入点赞、评论和收藏，判断是继续追热点还是换角度。',
        ai_reason: '起号不是看单条爆不爆，而是看方向是否可持续。',
        success_signal: '对比两条内容数据，明确保留角度和调整点。'
      },
      {
        day: 7,
        theme: '下一轮放大',
        action: '基于最高互动点，生成下一轮 3 条连续选题。',
        ai_reason: '把偶然反馈变成稳定栏目，才是起号核心。',
        success_signal: '形成可连续发布的栏目模板或下一轮选题。'
      }
    ],
    agent_log: `已将账号放入七步起号周期，第一步重点验证“${trendTitle}”是否能带来真实互动。`
  };
}
