import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = __dirname;
const serverEnvPath = 'D:\\spark-koc-copilot\\server\\.env';
const envExamplePath = 'D:\\spark-koc-copilot\\.env.example';
const htmlPath = 'D:\\spark-koc-copilot\\spark-koc-live-demo.html';
const port = 3088;

loadEnvFile(existsSync(serverEnvPath) ? serverEnvPath : envExamplePath);

const BASE_SYSTEM_PROMPT = `你现在的身份是全网千万级粉丝操盘手，精通社交平台的底层推荐算法与养号逻辑。你的任务是根据用户的账号现状，输出一套完整的起号策略包。
你必须且只能输出如下结构的纯净 JSON 对象，不要包含任何解释性文字：
{
  "positioning": "你的差异化人设和破局切入点是...",
  "topics": ["选题方向一：...", "选题方向二：...", "选题方向三：..."],
  "content_draft": {
    "title": "爆款吸睛标题",
    "body": "自带网感和 Emoji 的正文排版，多用换行留白"
  },
  "growth_strategy": {
    "publish_time": "建议的黄金发布时间",
    "interaction_hook": "在评论区置顶的互动神回复引导..."
  },
  "diagnostics": {
    "stage": "账号当前阶段",
    "content_pillar": "建议持续重复的内容支柱",
    "first_action": "今天最该先做的动作"
  }
}`;

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (request.method === 'GET' && url.pathname === '/') {
      return serveFile(response, htmlPath, 'text/html; charset=utf-8');
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return sendJson(response, 200, { ok: true, service: 'spark-koc-live-demo' });
    }

    if (request.method === 'POST' && url.pathname === '/api/copilot') {
      const body = await readJsonBody(request);
      const { followers, niche, painPoint, selectedTopic, mode } = body ?? {};

      if (!followers || !niche || !painPoint) {
        return sendJson(response, 400, {
          error: '请完整填写当前粉丝数、垂直领域和最大卡点。'
        });
      }

      const payload = await generateCopilotPlan({
        followers,
        niche,
        painPoint,
        selectedTopic,
        mode
      });

      return sendJson(response, 200, payload);
    }

    return sendJson(response, 404, { error: 'Not Found' });
  } catch (error) {
    return sendJson(response, 500, {
      error: error instanceof Error ? error.message : '服务异常，请稍后重试。'
    });
  }
}).listen(port, () => {
  console.log(`Spark KOC live demo is running at http://localhost:${port}`);
});

async function generateCopilotPlan({ followers, niche, painPoint, selectedTopic = '', mode = 'full' }) {
  const fallbackEnabled = String(process.env.ENABLE_DEMO_FALLBACK || 'true') === 'true';
  const apiKey = process.env.OPENAI_API_KEY;
  const trendContext = await fetchRealTimeTrends(niche);

  if (!apiKey) {
    if (fallbackEnabled) {
      return buildDemoResponse({
        followers,
        niche,
        painPoint,
        trendContext,
        reason: '未配置模型 API Key，已自动切换到演示模式。'
      });
    }

    throw new Error('未检测到 OPENAI_API_KEY。');
  }

  const systemPrompt = `${BASE_SYSTEM_PROMPT}

【今日全网实时热点风向情报】：${trendContext}。请你作为金牌操盘手，必须将上述最新热点巧妙地融合到你的选题矩阵和正文草稿中，体现出极强的时效性和网感。`;

  const userPrompt = `请根据以下账号信息输出 JSON：
- 当前粉丝数：${followers}
- 想做的垂直领域：${niche}
- 目前的最大卡点：${painPoint}
- 当前任务模式：${mode === 'content' ? '只强化当前选题对应的文案输出，但仍保持固定 JSON 结构' : '输出完整起号策略'}
${selectedTopic ? `- 用户当前选中的重点选题：${selectedTopic}` : ''}`;

  try {
    const llmResponse = await fetch(resolveBaseUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: resolveModel(),
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      }),
      signal: AbortSignal.timeout(30000)
    });

    if (!llmResponse.ok) {
      const detail = await llmResponse.text();
      throw new Error(`DeepSeek 调用失败：HTTP ${llmResponse.status} ${detail.slice(0, 120)}`);
    }

    const data = await llmResponse.json();
    const rawContent = data?.choices?.[0]?.message?.content;

    if (!rawContent) {
      throw new Error('DeepSeek 未返回有效内容。');
    }

    const cleaned = cleanJsonString(rawContent);
    const parsed = JSON.parse(cleaned);

    return {
      data: normalizePayload(parsed, followers),
      meta: {
        source: 'deepseek',
        sourceLabel: 'DeepSeek Live',
        message: `已通过 ${resolveBaseOrigin()} 实时生成，并在生成前调用 Tavily 获取实时热点。`
      }
    };
  } catch (error) {
    if (fallbackEnabled) {
      return buildDemoResponse({
        followers,
        niche,
        painPoint,
        trendContext,
        reason: `生成链路出现异常，已自动切换到演示模式：${error.message}`
      });
    }

    throw error;
  }
}

