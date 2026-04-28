import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCopilotPlan } from './services/llmService.js';
import {
  consumeTriggeredEvents,
  createReminderTask,
  getTasks
} from './services/reminderService.js';
import { generateReviewSuggestion } from './services/reviewService.js';
import { getAccountData, loginOrCreateAccount, saveAccountData } from './services/accountStore.js';
import { generateStrategyAgentPack } from './services/strategyAgentService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, '..', 'client', 'dist');
const app = express();
const port = Number(process.env.PORT || 3001);
const demoOriginPatterns = [
  /\.loca\.lt$/i,
  /\.trycloudflare\.com$/i,
  /\.ngrok-free\.app$/i,
  /\.ngrok\.io$/i
];

function isAllowedOrigin(origin) {
  if (!origin) return true;

  try {
    const url = new URL(origin);
    const configuredOrigins = String(process.env.FRONTEND_ORIGINS || '')
      .split(',')
      .map(item => item.trim())
      .filter(Boolean);
    const isLocalOrigin =
      /^http:\/\/localhost:\d+$/.test(origin) || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
    const isConfiguredOrigin = configuredOrigins.includes(origin);
    const isDemoTunnel = demoOriginPatterns.some(pattern => pattern.test(url.hostname));

    return isLocalOrigin || isConfiguredOrigin || isDemoTunnel;
  } catch {
    return false;
  }
}

app.use(
  cors({
    origin(origin, callback) {
      if (isAllowedOrigin(origin)) return callback(null, true);

      return callback(new Error('CORS blocked: origin is not allowed for this demo server.'));
    }
  })
);

app.use(express.json({ limit: '1mb' }));

app.get('/health', (_request, response) => {
  response.json({ ok: true, service: 'spark-koc-copilot-server' });
});

app.post('/api/auth/login', async (request, response) => {
  const { phone, code } = request.body ?? {};

  if (code !== '111111') {
    return response.status(400).json({ error: '验证码不正确，请输入 111111。' });
  }

  try {
    const account = await loginOrCreateAccount(phone);
    return response.json({ ok: true, account });
  } catch (error) {
    const message = error instanceof Error ? error.message : '登录失败，请稍后重试。';
    return response.status(400).json({ error: message });
  }
});

app.get('/api/account-data/:accountId', async (request, response) => {
  const account = await getAccountData(request.params.accountId);
  if (!account) {
    return response.status(404).json({ error: '账号不存在，请重新登录。' });
  }

  return response.json({ ok: true, account });
});

app.put('/api/account-data/:accountId', async (request, response) => {
  try {
    const account = await saveAccountData(request.params.accountId, request.body?.data);
    return response.json({ ok: true, account });
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存失败，请稍后重试。';
    return response.status(400).json({ error: message });
  }
});

app.post('/api/copilot', async (request, response) => {
  const {
    followers,
    niche,
    painPoint,
    selectedTrend,
    mode,
    platform,
    reviewContext,
    currentPlanStep,
    generationInstruction
  } = request.body ?? {};

  if (!followers || !niche || !painPoint) {
    return response.status(400).json({
      error: '请完整填写当前粉丝规模、账号领域和目前痛点。'
    });
  }

  try {
    const result = await generateCopilotPlan({
      followers,
      niche,
      painPoint,
      selectedTrend,
      mode,
      platform,
      reviewContext,
      currentPlanStep,
      generationInstruction
    });

    return response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : '服务异常，请稍后重试。';
    return response.status(500).json({ error: message });
  }
});

app.post('/api/reminders', (request, response) => {
  const { publishAt, copyText } = request.body ?? {};

  if (!publishAt || !copyText) {
    return response.status(400).json({
      error: '请完整填写提醒时间和待发布文案。'
    });
  }

  try {
    const task = createReminderTask({ publishAt, copyText });
    return response.status(201).json({ ok: true, task });
  } catch (error) {
    const message = error instanceof Error ? error.message : '创建提醒失败。';
    return response.status(400).json({ error: message });
  }
});

app.get('/api/reminders', (_request, response) => {
  response.json({ ok: true, tasks: getTasks() });
});

app.get('/api/reminders/poll', (_request, response) => {
  response.json({ ok: true, triggered: consumeTriggeredEvents() });
});

app.post('/api/review-suggestion', async (request, response) => {
  const { platform, metrics, contentTitle, contentBody } = request.body ?? {};

  try {
    const result = await generateReviewSuggestion({
      platform,
      metrics,
      contentTitle,
      contentBody
    });

    return response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : '生成复盘建议失败。';
    return response.status(500).json({ error: message });
  }
});

app.post('/api/strategy-agent', async (request, response) => {
  const { followers, niche, painPoint, platform, positioning, trends } = request.body ?? {};

  try {
    const result = await generateStrategyAgentPack({
      followers,
      niche,
      painPoint,
      platform,
      positioning,
      trends
    });

    return response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : '生成起号作战方案失败。';
    return response.status(500).json({ error: message });
  }
});

app.use(express.static(clientDistPath));

app.get(/^\/(?!api\/).*/, (request, response, next) => {
  response.sendFile(path.join(clientDistPath, 'index.html'), error => {
    if (error) next(error);
  });
});

app.listen(port, () => {
  console.log(`Spark KOC Copilot server listening on http://localhost:${port}`);
});
