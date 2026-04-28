import axios from 'axios';

const TAVILY_ENDPOINT = 'https://api.tavily.com/search';

const DIMENSIONS = [
  {
    signal: '趋势热',
    suffix: '行业趋势 市场变化 用户需求 最新动态',
    fallbackTitle: niche => `${niche}用户需求正在升级`,
    fallbackSummary: niche => `${niche}用户开始从“能用”转向“更省心、更个性化”的选择，适合做趋势解读。`,
    fallbackAngle: niche => `把${niche}的新变化翻译成普通人能立刻用上的判断方法。`
  },
  {
    signal: '新品热',
    suffix: '新品 发布 升级 上线 新功能 最新',
    fallbackTitle: niche => `${niche}新品动作密集出现`,
    fallbackSummary: niche => `${niche}领域近期有新品、服务或功能升级，适合做“值不值得跟”的内容。`,
    fallbackAngle: niche => `围绕新品变化拆出真实体验、适用人群和避坑提醒。`
  },
  {
    signal: '案例热',
    suffix: '品牌 案例 企业 项目 动作 最新',
    fallbackTitle: niche => `${niche}出现可复盘案例`,
    fallbackSummary: niche => `${niche}领域出现值得拆解的品牌动作，适合做案例复盘和方法提炼。`,
    fallbackAngle: () => '不要只讲新闻，要拆“为什么有效”和“普通人能学什么”。'
  },
  {
    signal: '规则热',
    suffix: '政策 规则 监管 通知 标准 最新',
    fallbackTitle: niche => `${niche}规则与标准变化`,
    fallbackSummary: niche => `${niche}相关规则、标准或平台要求出现变化，适合做新规解读和应对建议。`,
    fallbackAngle: () => '用“影响谁、现在怎么做”的结构，帮用户快速理解变化。'
  },
  {
    signal: '话题热',
    suffix: '热议 讨论 争议 话题 焦点 最新',
    fallbackTitle: niche => `${niche}讨论度正在升温`,
    fallbackSummary: niche => `${niche}领域出现高讨论话题，适合用观点表达带动评论和转发。`,
    fallbackAngle: () => '围绕争议点给出鲜明判断，再留下一个低门槛问题引导互动。'
  }
];

export async function fetchRealTimeTrends(niche) {
  const trimmedNiche = String(niche || '泛生活').trim();
  const apiKey = process.env.TAVILY_API_KEY;

  if (!apiKey) {
    return buildMockTrendBundle(trimmedNiche, '未配置 TAVILY_API_KEY，已使用演示热点榜单。');
  }

  try {
    const searches = await Promise.allSettled(
      DIMENSIONS.map(config => searchByDimension(apiKey, trimmedNiche, config))
    );

    const trendList = searches.map((result, index) => {
      const fallback = buildFallbackTrend(trimmedNiche, DIMENSIONS[index], index + 1);
      if (result.status !== 'fulfilled' || !result.value) return fallback;
      return { ...fallback, ...result.value, rank: index + 1 };
    });

    return {
      context: trendList.map(formatTrendForContext).join('\n'),
      trendList,
      source: 'tavily',
      note: '已通过 Tavily 按趋势、新品、案例、规则、话题五个维度搜索并整理。'
    };
  } catch {
    return buildMockTrendBundle(trimmedNiche, 'Tavily 调用失败或超时，已使用演示热点榜单。');
  }
}

async function searchByDimension(apiKey, niche, config) {
  const response = await axios.post(
    TAVILY_ENDPOINT,
    {
      api_key: apiKey,
      query: `2026年近期 ${niche} 小红书 视频号 爆款 热点话题 ${config.suffix}`,
      search_depth: 'basic',
      include_answer: true
    },
    {
      timeout: 12000,
      headers: { 'Content-Type': 'application/json' }
    }
  );

  const answer = cleanText(response.data?.answer);
  const results = Array.isArray(response.data?.results) ? response.data.results : [];
  const picked = results.find(item => {
    const text = `${item?.title || ''} ${item?.content || ''}`;
    return cleanText(text).length > 10 && !isBlocked(text);
  });

  if (!picked && !answer) return null;

  const rawTitle = cleanText(picked?.title || answer);
  const rawContent = cleanText(picked?.content || answer);

  return {
    title: makeTitle(rawTitle, niche, config),
    summary: makeSummary(rawTitle, rawContent, config),
    angle: config.fallbackAngle(niche),
    signal: config.signal,
    url: String(picked?.url || ''),
    rawTitle,
    rawContent
  };
}

function makeTitle(rawTitle, niche, config) {
  const title = rawTitle
    .replace(/[|｜].*$/u, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (title.length >= 6 && title.length <= 28 && hasChinese(title) && !hasMojibake(title)) {
    return title;
  }

  return config.fallbackTitle(niche);
}

function makeSummary(rawTitle, rawContent, config) {
  const merged = cleanText(`${rawTitle} ${rawContent}`);
  if (!merged || hasMojibake(merged)) return config.fallbackSummary('该领域');
  return `${merged.slice(0, 58)}${merged.length > 58 ? '...' : ''}`;
}

function buildFallbackTrend(niche, config, rank) {
  return {
    rank,
    title: config.fallbackTitle(niche),
    summary: config.fallbackSummary(niche),
    angle: config.fallbackAngle(niche),
    signal: config.signal,
    url: '',
    rawTitle: '',
    rawContent: ''
  };
}

function buildMockTrendBundle(niche, note) {
  const month = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    timeZone: 'Asia/Shanghai'
  }).format(new Date());

  const trendList = DIMENSIONS.map((config, index) => ({
    ...buildFallbackTrend(niche, config, index + 1),
    title: `${month}月${config.fallbackTitle(niche)}`
  }));

  return {
    context: `${note}\n${trendList.map(formatTrendForContext).join('\n')}`,
    trendList,
    source: 'mock',
    note
  };
}

function formatTrendForContext(item) {
  return `热点${item.rank}：${item.title}。摘要：${item.summary}。切入点：${item.angle}。信号：${item.signal}。`;
}

function cleanText(value) {
  return String(value || '')
    .replace(/[^\S\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasChinese(text) {
  return /[\u4e00-\u9fa5]/u.test(text);
}

function hasMojibake(text) {
  return /�|Ã|Â|锛|銆|绔|妯|鐑|涓|浣|鏄|€|俙/u.test(text);
}

function isBlocked(text) {
  return /色情|成人|赌博|八卦|无关|吃瓜/u.test(text);
}