async function fetchRealTimeTrends(niche) {
  const trimmedNiche = String(niche || '').trim();
  const apiKey = process.env.TAVILY_API_KEY;
  const query = `2026年近期 ${trimmedNiche} 小红书 视频号 爆款 热点话题`;

  if (!apiKey) {
    return buildMockTrendText(trimmedNiche, '未配置 TAVILY_API_KEY，已自动使用热点模拟文本。');
  }

  try {
    const response = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: 'basic',
        include_answer: true
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      return buildMockTrendText(trimmedNiche, `Tavily 调用失败（HTTP ${response.status}），已自动使用热点模拟文本。`);
    }

    const data = await response.json();
    const answer = String(data?.answer || '').trim();
    const topResults = Array.isArray(data?.results) ? data.results.slice(0, 3) : [];
    const resultSummary = topResults
      .map((item, index) => {
        const title = String(item?.title || '').trim();
        const content = String(item?.content || '').replace(/\s+/g, ' ').trim();
        return `${index + 1}. ${title}${content ? `：${content.slice(0, 110)}` : ''}`;
      })
      .filter(Boolean)
      .join(' ');

    const merged = [answer, resultSummary].filter(Boolean).join(' ');
    return merged || buildMockTrendText(trimmedNiche, 'Tavily 未返回足够热点内容，已自动使用热点模拟文本。');
  } catch (error) {
    return buildMockTrendText(
      trimmedNiche,
      `Tavily 调用失败或超时，已自动使用热点模拟文本。${error instanceof Error ? ` ${error.message}` : ''}`
    );
  }
}

function resolveBaseOrigin() {
  return process.env.BASE_URL || 'https://api.deepseek.com/v1';
}

function resolveBaseUrl() {
  return `${resolveBaseOrigin().replace(/\/$/, '')}/chat/completions`;
}

function resolveModel() {
  const model = process.env.MODEL || 'deepseek-chat';
  return model === 'deepseek-reasoner' ? 'deepseek-chat' : model;
}

function cleanJsonString(input) {
  const withoutCodeFence = String(input).replace(/```json|```/gi, '').trim();
  const matched = withoutCodeFence.match(/\{[\s\S]*\}/);

  if (!matched) {
    throw new Error('未能从模型响应中提取 JSON 对象。');
  }

  return matched[0].replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
}

function normalizePayload(payload, followers) {
  return {
    positioning: String(payload.positioning || ''),
    topics: Array.isArray(payload.topics) ? payload.topics.slice(0, 3).map(String) : [],
    content_draft: {
      title: String(payload.content_draft?.title || ''),
      body: String(payload.content_draft?.body || '')
    },
    growth_strategy: {
      publish_time: String(payload.growth_strategy?.publish_time || ''),
      interaction_hook: String(payload.growth_strategy?.interaction_hook || '')
    },
    diagnostics: {
      stage: String(payload.diagnostics?.stage || inferStage(followers)),
      content_pillar: String(
        payload.diagnostics?.content_pillar || '真实复盘 + 高频答疑 + 场景化模板'
      ),
      first_action: String(
        payload.diagnostics?.first_action || '围绕一个细分人群连续发布 7 条同主题内容'
      )
    }
  };
}

function buildDemoResponse({ followers, niche, painPoint, trendContext, reason }) {
  return {
    data: {
      positioning: `你的切入方式不要再做泛泛的“${niche}分享”，而是改成“陪普通人低门槛实操 ${niche}”的人设。当前只有 ${followers} 粉，最适合用真实复盘、可复制步骤和低压力表达建立信任，先赢得首批高互动种子用户。`,
      topics: [
        `选题方向一：从“${painPoint}”切入，结合当前实时热点做 7 天连续复盘型内容`,
        `选题方向二：围绕 ${niche} 拆“最近平台高讨论的 3 个爆款切口”，提高时效性`,
        `选题方向三：做“结果对比型”内容，用前后变化、清单模板和执行截图增强转化`
      ],
      content_draft: {
        title: `${niche}新号别再乱发了，这样起号更容易拿到第一波流量`,
        body: `很多人做 ${niche} 账号，最大的误区就是一上来就想爆。🔥

其实你现在更应该做的，
不是追求完美，
而是先让平台识别你是谁，让用户知道你能帮谁。✨

如果你也卡在“${painPoint}”，
试试这套更稳的起号动作：

1. 先固定一个极具体的人群场景
2. 连续输出 7 条同一主题的复盘内容
3. 每条结尾都留一个能引发评论的问题

结合今天抓到的热点风向：
${trendContext}

先把互动率拉起来，
账号才会真的开始动。📈`
      },
      growth_strategy: {
        publish_time: '建议优先测试工作日 19:30-22:00，其次测试周末 10:00-12:00',
        interaction_hook: '置顶评论可以这样写：你现在做这个领域，最卡的是选题、表达，还是没有流量？我按评论区高频问题继续拆。'
      },
      diagnostics: {
        stage: inferStage(followers),
        content_pillar: '真实复盘 + 高频答疑 + 场景化模板',
        first_action: '围绕一个细分人群连续发布 7 条同主题内容'
      }
    },
    meta: {
      source: 'demo',
      sourceLabel: 'Demo Mock',
      message: `${reason} 本次生成前仍已调用 Tavily 获取热点上下文。`
    }
  };
}

function buildMockTrendText(niche, reason) {
  const month = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric'
  }).format(new Date());

  return `${reason} 当前服务器时间处于 ${month} 月，可优先围绕“${niche} + 季节切换、月度复盘、清单模板、低成本实操、情绪价值陪伴、平台热门挑战跟拍”这些方向策划内容，并用“本月最值得做”“最近一周高讨论”“刚更新就能用”的表达增强时效感。`;
}

function inferStage(followers) {
  return Number(followers) < 1000 ? '冷启动期' : '爬坡期';
}

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) {
    return;
  }

  const content = readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const index = trimmed.indexOf('=');
    if (index === -1) {
      continue;
    }

    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';

    request.on('data', (chunk) => {
      body += chunk;
    });

    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_error) {
        reject(new Error('请求体不是合法 JSON。'));
      }
    });

    request.on('error', reject);
  });
}

function serveFile(response, filePath, contentType) {
  const file = readFileSync(filePath);
  response.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store'
  });
  response.end(file);
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end(JSON.stringify(data));
}
