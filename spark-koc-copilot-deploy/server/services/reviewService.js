import OpenAI from 'openai';

const PLATFORM_LABELS = {
  moments: '朋友圈',
  xiaohongshu: '小红书',
  channels: '视频号'
};

export async function generateReviewSuggestion({
  platform = 'moments',
  metrics = {},
  contentTitle = '',
  contentBody = ''
}) {
  const fallbackEnabled = String(process.env.ENABLE_DEMO_FALLBACK || 'true') === 'true';
  const fallbackInsight = buildFallbackReviewInsight({ platform, metrics, contentTitle });

  if (!process.env.OPENAI_API_KEY) {
    if (fallbackEnabled) return { ...withInsight(fallbackInsight), source: 'fallback' };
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
          content: `你是资深私域/KOC 增长运营顾问。请根据发布平台、内容标题和用户录入的互动数据，输出复盘判断和下一条优化方案。
只能输出 JSON：
{
  "verdict": "继续放大/调整开头/强化评论/换角度测试",
  "reason": "为什么得出这个判断",
  "suggestion": "数据判断 + 下一步动作",
  "nextAction": "下一条内容的标题、角度和互动钩子建议",
  "experiment": "下一条要验证的小实验",
  "risk": "如果继续这样发，最大的风险"
}
规则：必须简体中文；不要提到大模型、API、后端、推理等技术词；verdict 不超过 12 个汉字；reason 30 到 70 个汉字；suggestion 80 到 140 个汉字；nextAction 80 到 160 个汉字；experiment 和 risk 各 25 到 70 个汉字；朋友圈只看点赞和评论，小红书、视频号重点看点赞、评论、收藏。`
        },
        {
          role: 'user',
          content: JSON.stringify({
            platform: PLATFORM_LABELS[platform] || '朋友圈',
            metrics,
            contentTitle,
            contentBody: String(contentBody || '').slice(0, 300)
          })
        }
      ]
    });

    const raw = completion.choices?.[0]?.message?.content;
    if (!raw) throw new Error('AI 未返回复盘建议。');

    const parsed = JSON.parse(cleanJsonString(raw));
    const normalized = normalizeInsight(parsed, fallbackInsight);
    if (!normalized.suggestion) throw new Error('AI 复盘建议为空。');

    return {
      ...normalized,
      insight: buildInsightObject(normalized),
      source: 'ai'
    };
  } catch (error) {
    if (fallbackEnabled) {
      return {
        ...withInsight(fallbackInsight),
        source: 'fallback',
        note: error instanceof Error ? error.message : 'AI 复盘失败'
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

function normalizeInsight(parsed, fallback) {
  const normalized = {
    verdict: normalizeText(parsed.verdict, fallback.verdict),
    reason: normalizeText(parsed.reason, fallback.reason),
    suggestion: normalizeText(parsed.suggestion, fallback.suggestion),
    nextAction: normalizeText(parsed.nextAction, fallback.nextAction),
    experiment: normalizeText(parsed.experiment, fallback.experiment),
    risk: normalizeText(parsed.risk, fallback.risk)
  };
  normalized.insight = buildInsightObject(normalized);
  return normalized;
}

function buildInsightObject(source) {
  return {
    verdict: source.verdict,
    reason: source.reason,
    experiment: source.experiment,
    risk: source.risk
  };
}

function withInsight(source) {
  return {
    ...source,
    insight: buildInsightObject(source)
  };
}

function normalizeText(value, fallback) {
  const text = String(value || '').trim();
  if (!text || hasMojibake(text)) return fallback;
  return text;
}

function hasMojibake(text) {
  return /�|Ã|Â|锛|銆|绔|妯|鐑|涓|浣|鏄|€|俙/u.test(text);
}

function buildFallbackSuggestion({ platform, metrics }) {
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;

  if (!likes && !comments && !saves) {
    return '先完成发布并录入互动数据。系统会根据点赞、评论和收藏判断这条内容更适合继续放大，还是需要调整开头和互动钩子。';
  }

  if (comments >= likes && comments >= 3) {
    return '评论表现较好，说明这个话题有讨论欲。建议优先回复高质量评论，并把用户追问整理成下一条连续内容。';
  }

  if (platform !== 'moments' && saves > likes) {
    return '收藏表现更突出，说明内容具备实用价值。下一条建议做成清单、步骤或避坑合集，继续强化可收藏属性。';
  }

  if (likes > 0 && comments < 2) {
    return '点赞有反馈但评论偏少，说明用户认可内容但参与门槛偏高。下一条建议用二选一问题降低评论难度。';
  }

  return '这条内容已有基础互动，可以继续保留当前热点方向。下一步建议测试更强开头，并在评论区追加一个更具体的问题。';
}

function buildFallbackNextAction({ platform, metrics, contentTitle }) {
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;
  const title = contentTitle || '当前话题';

  if (comments >= likes && comments >= 3) {
    return `下一条建议做“评论区追问答疑版”：标题可用《关于${title}，大家问得最多的是这 3 点》，结尾追问“你还想看哪一类拆解？”`;
  }

  if (platform !== 'moments' && saves > likes) {
    return `下一条建议做“可收藏清单版”：把${title}拆成 5 个判断标准，结尾提示“先收藏，发布前对照检查一次”。`;
  }

  return `下一条建议做“观点对照版”：用一个更尖锐的开头提出反差判断，再给出 3 个理由，评论钩子改成“你更认同 A 还是 B？”`;
}

function buildFallbackReviewInsight({ platform, metrics, contentTitle }) {
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;
  const suggestion = buildFallbackSuggestion({ platform, metrics });
  const nextAction = buildFallbackNextAction({ platform, metrics, contentTitle });

  if (!likes && !comments && !saves) {
    return {
      verdict: '等待数据',
      reason: '还没有可判断的互动样本，不能只凭感觉决定下一条内容方向。',
      suggestion,
      nextAction,
      experiment: '先完成一次发布和互动跟进，再用真实点赞、评论或收藏判断下一条方向。',
      risk: '如果没有数据就继续生成内容，容易变成连续试错，账号定位会越来越散。',
      insight: null
    };
  }

  if (comments >= likes && comments >= 3) {
    return {
      verdict: '强化评论',
      reason: '评论已经成为最强信号，说明话题能激发用户表达，适合把评论问题变成下一条内容。',
      suggestion,
      nextAction,
      experiment: '下一条用评论区真实问题做开头，测试答疑型内容能否带来更多追问。',
      risk: '如果只继续追热点不回应评论，容易浪费已经出现的高质量用户问题。',
      insight: null
    };
  }

  if (platform !== 'moments' && saves > likes) {
    return {
      verdict: '放大收藏',
      reason: '收藏高于点赞，说明用户把内容当工具使用，下一条应强化清单、步骤或避坑属性。',
      suggestion,
      nextAction,
      experiment: '下一条改成可收藏清单，并在标题里明确“保存备用”或“照着做”。',
      risk: '如果继续写观点型内容，可能会削弱当前已经被验证的实用价值。',
      insight: null
    };
  }

  if (likes > 0 && comments < 2) {
    return {
      verdict: '降低门槛',
      reason: '点赞说明用户认可，但评论少代表表达门槛偏高，需要把互动问题改得更具体。',
      suggestion,
      nextAction,
      experiment: '下一条结尾只问一个二选一问题，测试评论率能否提升。',
      risk: '如果继续使用开放式提问，用户可能只点赞不说话，后续难以做私域跟进。',
      insight: null
    };
  }

  return {
    verdict: '继续测试',
    reason: '当前数据有基础反馈，但还没有出现特别强的单一信号，适合保留方向并测试新开头。',
    suggestion,
    nextAction,
    experiment: '下一条保留同一热点，换一个反差更强的开头测试互动变化。',
    risk: '如果立刻换热点，可能无法判断问题出在选题还是表达方式。',
    insight: null
  };
}
