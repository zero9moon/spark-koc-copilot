import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmPlus,
  ArrowLeft,
  Bell,
  ChevronRight,
  Clipboard,
  Flame,
  Lightbulb,
  LoaderCircle,
  RefreshCcw,
  Search,
  Sparkles,
  TrendingUp,
  UserRound
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.PROD ? '' : 'http://localhost:3001');

const CATEGORY_OPTIONS = ['数码科技', '美妆护肤', '美食探店', '家居生活', '职场成长'];
const FOLLOWER_OPTIONS = ['0-500', '500-3k', '3k+'];
const PAIN_OPTIONS = ['不知道写什么', '文案没互动', '发布没流量'];
const PLATFORM_OPTIONS = [
  { value: 'moments', label: '朋友圈', publish: '发朋友圈', scheme: 'weixin://' },
  { value: 'xiaohongshu', label: '小红书', publish: '发小红书', scheme: 'xhsdiscover://' },
  { value: 'channels', label: '视频号', publish: '发视频号', scheme: 'weixin://' }
];

const LOADING_MESSAGES = [
  '正在梳理账号方向...',
  '正在抓取适合借势的热点...',
  '正在生成可直接发布的内容...'
];

const initialForm = {
  niche: '数码科技',
  followers: '0-500',
  painPoint: ''
};

  const initialWorkspaceState = {
  completedFollowUps: [],
  copiedAt: '',
  reviewMetrics: {
    likes: '',
    comments: '',
    saves: ''
  },
  reviewSaved: false,
  reviewSuggestion: '',
  reviewInsight: null,
  nextAction: '',
  optimizedCopyGeneratedAt: '',
  comparisonDoneAt: '',
  nextRoundPlan: '',
  previousCycleContext: null,
  diagnosis: null,
  sevenDayPlan: [],
  agentLog: '',
  agentEvents: [],
  planStartedAt: ''
};

function App() {
  const [step, setStep] = useState('auth');
  const [formReturnStep, setFormReturnStep] = useState('');
  const [authReturnStep, setAuthReturnStep] = useState('form');
  const [form, setForm] = useState(initialForm);
  const [platform, setPlatform] = useState('moments');
  const [overviewResult, setOverviewResult] = useState(null);
  const [detailResult, setDetailResult] = useState(null);
  const [selectedTrend, setSelectedTrend] = useState(null);
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingIndex, setLoadingIndex] = useState(0);
  const [pendingTrendKey, setPendingTrendKey] = useState('');
  const [error, setError] = useState('');
  const [copyLabel, setCopyLabel] = useState('一键复制文案');
  const [publishAt, setPublishAt] = useState('');
  const [scheduleStatus, setScheduleStatus] = useState('');
  const [notice, setNotice] = useState('');
  const [accounts, setAccounts] = useState([
    {
      id: 'guest',
      name: '星火创作者',
      phone: '未登录账号',
      isGuest: true
    }
  ]);
  const [currentAccountId, setCurrentAccountId] = useState('guest');
  const [workspaceState, setWorkspaceState] = useState(initialWorkspaceState);
  const [strategyHistory, setStrategyHistory] = useState([]);
  const [historyDate, setHistoryDate] = useState('');
  const [activeHistoryId, setActiveHistoryId] = useState('');
  const [accountDataReady, setAccountDataReady] = useState(false);
  const accountSaveTimer = useRef(null);

  const activePlatform = PLATFORM_OPTIONS.find(item => item.value === platform) || PLATFORM_OPTIONS[0];
  const activeAccount = accounts.find(account => account.id === currentAccountId) || accounts[0];
  const activeVariant =
    detailResult?.content_variants?.[selectedVariantIndex] || detailResult?.content_draft || null;
  const activeHook =
    detailResult?.content_variants?.[selectedVariantIndex]?.interaction_hook ||
    detailResult?.growth_strategy?.interaction_hook ||
    '';

  function restoreAccountData(data = {}) {
    setForm(data.form ? { ...initialForm, ...data.form } : initialForm);
    setPlatform(data.platform || 'moments');
    setOverviewResult(data.overviewResult || null);
    setDetailResult(data.detailResult || null);
    setSelectedTrend(data.selectedTrend || null);
    setSelectedVariantIndex(Number(data.selectedVariantIndex) || 0);
    setPublishAt(data.publishAt || '');
    setWorkspaceState({ ...initialWorkspaceState, ...(data.workspaceState || {}) });
    setStrategyHistory(Array.isArray(data.strategyHistory) ? data.strategyHistory : []);
    setHistoryDate(data.historyDate || '');
    setActiveHistoryId(data.activeHistoryId || '');
  }

  function buildAccountSnapshot() {
    return {
      form,
      platform,
      overviewResult,
      detailResult,
      selectedTrend,
      selectedVariantIndex,
      publishAt,
      workspaceState,
      strategyHistory,
      historyDate,
      activeHistoryId
    };
  }

  function hasRestorablePlan(data = {}) {
    return Boolean(data.detailResult && data.selectedTrend);
  }

  function getAccountEntryStep(data = {}, fallbackStep = 'form') {
    return hasRestorablePlan(data) ? 'detail' : fallbackStep;
  }

  function getRestorableTrend() {
    return (
      selectedTrend ||
      detailResult?.trends?.[0] ||
      overviewResult?.trends?.[0] ||
      strategyHistory?.[0]?.trend ||
      (activeVariant
        ? {
            title: activeVariant.title || `${form.niche || '账号'}优化选题`,
            summary: activeVariant.body?.slice(0, 80) || '基于当前文案和复盘结果继续优化。',
            angle: workspaceState.nextAction || workspaceState.reviewSuggestion || '根据复盘结果生成优化版内容。',
            signal: '复盘热'
          }
        : null)
    );
  }

  function buildContinuationContext(trendForGeneration) {
    const previousVariant = activeVariant || detailResult?.content_draft || {};
    const previousStep = getResolvedPlanDay(workspaceState, activeVariant, platform);
    const reviewMetrics = workspaceState.reviewMetrics || {};
    const reviewDirection =
      workspaceState.nextAction ||
      workspaceState.reviewSuggestion ||
      workspaceState.reviewInsight?.next_step ||
      workspaceState.reviewInsight?.verdict ||
      buildComparisonInsight(reviewMetrics, platform);
    const previousTitle = previousVariant.title || detailResult?.content_draft?.title || '上一轮内容';
    const currentTrendTitle = trendForGeneration?.title || selectedTrend?.title || '当前热点';

    return {
      isNextCycle: true,
      platform: activePlatform.label,
      previousPlanStep: previousStep,
      previousTrendTitle: selectedTrend?.title || currentTrendTitle,
      currentTrendTitle,
      previousTitle,
      previousBody: String(previousVariant.body || '').slice(0, 700),
      previousHook: activeHook || detailResult?.growth_strategy?.interaction_hook || '',
      reviewMetrics,
      reviewSuggestion: workspaceState.reviewSuggestion || '',
      reviewInsight: workspaceState.reviewInsight || null,
      nextAction: workspaceState.nextAction || '',
      nextRoundPlan: workspaceState.nextRoundPlan || '',
      continuityGoal: `上一轮已经围绕“${selectedTrend?.title || currentTrendTitle}”完成一次验证，本轮继续使用该热点时，不要重复上一条内容，要从「${previousTitle}」递进到更具体的案例、避坑、答疑或转化引导。`
    };
  }

  function createHistoryEntry(status = 'copied') {
    if (!detailResult || !activeVariant) return null;

    return {
      id: activeHistoryId || `plan_${Date.now()}`,
      createdAt: new Date().toISOString(),
      date: new Date().toISOString().slice(0, 10),
      status,
      platform,
      platformLabel: activePlatform.label,
      title: activeVariant.title || '未命名文案',
      body: activeVariant.body || '',
      trend: selectedTrend,
      form,
      detailResult,
      selectedVariantIndex,
      workspaceState
    };
  }

  function saveCurrentPlanToHistory(status = 'copied') {
    const entry = createHistoryEntry(status);
    if (!entry) return;

    setActiveHistoryId(entry.id);
    setHistoryDate(entry.date);
    setStrategyHistory(current => {
      const withoutCurrent = current.filter(item => item.id !== entry.id);
      return [entry, ...withoutCurrent].slice(0, 80);
    });
  }

  function markPlanCopied() {
    setWorkspaceState(current => ({
      ...current,
      copiedAt: current.copiedAt || new Date().toISOString(),
      agentEvents: pushAgentEvent(current.agentEvents, {
        type: 'publish',
        title: '文案已进入发布流程',
        detail: '用户已复制文案，系统将把下一步重点切到互动跟进。'
      })
    }));
  }

  function appendAgentEvent(event) {
    setWorkspaceState(current => ({
      ...current,
      agentEvents: pushAgentEvent(current.agentEvents, event)
    }));
  }

  async function refreshStrategyAgentPack(sourceData = overviewResult, options = {}) {
    const data = sourceData || {};
    const baseState = options.resetExecution
      ? { ...initialWorkspaceState, planStartedAt: new Date().toISOString() }
      : null;

    try {
      const response = await fetch(`${API_BASE}/api/strategy-agent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          followers: form.followers,
          niche: form.niche,
          painPoint: form.painPoint,
          platform,
          positioning: data.positioning || detailResult?.positioning || '',
          trends: data.trends || trends
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '生成起号作战方案失败');

      setWorkspaceState(current => ({
        ...(baseState || current),
        diagnosis: result.diagnosis || null,
        sevenDayPlan: Array.isArray(result.seven_day_plan) ? result.seven_day_plan : [],
        agentLog: result.agent_log || '',
        agentEvents: pushAgentEvent((baseState || current).agentEvents, {
          type: 'diagnosis',
          title: options.resetExecution ? '已生成新的起号判断' : '已同步最新操盘判断',
          detail: result.diagnosis?.today_focus || result.agent_log || '系统已根据账号信息和热点更新执行策略。'
        }),
        planStartedAt: (baseState || current).planStartedAt || new Date().toISOString()
      }));
    } catch {
      setWorkspaceState(current => ({
        ...(baseState || current),
        diagnosis: (baseState || current).diagnosis || buildLocalDiagnosis(form, data),
        sevenDayPlan: (baseState || current).sevenDayPlan?.length ? (baseState || current).sevenDayPlan : buildLocalSevenDayPlan(form),
        agentLog: (baseState || current).agentLog || '已生成七步起号周期。今天先完成发布与第一轮互动，后续根据真实数据调整下一轮方向。',
        agentEvents: pushAgentEvent((baseState || current).agentEvents, {
          type: 'diagnosis',
          title: options.resetExecution ? '已生成新的起号判断' : '已同步最新操盘判断',
          detail: '系统已根据账号信息、热点和当前进度生成可执行动作。'
        }),
        planStartedAt: (baseState || current).planStartedAt || new Date().toISOString()
      }));
    }
  }

  useEffect(() => {
    if (!loading) {
      setLoadingIndex(0);
      return undefined;
    }

    const timer = window.setInterval(() => {
      setLoadingIndex(index => (index + 1) % LOADING_MESSAGES.length);
    }, 1500);

    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`${API_BASE}/api/reminders/poll`);
        if (!response.ok) return;
        const result = await response.json();
        const triggered = result.triggered?.[0];
        if (triggered) {
          setNotice(`提醒到了：文案已准备好，可以去${activePlatform.publish}啦`);
          if (!isMobile()) {
            window.alert(`提醒到了：文案已复制，请打开${activePlatform.label}发布。`);
          }
        }
      } catch {
        // Demo reminder polling should never interrupt the writing flow.
      }
    }, 5000);

    return () => window.clearInterval(timer);
  }, [activePlatform.label, activePlatform.publish]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!activeHistoryId || !activeVariant) return;

    setStrategyHistory(current =>
      current.map(item =>
        item.id === activeHistoryId
          ? {
              ...item,
              platform,
              platformLabel: activePlatform.label,
              title: activeVariant.title || item.title,
              body: activeVariant.body || item.body,
              detailResult,
              selectedVariantIndex,
              workspaceState
            }
          : item
      )
    );
  }, [activeHistoryId, activePlatform.label, activeVariant, detailResult, platform, selectedVariantIndex, workspaceState]);

  useEffect(() => {
    if (!accountDataReady || activeAccount?.isGuest || !currentAccountId) return undefined;

    if (accountSaveTimer.current) {
      window.clearTimeout(accountSaveTimer.current);
    }

    accountSaveTimer.current = window.setTimeout(async () => {
      try {
        await fetch(`${API_BASE}/api/account-data/${currentAccountId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: buildAccountSnapshot() })
        });
      } catch {
        // Local demo persistence should stay quiet and never block the user flow.
      }
    }, 700);

    return () => {
      if (accountSaveTimer.current) {
        window.clearTimeout(accountSaveTimer.current);
      }
    };
  }, [
    accountDataReady,
    activeAccount?.isGuest,
    activeHistoryId,
    currentAccountId,
    detailResult,
    form,
    historyDate,
    overviewResult,
    platform,
    publishAt,
    selectedTrend,
    selectedVariantIndex,
    strategyHistory,
    workspaceState
  ]);

  const trends = useMemo(() => {
    const source = overviewResult?.trends || detailResult?.trends || [];
    return Array.isArray(source) ? source : [];
  }, [detailResult?.trends, overviewResult?.trends]);

  async function requestStrategy(options = {}) {
    const payload = {
      ...form,
      painPoint: form.painPoint || '不知道怎么把热点变成能发布的内容',
      platform: options.platform || platform,
      mode: options.mode || 'full',
      selectedTrend: options.selectedTrend || selectedTrend,
      reviewContext: options.reviewContext || null,
      currentPlanStep: options.currentPlanStep || getResolvedPlanDay(workspaceState, activeVariant, options.platform || platform),
      generationInstruction: options.generationInstruction || ''
    };

    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE}/api/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await response.json();

      if (!response.ok) {
        throw new Error(json.error || '生成失败，请稍后重试');
      }

      const data = json.data || json;

      if (options.mode === 'trend_focus' || options.mode === 'copy_refresh') {
        const isNewPlan = options.mode === 'trend_focus';
        if (isNewPlan) {
          setActiveHistoryId('');
          setPublishAt('');
          setScheduleStatus('');
        }
        setDetailResult(data);
        setSelectedVariantIndex(0);
        await refreshStrategyAgentPack(data, { resetExecution: isNewPlan });
        setStep('detail');
        return data;
      } else {
        setActiveHistoryId('');
        setOverviewResult(data);
        setDetailResult(null);
        setSelectedTrend(null);
        setStep('trends');
        return data;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成失败，请稍后重试');
    } finally {
      setLoading(false);
      setPendingTrendKey('');
    }
    return null;
  }

  function updateForm(field, value) {
    setForm(current => ({ ...current, [field]: value }));
  }

  async function handleGenerateOverview() {
    setFormReturnStep('');
    await requestStrategy({ mode: 'full' });
  }

  async function handleTrendGenerate(trend) {
    setSelectedTrend(trend);
    setPendingTrendKey(String(trend.rank || trend.title));
    await requestStrategy({ mode: 'trend_focus', selectedTrend: trend });
  }

  async function handleRegenerateCopy(nextPlatform = platform) {
    const trendForGeneration = getRestorableTrend();
    if (!trendForGeneration) {
      setNotice('还没有可优化的文案，请先生成一条内容');
      return;
    }
    setSelectedTrend(trendForGeneration);
    await requestStrategy({
      mode: 'copy_refresh',
      selectedTrend: trendForGeneration,
      platform: nextPlatform,
      currentPlanStep: getResolvedPlanDay(workspaceState, activeVariant, nextPlatform),
      reviewContext: workspaceState.reviewSaved
        ? {
            suggestion: workspaceState.reviewSuggestion || '',
            nextAction: workspaceState.nextAction || '',
            insight: workspaceState.reviewInsight || null,
            metrics: workspaceState.reviewMetrics || {}
          }
        : null,
      generationInstruction: workspaceState.reviewSaved ? '请根据上一轮复盘反馈重新生成更匹配的文案。' : ''
    });
  }

  async function handleGenerateOptimizedCopy() {
    const trendForGeneration = getRestorableTrend();
    if (!trendForGeneration) {
      setNotice('还没有可优化的文案，请先生成一条内容');
      return;
    }

    setSelectedTrend(trendForGeneration);
    setNotice('正在根据复盘结果生成优化版...');

    const data = await requestStrategy({
      mode: 'copy_refresh',
      selectedTrend: trendForGeneration,
      platform,
      currentPlanStep: getResolvedPlanDay(workspaceState, activeVariant, platform),
      reviewContext: {
        suggestion: workspaceState.reviewSuggestion || '',
        nextAction: workspaceState.nextAction || '',
        insight: workspaceState.reviewInsight || null,
        metrics: workspaceState.reviewMetrics || {}
      },
      generationInstruction: '请严格根据复盘判断生成优化版文案，解决上一条内容暴露的问题。'
    });

    if (data) {
      setWorkspaceState(current => ({
        ...current,
        optimizedCopyGeneratedAt: new Date().toISOString(),
        agentEvents: pushAgentEvent(current.agentEvents, {
          type: 'optimize',
          title: '已根据复盘生成优化版',
          detail: current.nextAction || current.reviewSuggestion || '系统已把复盘结论反向写入新文案。'
        })
      }));
      setNotice('已根据复盘建议生成优化版文案');
    } else {
      setNotice('优化版生成失败，请稍后重试');
    }
  }

  function handleMarkComparisonDone() {
    setWorkspaceState(current => ({
      ...current,
      comparisonDoneAt: new Date().toISOString(),
      agentEvents: pushAgentEvent(current.agentEvents, {
        type: 'compare',
        title: '已完成内容对比',
        detail: buildComparisonInsight(current.reviewMetrics || {}, platform)
      })
    }));
    setNotice('已记录对比结论，下一步可以生成新一轮选题');
  }

  function handleGenerateNextRoundPlan() {
    const nextRoundPlan = buildNextRoundPlan({
      activeVariant,
      form,
      platform,
      reviewInsight: workspaceState.reviewInsight,
      selectedTrend
    });
    setWorkspaceState(current => ({
      ...current,
      nextRoundPlan,
      agentEvents: pushAgentEvent(current.agentEvents, {
        type: 'next_round',
        title: '已生成下一轮选题方向',
        detail: nextRoundPlan
      })
    }));
    setNotice('下一轮选题已放入工作台');
  }

  function handleOpenNextRoundSetup() {
    setStep('nextRound');
  }

  async function handleContinuePreviousTrend() {
    const trendForGeneration = getRestorableTrend();
    if (!trendForGeneration) {
      setNotice('还没有可承接的热点，请先重新选择一个热点方向');
      return;
    }
    const continuity = buildContinuationContext(trendForGeneration);

    setSelectedTrend(trendForGeneration);
    setActiveHistoryId('');
    setPublishAt('');
    setScheduleStatus('');
    setWorkspaceState(current => ({
      ...initialWorkspaceState,
      planStartedAt: new Date().toISOString(),
      agentEvents: pushAgentEvent(current.agentEvents, {
        type: 'next_cycle',
        title: '已开启下一轮养号计划',
        detail: `继续沿用“${trendForGeneration.title}”，并承接上一轮复盘结果生成新一轮内容。`
      })
    }));

    await requestStrategy({
      mode: 'trend_focus',
      selectedTrend: trendForGeneration,
      platform,
      currentPlanStep: 1,
      reviewContext: {
        continuity,
        suggestion: workspaceState.reviewSuggestion || '',
        nextAction: workspaceState.nextAction || '',
        insight: workspaceState.reviewInsight || null,
        metrics: workspaceState.reviewMetrics || {},
        nextRoundPlan: workspaceState.nextRoundPlan || ''
      },
      generationInstruction: [
        '这是新一轮养号计划的第 1 步，请承接上一轮复盘效果，生成新的首条发布内容。',
        '必须体现“上一轮已经讲过什么、本轮继续推进什么”的层层递进关系。',
        '不要复刻上一轮标题、开头和正文结构，要写成同一热点的下一集。'
      ].join(' ')
    });
    setWorkspaceState(current => ({
      ...current,
      previousCycleContext: continuity,
      agentEvents: pushAgentEvent(current.agentEvents, {
        type: 'continuity',
        title: '已承接上一轮效果',
        detail: continuity.continuityGoal
      })
    }));
  }

  async function handleChooseNewTrendForNextRound() {
    setActiveHistoryId('');
    setPublishAt('');
    setScheduleStatus('');
    setOverviewResult(null);
    setDetailResult(null);
    setSelectedTrend(null);
    setWorkspaceState(current => ({
      ...initialWorkspaceState,
      planStartedAt: new Date().toISOString(),
      agentEvents: pushAgentEvent(current.agentEvents, {
        type: 'next_cycle',
        title: '已准备重新选择热点方向',
        detail: '账号基本信息会保留，下一轮只重新筛选更适合的新热点。'
      })
    }));
    await requestStrategy({
      mode: 'full',
      currentPlanStep: 1,
      reviewContext: {
        suggestion: workspaceState.reviewSuggestion || '',
        nextAction: workspaceState.nextAction || '',
        insight: workspaceState.reviewInsight || null,
        metrics: workspaceState.reviewMetrics || {},
        nextRoundPlan: workspaceState.nextRoundPlan || ''
      },
      generationInstruction: '请承接上一轮账号复盘结果，重新筛选下一轮可追的热点方向。'
    });
  }

  async function handlePlatformChange(nextPlatform) {
    setPlatform(nextPlatform);
    if (step === 'detail' && selectedTrend) {
      await handleRegenerateCopy(nextPlatform);
    }
  }

  async function copyToClipboard() {
    const text = activeVariant?.body || detailResult?.content_draft?.body || '';
    if (!text) return false;

    try {
      await navigator.clipboard.writeText(text);
      setCopyLabel('已复制');
      window.setTimeout(() => setCopyLabel('一键复制文案'), 1800);
      return true;
    } catch {
      setCopyLabel('复制失败');
      window.setTimeout(() => setCopyLabel('一键复制文案'), 1800);
      return false;
    }
  }

  async function handlePublishAction() {
    const copied = await copyToClipboard();
    if (!copied) return;

    markPlanCopied();
    setNotice('文案已复制，已为你放入工作台。');
    setStep('workspace');
  }

  async function handleScheduleReminder() {
    const text = activeVariant?.body || '';
    if (!publishAt || !text) {
      setScheduleStatus('先选择提醒时间，再保存提醒。');
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/api/reminders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishAt, copyText: text })
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || '提醒设置失败');
      }
      setScheduleStatus(`设定成功。系统会在 ${formatTime(publishAt)} 提醒你${activePlatform.publish}。`);
    } catch (err) {
      setScheduleStatus(err instanceof Error ? err.message : '提醒设置失败');
    }
  }

  async function handleWorkspaceCopy() {
    const copied = await copyToClipboard();
    if (!copied) return;

    markPlanCopied();
    saveCurrentPlanToHistory('copied');
    setNotice('\u6587\u6848\u5df2\u590d\u5236\uff0c\u5df2\u4e3a\u4f60\u653e\u5165\u5de5\u4f5c\u53f0');
    setStep('workspace');
  }

  function handleAuthSuccess(phone) {
    const cleanPhone = String(phone || '').trim();
    const existed = accounts.find(account => account.phone === maskPhone(cleanPhone));
    if (existed) {
      setCurrentAccountId(existed.id);
    } else {
      const account = {
        id: `account_${Date.now()}`,
        name: `创作者 ${cleanPhone.slice(-4)}`,
        phone: maskPhone(cleanPhone),
        isGuest: false
      };
      setAccounts(current => [...current.filter(item => !item.isGuest), account]);
      setCurrentAccountId(account.id);
    }
    setNotice('登录成功，已切换到新账号');
    setNotice('\u767b\u5f55\u6210\u529f');
    setStep(authReturnStep || 'form');
    setAuthReturnStep('form');
  }

  async function handleAuthSuccessPersisted(phone) {
    const cleanPhone = String(phone || '').trim();
    setAccountDataReady(false);

    try {
      const response = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, code: '111111' })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '登录失败');

      const account = {
        id: result.account.id,
        name: result.account.name,
        phone: result.account.phone,
        isGuest: false
      };

      setAccounts(current => {
        const withoutCurrent = current.filter(item => !item.isGuest && item.id !== account.id);
        return [account, ...withoutCurrent];
      });
      const restoredData = result.account.data || {};
      restoreAccountData(restoredData);
      setCurrentAccountId(account.id);
      setAccountDataReady(true);
      const restoredDay = getResolvedPlanDay(restoredData.workspaceState, restoredData.detailResult?.content_draft, restoredData.platform);
      const hasSavedPlan = hasRestorablePlan(restoredData);
      setNotice(
        hasSavedPlan
          ? `欢迎回来，已为你续接七步起号计划第 ${restoredDay} 步`
          : '\u767b\u5f55\u6210\u529f'
      );
      setStep(getAccountEntryStep(restoredData, authReturnStep || 'form'));
      setAuthReturnStep('form');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '登录失败，请稍后重试');
      setAccountDataReady(true);
    }
  }

  async function handleSwitchAccount(accountId) {
    const account = accounts.find(item => item.id === accountId);
    if (!account || account.isGuest) return;

    setAccountDataReady(false);
    try {
      const response = await fetch(`${API_BASE}/api/account-data/${accountId}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '读取账号数据失败');
      const restoredData = result.account.data || {};
      restoreAccountData(restoredData);
      setCurrentAccountId(accountId);
      setStep(getAccountEntryStep(restoredData, 'form'));
      if (hasRestorablePlan(restoredData)) {
        setNotice(`已切换账号，并续接第 ${getResolvedPlanDay(restoredData.workspaceState, restoredData.detailResult?.content_draft, restoredData.platform)} 步计划`);
      }
    } catch {
      setCurrentAccountId(accountId);
    } finally {
      setAccountDataReady(true);
    }
  }

  function handleOpenHistory(entry) {
    if (!entry) return;
    setPlatform(entry.platform || platform);
    setDetailResult(entry.detailResult || detailResult);
    setSelectedTrend(entry.trend || selectedTrend);
    setSelectedVariantIndex(Number(entry.selectedVariantIndex) || 0);
    setWorkspaceState({ ...initialWorkspaceState, ...(entry.workspaceState || {}) });
    setActiveHistoryId(entry.id);
    setHistoryDate(entry.date || '');
  }

  return (
    <div className={step === 'detail' ? 'min-h-screen bg-[#f5f5f5]' : 'min-h-screen bg-[#f9f9f9]'}>
      {notice ? (
        <div className="fixed left-1/2 top-4 z-[80] w-[calc(100%-32px)] max-w-[358px] -translate-x-1/2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg">
          {notice}
        </div>
      ) : null}

      {step === 'form' ? (
        <FormScreen
          error={error}
          form={form}
          loading={loading}
          loadingText={LOADING_MESSAGES[loadingIndex]}
          platform={platform}
          onGenerate={handleGenerateOverview}
          onBack={
            formReturnStep
              ? () => {
                  setStep(formReturnStep);
                  setFormReturnStep('');
                }
              : null
          }
          onPlatformChange={setPlatform}
          onUpdateForm={updateForm}
        />
      ) : null}

      {step === 'trends' ? (
        <TrendScreen
          error={error}
          form={form}
          loading={loading}
          loadingText={LOADING_MESSAGES[loadingIndex]}
          overviewResult={overviewResult}
          pendingTrendKey={pendingTrendKey}
          trends={trends}
          onBack={() => setStep('form')}
          onGenerate={handleTrendGenerate}
          onRefresh={handleGenerateOverview}
          onRetry={() => requestStrategy({ mode: 'full' })}
        />
      ) : null}

      {step === 'detail' ? (
        <DetailScreen
          activeHook={activeHook}
          activePlatform={activePlatform}
          activeVariant={activeVariant}
          copyLabel={copyLabel}
          detailResult={detailResult}
          error={error}
          form={form}
          loading={loading}
          loadingText={LOADING_MESSAGES[loadingIndex]}
          platform={platform}
          publishAt={publishAt}
          scheduleStatus={scheduleStatus}
          selectedTrend={selectedTrend}
          selectedVariantIndex={selectedVariantIndex}
          workspaceState={workspaceState}
          onBackToTrends={() => setStep('trends')}
          onCopy={handleWorkspaceCopy}
          onPlatformChange={handlePlatformChange}
          onRegenerate={() => handleRegenerateCopy(platform)}
          onSchedule={handleScheduleReminder}
          onSetPublishAt={setPublishAt}
          onSelectVariant={setSelectedVariantIndex}
        />
      ) : null}

      {step === 'workspace' ? (
        <ExecutionWorkspaceV2
          activePlatform={activePlatform}
          activeVariant={activeVariant}
          loading={loading}
          loadingText={LOADING_MESSAGES[loadingIndex]}
          onBackToDetail={() => setStep('detail')}
          onCreateAgain={() => {
            setFormReturnStep('workspace');
            setStep('form');
          }}
          onGenerateNextRound={handleGenerateNextRoundPlan}
          onGenerateOptimizedCopy={handleGenerateOptimizedCopy}
          onMarkComparisonDone={handleMarkComparisonDone}
          onOpenNextRoundSetup={handleOpenNextRoundSetup}
          onOpenProfile={() => setStep('profile')}
          historyDate={historyDate}
          onHistoryDateChange={setHistoryDate}
          onOpenHistory={handleOpenHistory}
          onWorkspaceStateChange={setWorkspaceState}
          strategyHistory={strategyHistory}
          workspaceState={workspaceState}
        />
      ) : null}

      {step === 'nextRound' ? (
        <NextRoundSetupScreen
          activePlatform={activePlatform}
          form={form}
          loading={loading}
          nextRoundPlan={workspaceState.nextRoundPlan}
          reviewInsight={workspaceState.reviewInsight}
          selectedTrend={selectedTrend}
          onBack={() => setStep('workspace')}
          onChooseNewTrend={handleChooseNewTrendForNextRound}
          onContinueTrend={handleContinuePreviousTrend}
        />
      ) : null}

      {step === 'profile' ? (
        <ProfileCenterV3
          activePlatform={activePlatform}
          activeVariant={activeVariant}
          accounts={accounts}
          currentAccount={activeAccount}
          onAddAccount={() => {
            setAuthReturnStep('profile');
            setStep('auth');
          }}
          onBackToWorkspace={() => setStep('workspace')}
          onCreateAgain={() => {
            setFormReturnStep('profile');
            setStep('form');
          }}
          onOpenReminder={() => {
            if (publishAt) {
              return 'show-current';
            }
            setStep('reminder');
            return 'go-setup';
          }}
          onSwitchAccount={handleSwitchAccount}
          publishAt={publishAt}
          trendsCount={trends.length}
          workspaceState={workspaceState}
        />
      ) : null}

      {step === 'reminder' ? (
        <ReminderSetupScreen
          activePlatform={activePlatform}
          onBack={() => setStep('profile')}
          onSave={handleScheduleReminder}
          onSetPublishAt={setPublishAt}
          publishAt={publishAt}
          scheduleStatus={scheduleStatus}
        />
      ) : null}

      {step === 'auth' ? (
        <AuthScreenV2
          onBack={authReturnStep === 'profile' ? () => setStep('profile') : null}
          onSuccess={handleAuthSuccessPersisted}
        />
      ) : null}
    </div>
  );
}

function FormScreen({
  error,
  form,
  loading,
  loadingText,
  platform,
  onBack,
  onGenerate,
  onPlatformChange,
  onUpdateForm
}) {
  const isPresetNiche = CATEGORY_OPTIONS.includes(form.niche);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#f9f9f9] text-[#1a1c1c]">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-center bg-[#f9f9f9]/80 px-4 backdrop-blur-md">
        {onBack ? (
          <button
            className="absolute left-4 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#3d4a3d] shadow-sm ring-1 ring-[#e8e8e8] transition active:scale-95"
            onClick={onBack}
            type="button"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        ) : null}
        <h1 className="text-lg font-extrabold tracking-tight text-zinc-900">星火KOC操盘手</h1>
      </header>

      <main className="flex-1 px-4 pb-32">
        <section className="pb-6 pt-8">
          <h2 className="text-2xl font-bold leading-8 text-[#1a1c1c]">欢迎！定制你的专属爆款策略</h2>
          <p className="mt-2 text-base font-normal leading-6 text-[#3d4a3d]">只需几秒，AI 引擎助你精准获客</p>
        </section>

        <section className="mb-6 rounded-2xl border border-[#dbe5df] bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#07c160]" />
            <h2 className="text-sm font-semibold text-gray-900">AI 操盘手会先做三件事</h2>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {['诊断账号阶段', '筛选可借势热点', '生成发布动作'].map(item => (
              <div className="rounded-xl bg-[#f6f8f7] px-2 py-2 text-center text-[11px] font-medium leading-4 text-[#3d4a3d]" key={item}>
                {item}
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-8">
          <ChoiceSection title="你的账号领域">
            <div className="flex flex-wrap gap-3">
              {CATEGORY_OPTIONS.map(item => (
                <Pill
                  key={item}
                  active={form.niche === item}
                  onClick={() => onUpdateForm('niche', item)}
                >
                  {item}
                </Pill>
              ))}
              <Pill active={!isPresetNiche} onClick={() => onUpdateForm('niche', '')}>
                其他领域
              </Pill>
            </div>
            {!isPresetNiche ? (
              <input
                className="mt-3 h-12 w-full rounded-xl border border-[#dbe5df] bg-white px-4 text-sm text-[#1a1c1c] placeholder:text-[#6c7b6c]/60 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
                onChange={event => onUpdateForm('niche', event.target.value)}
                placeholder="输入你的细分领域，比如：银发康养、本地餐饮、母婴营养"
                value={form.niche}
              />
            ) : null}
          </ChoiceSection>

          <ChoiceSection title="当前粉丝规模">
            <div className="grid grid-cols-3 gap-3">
              {FOLLOWER_OPTIONS.map(item => (
                <button
                  className={`flex h-[54px] items-center justify-center rounded-xl border text-sm font-semibold transition active:scale-95 ${
                    form.followers === item
                      ? 'border-[#07c160] bg-emerald-50 text-[#07c160]'
                      : 'border-[#e2e2e2] bg-white text-[#3d4a3d]'
                  }`}
                  key={item}
                  onClick={() => onUpdateForm('followers', item)}
                  type="button"
                >
                  {item}
                </button>
              ))}
            </div>
          </ChoiceSection>

          <ChoiceSection title="你想解决什么？">
            <textarea
              className="h-32 w-full resize-none rounded-xl border-0 bg-[#f3f3f3] p-4 text-sm leading-5 text-[#1a1c1c] placeholder:text-[#3d4a3d]/50 focus:ring-1 focus:ring-[#07c160]"
              onChange={event => onUpdateForm('painPoint', event.target.value)}
              placeholder="例如：不知道写什么，文案没互动..."
              value={form.painPoint}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {PAIN_OPTIONS.map(item => (
                <button
                  className="rounded-lg bg-[#f3f3f3] px-3 py-1.5 text-xs font-medium text-[#3d4a3d] transition hover:bg-[#eeeeee] active:scale-95"
                  key={item}
                  onClick={() => onUpdateForm('painPoint', item)}
                  type="button"
                >
                  {item}
                </button>
              ))}
            </div>
          </ChoiceSection>

          <ChoiceSection title="优先生成的平台">
            <div className="flex gap-2">
              {PLATFORM_OPTIONS.map(item => (
                <button
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition active:scale-95 ${
                    platform === item.value ? 'bg-[#1a1c1c] text-white' : 'bg-[#f3f3f3] text-[#3d4a3d]'
                  }`}
                  key={item.value}
                  onClick={() => onPlatformChange(item.value)}
                  type="button"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </ChoiceSection>

          {error ? <ErrorBox message={error} /> : null}
        </div>
      </main>

      <div className="fixed bottom-0 left-1/2 z-40 w-full max-w-md -translate-x-1/2 bg-[#f9f9f9]/90 p-4 shadow-[0_-8px_30px_rgba(0,0,0,0.04)] backdrop-blur-md">
        <button
          className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#07c160] text-lg font-semibold text-white shadow-[0_4px_14px_rgba(7,193,96,0.3)] transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-80"
          disabled={loading}
          onClick={onGenerate}
          type="button"
        >
          {loading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
          <span className="truncate">{loading ? loadingText : '生成专属方案'}</span>
        </button>
      </div>
    </div>
  );
}

function TrendScreen({
  error,
  form,
  loading,
  loadingText,
  overviewResult,
  pendingTrendKey,
  trends,
  onBack,
  onGenerate,
  onRefresh,
  onRetry
}) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#f9f9f9] pb-10 text-[#1a1c1c]">
      <TopBar onBack={onBack} title="星火KOC操盘手" />
      <main className="flex flex-1 flex-col gap-8 px-4 py-4">
        <section className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-100/50 p-5 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <div className="mb-3 flex items-center gap-2">
            <UserRound className="h-5 w-5 text-[#07c160]" />
            <h2 className="text-lg font-semibold leading-[26px] text-[#1a1c1c]">专属账号定位</h2>
          </div>
          <div className="rounded-lg bg-white/60 p-4 backdrop-blur-sm">
            <p className="text-sm font-normal leading-[22px] text-[#3d4a3d]">
              <strong className="font-semibold text-[#1a1c1c]">{form.niche}内容操盘建议：</strong>
              {overviewResult?.positioning || '围绕你的账号状态，先用垂直领域热点建立稳定辨识度，再用可复制的内容栏目持续养号。'}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-[#dbe5df] bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#07c160]" />
            <h2 className="text-base font-semibold text-gray-900">AI 筛选依据</h2>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <AgentSignal label="账号阶段" value={form.followers} />
            <AgentSignal label="内容领域" value={form.niche} />
            <AgentSignal label="当前卡点" value={form.painPoint || '选题转化'} />
          </div>
          <p className="mt-3 text-xs leading-5 text-[#6c7b6c]">
            下面每个热点都经过“是否贴合账号定位、是否能做成内容、是否适合当前平台”三步判断。
          </p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="flex items-center gap-2 text-xl font-semibold leading-7 text-[#1a1c1c]">
            <Flame className="h-6 w-6 text-[#07c160]" />
            为你挖掘的实时热点
          </h2>

          {error ? <ErrorBox message={error} onRetry={onRetry} /> : null}

          <div className="flex flex-col gap-2">
            {trends.length ? (
              trends.map((trend, index) => (
                <TrendCard
                  key={`${trend.rank || index}-${trend.title}`}
                  loading={loading && pendingTrendKey === String(trend.rank || trend.title)}
                  onGenerate={() => onGenerate(trend)}
                  trend={{ ...trend, rank: trend.rank || index + 1 }}
                />
              ))
            ) : (
              <EmptyState loading={loading} loadingText={loadingText} />
            )}
          </div>

          <div className="flex justify-center pt-2">
            <button
              className="flex items-center gap-2 rounded-full bg-[#f3f3f3] px-6 py-3 text-xs font-medium text-[#3d4a3d] shadow-sm transition hover:bg-[#eeeeee] active:scale-95"
              disabled={loading}
              onClick={onRefresh}
              type="button"
            >
              <RefreshCcw className={`h-[18px] w-[18px] ${loading ? 'animate-spin' : ''}`} />
              换一批热点
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

function DetailScreen({
  activeHook,
  activePlatform,
  activeVariant,
  copyLabel,
  detailResult,
  error,
  form,
  loading,
  loadingText,
  platform,
  publishAt,
  scheduleStatus,
  selectedTrend,
  selectedVariantIndex,
  workspaceState,
  onBackToTrends,
  onCopy,
  onPlatformChange,
  onRegenerate,
  onSchedule,
  onSelectVariant,
  onSetPublishAt
}) {
  const variants = detailResult?.content_variants?.length
    ? detailResult.content_variants
    : activeVariant
      ? [activeVariant]
      : [];
  const sevenDayPlan = Array.isArray(workspaceState?.sevenDayPlan) ? workspaceState.sevenDayPlan : [];
  const diagnosis = workspaceState?.diagnosis;
  const currentPlanDay = getResolvedPlanDay(workspaceState, activeVariant, platform);
  const planItems = sevenDayPlan.length ? sevenDayPlan : buildLocalSevenDayPlan(form);
  const currentPlanStep = planItems[currentPlanDay - 1] || planItems[0];
  const strategyDecision = detailResult?.strategy_decision || {};
  const previousCycleContext = workspaceState?.previousCycleContext;

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f5f5f5] pb-[148px] text-[#1a1c1c]">
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between bg-[#f5f5f5] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#07c160]/10 text-[#07c160]">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-[#07c160]">Spark KOC</span>
        </div>
        <button className="flex h-10 w-10 items-center justify-center rounded-full text-[#07c160]" type="button">
          <Flame className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-6 px-4 pt-4">
        <section className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-start gap-2 text-xs font-medium leading-5 text-[#3d4a3d]">
              <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-[#6c7b6c]" />
              <span className="min-w-0 whitespace-normal break-words">{detailResult?.positioning || '专属内容操盘方案'}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex w-fit shrink-0 items-center gap-1 rounded bg-[#07c160]/10 px-2 py-1 text-xs font-medium text-[#07c160]">
                <TrendingUp className="h-3.5 w-3.5" />
                {selectedTrend?.signal || '趋势热'}
              </span>
              <span className="min-w-0 truncate text-[13px] font-medium leading-5 text-[#1a1c1c]">#{selectedTrend?.title || '精选热点'}</span>
            </div>
          </div>
          <button
            className="flex shrink-0 items-center gap-1 rounded-full border border-[#bbcbba] px-3 py-1.5 text-xs font-medium text-[#3d4a3d] transition hover:bg-white"
            onClick={onBackToTrends}
            type="button"
          >
            <RefreshCcw className="h-4 w-4" />
            换个热点
          </button>
        </section>

        <section className="flex gap-2 overflow-x-auto pb-1">
          {PLATFORM_OPTIONS.map(item => (
            <button
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition active:scale-95 ${
                platform === item.value ? 'bg-[#1a1c1c] text-white' : 'bg-white text-[#3d4a3d]'
              }`}
              disabled={loading}
              key={item.value}
              onClick={() => onPlatformChange(item.value)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </section>

        <section className="rounded-[20px] bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <div>
            <h2 className="text-base font-semibold text-gray-900">七步起号作战计划</h2>
            <p className="mt-1 text-xs leading-4 text-[#6c7b6c]">
              初步诊断，基于你填写的领域、粉丝阶段、痛点和当前热点生成
            </p>
          </div>
          <p className="mt-3 text-sm leading-6 text-[#3d4a3d]">
            {diagnosis?.summary || '当前信息还不完整，所以这里是方向级判断。后续复盘数据越多，计划会越可靠。'}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2">
            <DiagnosisSignal label="阶段依据" value={diagnosis?.stage_reason || '根据粉丝阶段、账号领域和当前痛点判断，先做低成本内容验证。'} />
            <DiagnosisSignal label="当前卡点" value={diagnosis?.current_blocker || form?.painPoint || '缺少可连续复用的选题结构。'} />
            <DiagnosisSignal label="今日重点" value={diagnosis?.today_focus || currentPlanStep?.action || '先完成今天的发布与互动动作。'} />
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {planItems.map(item => {
              const isCurrent = Number(item.day) === currentPlanDay;
              return (
              <div
                className={`w-[220px] shrink-0 rounded-2xl p-3 ${
                  isCurrent ? 'bg-[#07c160]/10 ring-1 ring-[#07c160]/25' : 'bg-[#f6f8f7]'
                }`}
                key={item.day}
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#07c160] text-xs font-bold text-white">
                    {item.day}
                  </span>
                  <h3 className="truncate text-sm font-semibold text-gray-900">{item.theme}</h3>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#3d4a3d]">{item.action}</p>
                <p className="mt-2 text-[11px] leading-4 text-[#6c7b6c]">
                  判断信号：{getPlanSuccessSignal(item.day, platform)}
                </p>
              </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-[20px] border border-[#dbe5df] bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#07c160]" />
            <h2 className="text-base font-semibold text-gray-900">AI 写作决策</h2>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2">
            <AgentDecision
              label="当前步骤"
              text={`第 ${currentPlanDay} 步「${currentPlanStep.theme}」：${currentPlanStep.action || '按今天的作战动作推进，并用真实反馈判断下一步方向。'}`}
            />
            <AgentDecision
              label="借势理由"
              text={strategyDecision.why_this_trend || selectedTrend?.ai_judgment || `继续围绕“${selectedTrend?.title || '当前热点'}”推进，因为它能承接当前账号方向，并验证用户是否愿意互动。`}
            />
            <AgentDecision label="内容结构" text={strategyDecision.why_this_copy || `当前内容会优先服务第 ${currentPlanDay} 步目标：先完成今天该做的发布、互动或复盘动作，再决定是否放大这个热点。`} />
            {previousCycleContext ? (
              <AgentDecision
                label="顺延关系"
                text={strategyDecision.continuity_note || `上一轮已发布「${previousCycleContext.previousTitle}」，本轮继续围绕同一热点往下推进，不再重复旧观点。`}
              />
            ) : null}
            <AgentDecision label="验证目标" text={strategyDecision.validation_goal || getPlanSuccessSignal(currentPlanDay, platform)} />
            <AgentDecision label="平台适配" text={`当前版本会按${activePlatform.label}语感调整标题、正文节奏和互动钩子。`} />
          </div>
        </section>

        {previousCycleContext ? (
          <section className="rounded-[20px] border border-[#b7f0d2] bg-[#effcf5] p-4">
            <div className="flex items-center gap-2">
              <RefreshCcw className="h-4 w-4 text-[#07c160]" />
              <h2 className="text-base font-semibold text-gray-900">本轮正在承接上一轮</h2>
            </div>
            <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">
              上一轮：{previousCycleContext.previousTitle}。这一轮会沿着“{previousCycleContext.currentTrendTitle}”继续往下讲，
              重点承接复盘信号：{previousCycleContext.nextAction || previousCycleContext.reviewSuggestion || '继续验证用户互动质量'}。
            </p>
          </section>
        ) : null}

        <article className="relative overflow-hidden rounded-[20px] border border-white/50 bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#07c160]/5 blur-2xl" />
          <div className="relative z-10 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold leading-snug text-[#1a1c1c]">
                {activeVariant?.title || detailResult?.content_draft?.title || '内容正在准备中'}
              </h2>
            </div>

            {variants.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto">
                {variants.map((variant, index) => (
                  <button
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      selectedVariantIndex === index
                        ? 'bg-[#07c160] text-white'
                        : 'bg-[#f3f3f3] text-[#3d4a3d]'
                    }`}
                    key={`${variant.label || '版本'}-${index}`}
                    onClick={() => onSelectVariant(index)}
                    type="button"
                  >
                    {variant.label || `版本 ${index + 1}`}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="rounded-xl border border-[#dbe5df] bg-[#f6f8f7] px-3 py-2 text-xs leading-5 text-[#3d4a3d]">
              <span className="font-semibold text-gray-900">当前文案对应：</span>
              第 {currentPlanDay} 步「{currentPlanStep.theme}」。今天先完成这一步，再用真实反馈进入下一步。
            </div>

            <div className="min-h-[210px] rounded-xl bg-[#f9f9f9] p-4 text-sm font-normal leading-[22px] text-[#3d4a3d]">
              {loading ? (
                <InlineThinking text={loadingText} />
              ) : (
                <p className="whitespace-pre-wrap">{activeVariant?.body || '选择热点后，这里会生成可以直接发布的文案。'}</p>
              )}
            </div>

            {error ? <ErrorBox message={error} /> : null}

            <div className="grid grid-cols-1 gap-3">
              <InsightBlock
                icon={<AlarmPlus className="h-[18px] w-[18px]" />}
                label="建议发布时间"
                loading={loading}
                text={detailResult?.growth_strategy?.publish_time || '晚间 20:00-21:00'}
                tone="green"
              />
              <InsightBlock
                icon={<Lightbulb className="h-[18px] w-[18px]" />}
                label="互动引导技巧"
                loading={loading}
                text={activeHook || '在评论区抛出一个低门槛问题，引导用户分享自己的真实经历。'}
                tone="orange"
              />
              <div className="rounded-xl bg-white p-3">
                <label className="mb-2 block text-xs font-medium text-[#6c7b6c]">设置提醒时间</label>
                <input
                  className="h-10 w-full rounded-lg border border-[#bbcbba] bg-white px-3 text-sm text-[#1a1c1c] focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
                  onChange={event => onSetPublishAt(event.target.value)}
                  type="datetime-local"
                  value={publishAt}
                />
                <button
                  className="mt-3 flex h-11 w-full items-center justify-center rounded-full bg-[#07c160] text-sm font-semibold text-white transition active:scale-[0.98]"
                  onClick={onSchedule}
                  type="button"
                >
                  设定提醒，到点一键{activePlatform.publish}
                </button>
                {scheduleStatus ? <p className="mt-2 text-xs leading-5 text-[#3d4a3d]">{scheduleStatus}</p> : null}
              </div>
            </div>
          </div>
        </article>
      </main>

      <div className="fixed bottom-0 left-1/2 z-50 flex w-full max-w-md -translate-x-1/2 flex-col items-center rounded-t-[24px] border-t border-white/50 bg-white/90 px-4 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-4 shadow-[0_-8px_32px_rgba(0,0,0,0.06)] backdrop-blur-xl">
        <button
          className="group mb-4 flex items-center justify-center gap-1 text-xs font-medium text-[#6c7b6c] transition hover:text-[#07c160]"
          disabled={loading}
          onClick={onRegenerate}
          type="button"
        >
          <RefreshCcw className={`h-4 w-4 ${loading ? 'animate-spin' : 'transition group-hover:-rotate-180'}`} />
          对文案不满意？重新生成
        </button>
        <div className="flex w-full gap-3">
          <button
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#eeeeee] py-3.5 text-sm font-medium text-[#1a1c1c] transition active:scale-95"
            onClick={onSchedule}
            type="button"
          >
            <AlarmPlus className="h-5 w-5" />
            定时提醒
          </button>
          <button
            className="flex flex-[2] items-center justify-center gap-2 rounded-full bg-[#07c160] py-3.5 text-lg font-semibold text-white shadow-[0_4px_12px_rgba(7,193,96,0.3)] transition hover:bg-[#06ad56] active:scale-95 disabled:opacity-70"
            disabled={loading}
            onClick={onCopy}
            type="button"
          >
            <Clipboard className="h-5 w-5" />
            {copyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function ExecutionWorkspaceV2({
  activePlatform,
  activeVariant,
  historyDate,
  loading,
  loadingText,
  onBackToDetail,
  onCreateAgain,
  onGenerateNextRound,
  onGenerateOptimizedCopy,
  onHistoryDateChange,
  onMarkComparisonDone,
  onOpenNextRoundSetup,
  onOpenHistory,
  onOpenProfile,
  onWorkspaceStateChange,
  strategyHistory,
  workspaceState
}) {
  const [activePanel, setActivePanel] = useState('');
  const [showAgentLog, setShowAgentLog] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const taskRailRef = useRef(null);
  const completedFollowUps = workspaceState.completedFollowUps || [];
  const reviewMetrics = workspaceState.reviewMetrics || { likes: '', comments: '', saves: '' };
  const reviewSaved = Boolean(workspaceState.reviewSaved);
  const aiReviewSuggestion = workspaceState.reviewSuggestion || '';
  const reviewInsight = workspaceState.reviewInsight || null;
  const nextAction = workspaceState.nextAction || '';
  const diagnosis = workspaceState.diagnosis || null;
  const sevenDayPlan = Array.isArray(workspaceState.sevenDayPlan) ? workspaceState.sevenDayPlan : [];
  const agentLog = workspaceState.agentLog || '';
  const agentEvents = workspaceState.agentEvents || [];
  const optimizedDone = Boolean(workspaceState.optimizedCopyGeneratedAt);
  const comparisonDone = Boolean(workspaceState.comparisonDoneAt);
  const nextRoundPlan = workspaceState.nextRoundPlan || '';
  const setCompletedFollowUps = updater => {
    onWorkspaceStateChange(current => ({
      ...current,
      completedFollowUps:
        typeof updater === 'function' ? updater(current.completedFollowUps || []) : updater
    }));
  };
  const setReviewMetrics = updater => {
    onWorkspaceStateChange(current => ({
      ...current,
      reviewMetrics:
        typeof updater === 'function'
          ? updater(current.reviewMetrics || { likes: '', comments: '', saves: '' })
          : updater
    }));
  };
  const setReviewSaved = value => {
    onWorkspaceStateChange(current => ({
      ...current,
      reviewSaved: typeof value === 'function' ? value(Boolean(current.reviewSaved)) : value
    }));
  };
  const setReviewSuggestion = suggestion => {
    onWorkspaceStateChange(current => ({
      ...current,
      reviewSuggestion: suggestion
    }));
  };
  const setReviewInsight = insight => {
    onWorkspaceStateChange(current => ({
      ...current,
      reviewInsight: insight
    }));
  };
  const setNextAction = nextActionText => {
    onWorkspaceStateChange(current => ({
      ...current,
      nextAction: nextActionText
    }));
  };

  const metricFields = getReviewFields(activePlatform.value);
  const completedCount = completedFollowUps.length;
  const reviewDone = reviewSaved && metricFields.some(field => reviewMetrics[field.key]);
  const firstPublishDone = Boolean(workspaceState.copiedAt) || completedCount > 0 || reviewDone;
  const progressSteps = [
    { label: '定位确认', done: true },
    { label: '首条发布', done: firstPublishDone },
    { label: '互动跟进', done: completedCount >= 3, panel: 'engage' },
    { label: '数据复盘', done: reviewDone, panel: 'review' }
  ];
  const progress = progressSteps.filter(step => step.done).length;
  const reviewSuggestion = aiReviewSuggestion || buildReviewSuggestionV2(reviewMetrics, activePlatform.value);
  const interactionTotal = sumMetrics(reviewMetrics.likes, reviewMetrics.comments, reviewMetrics.saves);
  const currentPlanDay = getResolvedPlanDay(workspaceState, activeVariant, activePlatform.value);
  const todayPlan = sevenDayPlan[currentPlanDay - 1] || buildLocalSevenDayPlan()[currentPlanDay - 1];
  const nextPlan = sevenDayPlan[currentPlanDay] || null;
  const planTasks = buildPlanTaskEngine({
    activeVariant,
    comparisonDone,
    completedCount,
    firstPublishDone,
    nextRoundPlan,
    optimizedDone,
    reviewDone,
    reviewInsight,
    optimizing: loading,
    setActivePanel,
    onBackToDetail,
    onGenerateNextRound,
    onGenerateOptimizedCopy,
    onMarkComparisonDone,
    onOpenNextRoundSetup
  });
  const planProgress = planTasks.filter(task => task.done).length;

  useEffect(() => {
    const rail = taskRailRef.current;
    if (!rail) return;

    const currentCard = rail.querySelector(`[data-plan-step="${currentPlanDay}"]`);
    if (!currentCard) return;

    const left = currentCard.offsetLeft - rail.clientWidth / 2 + currentCard.clientWidth / 2;
    rail.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [currentPlanDay, planTasks.length]);
  const availableHistoryDates = Array.from(
    new Set((strategyHistory || []).map(item => item.date).filter(Boolean))
  ).sort((a, b) => b.localeCompare(a));
  const selectedHistoryDate = historyDate || new Date().toISOString().slice(0, 10);
  const filteredHistory = (strategyHistory || []).filter(item => item.date === selectedHistoryDate);

  const tasks = [
    {
      title: activeVariant?.title || '今日热点文案发布',
      platform: activePlatform.label,
      time: '今天 20:30',
      status: firstPublishDone ? '已复制' : '待复制',
      statusTone: firstPublishDone ? 'green' : 'gray',
      metric: firstPublishDone ? '准备发布' : '先复制文案',
      action: '查看文案',
      onClick: onBackToDetail
    },
    {
      title: '评论区置顶互动与私信引导',
      platform: activePlatform.label,
      time: '发布后 30 分钟',
      status: completedCount >= 3 ? '已完成' : '待执行',
      statusTone: completedCount >= 3 ? 'green' : 'gray',
      metric: `${completedCount}/3 已完成`,
      action: '去跟进',
      onClick: () => setActivePanel('engage')
    },
    {
      title: '填写发布数据并完成复盘',
      platform: activePlatform.label,
      time: '发布后 24 小时',
      status: reviewDone ? '已复盘' : '待复盘',
      statusTone: reviewDone ? 'green' : 'blue',
      metric: reviewDone ? '数据已保存' : '未录入',
      action: '去复盘',
      onClick: () => setActivePanel('review')
    }
  ];

  function toggleFollowUp(id) {
    onWorkspaceStateChange(current => {
      const existing = current.completedFollowUps || [];
      const next = existing.includes(id) ? existing.filter(item => item !== id) : [...existing, id];
      const reachedDone = next.length >= 3 && existing.length < 3;

      return {
        ...current,
        completedFollowUps: next,
        agentEvents: reachedDone
          ? pushAgentEvent(current.agentEvents, {
              type: 'engage',
              title: '首轮互动跟进已完成',
              detail: '置顶、回复、评论复用动作已完成，可以进入数据复盘。'
            })
          : current.agentEvents
      };
    });
  }

  async function handleSaveReviewWithAi() {
    const fallbackSuggestion = buildReviewSuggestionV2(reviewMetrics, activePlatform.value);
    setReviewLoading(true);

    try {
      const response = await fetch(`${API_BASE}/api/review-suggestion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: activePlatform.value,
          metrics: reviewMetrics,
          contentTitle: activeVariant?.title || '',
          contentBody: activeVariant?.body || ''
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '生成复盘建议失败');

      setReviewSuggestion(result.suggestion || fallbackSuggestion);
      setNextAction(result.nextAction || buildLocalNextAction(activeVariant, activePlatform.value));
      setReviewInsight({
        verdict: result.verdict || '继续测试',
        reason: result.reason || '',
        experiment: result.experiment || '',
        risk: result.risk || ''
      });
      onWorkspaceStateChange(current => ({
        ...current,
        agentEvents: pushAgentEvent(current.agentEvents, {
          type: 'review',
          title: `复盘判断：${result.verdict || '继续测试'}`,
          detail: result.reason || result.suggestion || fallbackSuggestion
        })
      }));
    } catch {
      setReviewSuggestion(fallbackSuggestion);
      setNextAction(buildLocalNextAction(activeVariant, activePlatform.value));
      setReviewInsight(buildLocalReviewInsight(reviewMetrics, activePlatform.value));
      onWorkspaceStateChange(current => ({
        ...current,
        agentEvents: pushAgentEvent(current.agentEvents, {
          type: 'review',
          title: '复盘判断已生成',
          detail: fallbackSuggestion
        })
      }));
    } finally {
      setReviewSaved(true);
      setReviewLoading(false);
      setActivePanel('');
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f6f8f7] pb-28 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBackToDetail}
          type="button"
        >
          <Clipboard className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">起号执行台</h1>
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-[#07c160]" type="button">
          <Bell className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-6 px-4 pt-4">
        <HistoryLookup
          date={selectedHistoryDate}
          entries={filteredHistory}
          total={strategyHistory?.length || 0}
          onDateChange={onHistoryDateChange}
          onOpen={onOpenHistory}
        />

        <section className="rounded-3xl bg-gradient-to-br from-[#07c160] to-[#009f78] p-5 text-white shadow-[0_16px_36px_rgba(7,193,96,0.22)]">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">Today Command Center</p>
          <h2 className="mt-2 text-2xl font-bold leading-8">
            {planProgress >= 7 ? '本轮起号动作已闭环' : `正在推进第 ${currentPlanDay} 步`}
          </h2>
          <p className="mt-2 text-sm leading-5 text-white/80">
            这里会同步发布、互动、复盘、优化和下一轮选题，做完一步，系统就推进一步。
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <DashboardMetric label="待完成" value={String(Math.max(0, 7 - planProgress))} />
            <DashboardMetric label="已完成" value={String(planProgress)} />
            <DashboardMetric compact label="平台" value={activePlatform.label} />
          </div>
        </section>

        <section className="rounded-2xl border border-[#dbe5df] bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#07c160]" />
            <h2 className="text-base font-semibold text-gray-900">AI 操盘提醒</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">
            {reviewDone
              ? (nextAction ? '已读取你的复盘数据，下一步会优先围绕高互动点生成优化方案。' : diagnosis?.today_focus || '已读取你的复盘数据，下一步会优先围绕高互动点生成优化方案。')
              : completedCount >= 3
                ? '互动跟进已完成，建议现在补充数据复盘，让系统判断下一条该放大还是换角度。'
                : diagnosis?.current_blocker
                  ? `当前卡点：${diagnosis.current_blocker}。先完成发布后的首轮互动，拿到第一批判断样本。`
                  : '当前重点是完成发布后的首轮互动，先把置顶评论、前 3 条回复和用户追问做完。'}
          </p>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">今日作战计划</h2>
              <p className="mt-1 text-xs leading-4 text-[#6c7b6c]">第 {currentPlanDay} 步 · {todayPlan?.theme || '发布与互动'}</p>
            </div>
            <span className="rounded-full bg-[#07c160]/10 px-2.5 py-1 text-[11px] font-semibold text-[#07c160]">
              {diagnosis?.stage || '初步判断'}
            </span>
          </div>
          <p className="mt-3 text-sm leading-6 text-[#3d4a3d]">{todayPlan?.action || '先完成今天这条内容发布，并观察评论区是否出现真实反馈。'}</p>
          <p className="mt-2 text-xs leading-5 text-[#6c7b6c]">
            判断信号：{getPlanSuccessSignal(currentPlanDay, activePlatform.value)}
          </p>
          <div className="mt-3 rounded-2xl bg-[#f6f8f7] p-3">
            <p className="text-xs font-semibold text-gray-900">下一步</p>
            <p className="mt-1 text-xs leading-5 text-[#6c7b6c]">
              {nextPlan ? `${nextPlan.theme}：${nextPlan.action}` : nextAction || '完成复盘后，系统会给出下一条优化方案。'}
            </p>
          </div>
          {agentLog ? <p className="mt-3 rounded-2xl bg-[#fffaf0] p-3 text-xs leading-5 text-[#6c7b6c]">{agentLog}</p> : null}
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">七步任务引擎</h2>
              <p className="mt-1 text-xs leading-4 text-[#6c7b6c]">每一步都有入口，做完后自动推进下一步</p>
            </div>
            <span className="rounded-full bg-[#07c160]/10 px-3 py-1 text-xs font-semibold text-[#07c160]">
              第 {currentPlanDay} 步
            </span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1 scroll-smooth" ref={taskRailRef}>
            {planTasks.map(task => (
              <PlanTaskCard current={task.step === currentPlanDay} key={task.step} task={task} />
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">发布任务</h2>
            <button className="text-xs font-semibold text-[#07c160]" onClick={onCreateAgain} type="button">
              新建计划
            </button>
          </div>
          {tasks.map(task => (
            <PublishTaskCard key={`${task.title}-${task.time}`} onClick={task.onClick} task={task} />
          ))}
        </section>

        <section className="grid grid-cols-2 gap-3">
          <DataTile label="点赞" value={reviewMetrics.likes || '--'} hint="复盘后展示" />
          <DataTile label="互动" value={interactionTotal || '--'} hint={activePlatform.value === 'moments' ? '点赞/评论' : '点赞/评论/收藏'} />
        </section>

        <section className="rounded-2xl border border-[#fff4e5] bg-[#fffaf0] p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff9800]/10 text-[#ff9800]">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-gray-900">AI 复盘判断</h2>
                {reviewInsight?.verdict ? (
                  <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#ff9800]">
                    {reviewInsight.verdict}
                  </span>
                ) : null}
              </div>
              {reviewInsight?.reason ? <p className="mt-2 text-xs leading-5 text-[#6c7b6c]">{reviewInsight.reason}</p> : null}
              <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">{reviewSuggestion}</p>
              {reviewInsight?.experiment ? (
                <p className="mt-2 rounded-xl bg-white/70 p-3 text-xs leading-5 text-[#3d4a3d]">
                  下一次小实验：{reviewInsight.experiment}
                </p>
              ) : null}
            </div>
          </div>
        </section>

        {nextAction ? (
          <section className="rounded-2xl border border-[#d8e2ff] bg-blue-50 p-4">
            <h2 className="text-base font-semibold text-gray-900">下一条优化方案</h2>
            <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">{nextAction}</p>
          </section>
        ) : null}

        {nextRoundPlan ? (
          <section className="rounded-2xl border border-[#dbe5df] bg-emerald-50 p-4">
            <h2 className="text-base font-semibold text-gray-900">下一轮选题计划</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#3d4a3d]">{nextRoundPlan}</p>
            <button
              className="mt-4 h-11 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white shadow-[0_8px_18px_rgba(7,193,96,0.18)]"
              onClick={onOpenNextRoundSetup}
              type="button"
            >
              开启下一轮养号计划
            </button>
          </section>
        ) : null}

        <section className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <button
            className="flex w-full items-center justify-between text-left"
            onClick={() => setShowAgentLog(current => !current)}
            type="button"
          >
            <span>
              <span className="block text-base font-semibold text-gray-900">点击查看 AI 操盘日志</span>
              <span className="mt-1 block text-xs leading-4 text-[#6c7b6c]">
                {agentEvents.length ? `已记录 ${agentEvents.length} 条判断` : '生成、复盘和推进动作会记录在这里'}
              </span>
            </span>
            <ChevronRight className={`h-5 w-5 text-[#9aa6a0] transition ${showAgentLog ? 'rotate-90' : ''}`} />
          </button>
          {showAgentLog ? <AgentTimeline events={agentEvents} embedded /> : null}
        </section>
      </main>

      {activePanel === 'engage' ? (
        <WorkspaceDrawer title="互动跟进" onClose={() => setActivePanel('')}>
          <div className="space-y-3">
            {[
              ['pin', '置顶第一条评论', `建议评论：${activeVariant?.interaction_hook || '你怎么看这个话题？评论区聊聊。'}`],
              ['reply', '发布后 10 分钟内回复前 3 条评论', '优先回复有真实经历的用户，用追问把对话继续拉长。'],
              ['reuse', '筛选 1 条高质量评论做二次内容', '把用户问题整理成明天的补充选题，形成连续发布感。']
            ].map(([id, title, text]) => (
              <FollowUpCheckItem
                checked={completedFollowUps.includes(id)}
                key={id}
                onToggle={() => toggleFollowUp(id)}
                text={text}
                title={title}
              />
            ))}
            <button
              className="mt-2 h-11 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white"
              onClick={() => setActivePanel('review')}
              type="button"
            >
              去做数据复盘
            </button>
          </div>
        </WorkspaceDrawer>
      ) : null}

      {activePanel === 'review' ? (
        <WorkspaceDrawer title="数据复盘" onClose={() => setActivePanel('')}>
          <p className="mb-3 text-sm leading-6 text-[#3d4a3d]">
            当前平台：{activePlatform.label}，只需要填写这个平台最关键的互动数据。
          </p>
          <div className="grid grid-cols-2 gap-3">
            {metricFields.map(field => (
              <MetricInput
                key={field.key}
                label={field.label}
                value={reviewMetrics[field.key]}
                onChange={value => {
                  setReviewSaved(false);
                  setReviewSuggestion('');
                  setReviewInsight(null);
                  setReviewMetrics(current => ({ ...current, [field.key]: value }));
                }}
              />
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-[#fffaf0] p-4">
            <p className="text-xs font-semibold text-[#ff9800]">复盘建议</p>
            <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">
              {reviewLoading ? 'AI 正在生成更贴合数据的复盘建议...' : reviewSuggestion}
            </p>
          </div>
          <button
            className="mt-4 h-11 w-full rounded-full bg-[#1a1c1c] text-sm font-semibold text-white disabled:opacity-70"
            disabled={reviewLoading}
            onClick={handleSaveReviewWithAi}
            type="button"
          >
            保存复盘并更新工作台
          </button>
        </WorkspaceDrawer>
      ) : null}

      {activePanel === 'compare' ? (
        <WorkspaceDrawer title="数据对比" onClose={() => setActivePanel('')}>
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#f6f8f7] p-4">
              <p className="text-xs font-semibold text-[#07c160]">对比结论</p>
              <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">
                {buildComparisonInsight(reviewMetrics, activePlatform.value)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <DataTile label="点赞" value={reviewMetrics.likes || '--'} hint="当前内容" />
              <DataTile label="评论" value={reviewMetrics.comments || '--'} hint="当前内容" />
              {activePlatform.value !== 'moments' ? <DataTile label="收藏" value={reviewMetrics.saves || '--'} hint="当前内容" /> : null}
              <DataTile label="互动" value={interactionTotal || '--'} hint="综合信号" />
            </div>
            <button
              className="h-11 w-full rounded-full bg-[#1a1c1c] text-sm font-semibold text-white"
              onClick={() => {
                onMarkComparisonDone();
                setActivePanel('');
              }}
              type="button"
            >
              记录对比结论
            </button>
          </div>
        </WorkspaceDrawer>
      ) : null}

      {activePanel === 'nextRound' ? (
        <WorkspaceDrawer title="下一轮选题" onClose={() => setActivePanel('')}>
          <div className="space-y-3">
            <div className="rounded-2xl bg-emerald-50 p-4">
              <p className="text-xs font-semibold text-[#07c160]">连续发布方向</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#3d4a3d]">
                {nextRoundPlan || '完成数据对比后，系统会把有效信号沉淀成下一轮连续选题。'}
              </p>
            </div>
            {nextRoundPlan ? (
              <button
                className="h-11 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white"
                onClick={() => {
                  setActivePanel('');
                  onOpenNextRoundSetup();
                }}
                type="button"
              >
                开启下一轮养号计划
              </button>
            ) : null}
          </div>
        </WorkspaceDrawer>
      ) : null}

      <nav className="fixed bottom-0 left-1/2 z-50 flex h-20 w-full max-w-md -translate-x-1/2 items-center justify-around rounded-t-[24px] border-t border-gray-100 bg-white px-6 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-[#07c160]" type="button">
          <Search className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-bold">工作台</span>
        </button>
        <button
          className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-gray-400 transition active:scale-95"
          onClick={onOpenProfile}
          type="button"
        >
          <UserRound className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-medium">个人中心</span>
        </button>
      </nav>
    </div>
  );
}

function ExecutionWorkspaceScreen({ activePlatform, activeVariant, onBackToDetail, onCreateAgain }) {
  const [activePanel, setActivePanel] = useState('');
  const [reviewMetrics, setReviewMetrics] = useState({
    views: '',
    likes: '',
    comments: '',
    saves: ''
  });

  const tasks = [
    {
      title: activeVariant?.title || '今日热点文案发布',
      platform: activePlatform.label,
      time: '今天 20:30',
      status: '已复制',
      statusTone: 'green',
      metric: '待发布',
      action: '查看文案',
      panel: 'copy'
    },
    {
      title: '围绕同一热点补一条观点版',
      platform: activePlatform.label,
      time: '明天 12:00',
      status: '待生成',
      statusTone: 'orange',
      metric: '计划中',
      action: '去生成',
      panel: 'copy'
    },
    {
      title: '评论区置顶互动与私信引导',
      platform: activePlatform.label,
      time: '发布后 30 分钟',
      status: '待执行',
      statusTone: 'gray',
      metric: '未开始',
      action: '看指令',
      panel: 'engage'
    },
    {
      title: '填写发布数据并完成复盘',
      platform: activePlatform.label,
      time: '发布后 24 小时',
      status: '待复盘',
      statusTone: 'blue',
      metric: '未录入',
      action: '去复盘',
      panel: 'review'
    }
  ];

  const reviewSuggestion = buildReviewSuggestion(reviewMetrics);

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f6f8f7] pb-28 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBackToDetail}
          type="button"
        >
          <Clipboard className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">起号执行台</h1>
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-[#07c160]" type="button">
          <Bell className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-6 px-4 pt-4">
        <section className="rounded-3xl bg-gradient-to-br from-[#07c160] to-[#009f78] p-5 text-white shadow-[0_16px_36px_rgba(7,193,96,0.22)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">Today Command Center</p>
              <h2 className="mt-2 text-2xl font-bold leading-8">今天还有 2 件事要做</h2>
              <p className="mt-2 text-sm leading-5 text-white/80">
                已为你整理好发布节奏，先把已复制的内容发出去，再补一条同热点观点版。
              </p>
            </div>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/18">
              <TrendingUp className="h-6 w-6" />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <DashboardMetric label="待发布" value="2" />
            <DashboardMetric label="已完成" value="1" />
            <DashboardMetric compact label="下次提醒" value="20:30" />
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">起号方案进度</h2>
              <p className="mt-1 text-xs leading-4 text-[#6c7b6c]">把 AI 方案拆成每天可执行的小动作</p>
            </div>
            <span className="rounded-full bg-[#07c160]/10 px-3 py-1 text-xs font-semibold text-[#07c160]">50%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#e8e8e8]">
            <div className="h-full w-1/2 rounded-full bg-[#07c160]" />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {['定位确认', '首条发布', '互动跟进', '数据复盘'].map((item, index) => (
              <button
                className="flex flex-col items-center gap-2 text-center"
                key={item}
                onClick={() => {
                  if (index === 2) setActivePanel('engage');
                  if (index === 3) setActivePanel('review');
                }}
                type="button"
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    index < 2 ? 'bg-[#07c160] text-white' : 'bg-[#f3f3f3] text-[#6c7b6c]'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="text-[11px] font-medium leading-4 text-[#3d4a3d]">{item}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">发布任务</h2>
            <button className="text-xs font-semibold text-[#07c160]" onClick={onCreateAgain} type="button">
              新建计划
            </button>
          </div>
          {tasks.map(task => (
            <PublishTaskCard
              key={`${task.title}-${task.time}`}
              onClick={() => {
                if (task.panel === 'copy') onBackToDetail();
                if (task.panel === 'engage') setActivePanel('engage');
                if (task.panel === 'review') setActivePanel('review');
              }}
              task={task}
            />
          ))}
        </section>

        <section className="grid grid-cols-2 gap-3">
          <DataTile label="曝光" value={reviewMetrics.views || '--'} hint="发布后填写" />
          <DataTile
            label="互动"
            value={sumMetrics(reviewMetrics.likes, reviewMetrics.comments, reviewMetrics.saves) || '--'}
            hint="点赞/评论/收藏"
          />
        </section>

        <section className="rounded-2xl border border-[#fff4e5] bg-[#fffaf0] p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff9800]/10 text-[#ff9800]">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">AI 复盘建议</h2>
              <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">
                {reviewSuggestion}
              </p>
            </div>
          </div>
        </section>
      </main>

      {activePanel === 'engage' ? (
        <WorkspaceDrawer title="互动跟进" onClose={() => setActivePanel('')}>
          <div className="space-y-3">
            <FollowUpItem
              checked
              title="置顶第一条评论"
              text={`建议评论：${activeVariant?.interaction_hook || '你怎么看这个话题？评论区聊聊。'}`}
            />
            <FollowUpItem
              title="发布后 10 分钟内回复前 3 条评论"
              text="优先回复有真实经历的用户，用追问把对话继续拉长。"
            />
            <FollowUpItem
              title="筛选 1 条高质量评论做二次内容"
              text="把用户问题整理成明天的补充选题，形成连续发布感。"
            />
            <button
              className="mt-2 h-11 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white"
              onClick={() => setActivePanel('review')}
              type="button"
            >
              已完成互动，去做数据复盘
            </button>
          </div>
        </WorkspaceDrawer>
      ) : null}

      {activePanel === 'review' ? (
        <WorkspaceDrawer title="数据复盘" onClose={() => setActivePanel('')}>
          <div className="grid grid-cols-2 gap-3">
            <MetricInput label="曝光" value={reviewMetrics.views} onChange={value => setReviewMetrics(current => ({ ...current, views: value }))} />
            <MetricInput label="点赞" value={reviewMetrics.likes} onChange={value => setReviewMetrics(current => ({ ...current, likes: value }))} />
            <MetricInput label="评论" value={reviewMetrics.comments} onChange={value => setReviewMetrics(current => ({ ...current, comments: value }))} />
            <MetricInput label="收藏" value={reviewMetrics.saves} onChange={value => setReviewMetrics(current => ({ ...current, saves: value }))} />
          </div>
          <div className="mt-4 rounded-2xl bg-[#fffaf0] p-4">
            <p className="text-xs font-semibold text-[#ff9800]">复盘建议</p>
            <p className="mt-2 text-sm leading-6 text-[#3d4a3d]">{reviewSuggestion}</p>
          </div>
          <button
            className="mt-4 h-11 w-full rounded-full bg-[#1a1c1c] text-sm font-semibold text-white"
            onClick={() => setActivePanel('')}
            type="button"
          >
            保存复盘
          </button>
        </WorkspaceDrawer>
      ) : null}

      <nav className="fixed bottom-0 left-1/2 z-50 flex h-20 w-full max-w-md -translate-x-1/2 items-center justify-around rounded-t-[24px] border-t border-gray-100 bg-white px-6 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-[#07c160]" type="button">
          <Search className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-bold">工作台</span>
        </button>
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-gray-400" type="button">
          <UserRound className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-medium">个人中心</span>
        </button>
      </nav>
    </div>
  );
}

function HistoryLookup({ date, entries, onDateChange, onOpen, total }) {
  return (
    <section className="rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">历史起号记录</h2>
          <p className="mt-1 text-xs leading-4 text-[#6c7b6c]">按日期查找过去保存的方案</p>
        </div>
        <input
          className="h-10 w-[138px] rounded-2xl border border-[#dbe5df] bg-[#f6f8f7] px-3 text-xs font-semibold text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
          onChange={event => onDateChange(event.target.value)}
          type="date"
          value={date}
        />
      </div>

      <div className="mt-3 flex items-center justify-between rounded-2xl bg-[#f6f8f7] px-3 py-2 text-xs text-[#6c7b6c]">
        <span>共保存 {total} 条方案</span>
        <span>{entries.length ? `${entries.length} 条匹配` : '暂无匹配'}</span>
      </div>

      {entries.length ? (
        <div className="mt-3 space-y-2">
          {entries.slice(0, 4).map(entry => (
            <button
              className="w-full rounded-2xl border border-[#edf1ee] bg-white p-3 text-left transition active:scale-[0.99]"
              key={entry.id}
              onClick={() => onOpen(entry)}
              type="button"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">
                  {entry.title || '未命名方案'}
                </span>
                <span className="shrink-0 rounded-full bg-[#07c160]/10 px-2 py-1 text-[11px] font-semibold text-[#07c160]">
                  {entry.platformLabel || '平台'}
                </span>
              </div>
              <p className="mt-1 line-clamp-1 text-xs text-[#6c7b6c]">
                {entry.trend?.title || entry.form?.niche || '历史方案'}
              </p>
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-2xl border border-dashed border-[#dbe5df] bg-[#f9fbfa] p-4 text-center text-sm text-[#6c7b6c]">
          这一天还没有保存过起号方案
        </div>
      )}
    </section>
  );
}

function AiInsightList({ items, title }) {
  return (
    <div className="rounded-2xl bg-[#f6f8f7] p-3">
      <div className="text-xs font-semibold text-gray-900">{title}</div>
      <div className="mt-2 space-y-1">
        {items.slice(0, 2).map(item => (
          <p className="text-[11px] leading-4 text-[#6c7b6c]" key={item}>
            {item}
          </p>
        ))}
      </div>
    </div>
  );
}

function AgentSignal({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl bg-[#f6f8f7] px-2 py-2">
      <div className="text-[11px] font-medium text-[#6c7b6c]">{label}</div>
      <div className="mt-1 truncate text-xs font-semibold text-gray-900">{value}</div>
    </div>
  );
}

function DiagnosisSignal({ label, value }) {
  return (
    <div className="rounded-xl border border-[#dbe5df] bg-[#f9f9f9] px-3 py-2">
      <div className="text-[11px] font-semibold text-[#07c160]">{label}</div>
      <p className="mt-1 text-xs leading-5 text-[#3d4a3d]">{value}</p>
    </div>
  );
}

function AgentDecision({ label, text }) {
  return (
    <div className="rounded-xl bg-[#f6f8f7] p-3">
      <div className="text-xs font-semibold text-gray-900">{label}</div>
      <p className="mt-1 text-xs leading-5 text-[#3d4a3d]">{text}</p>
    </div>
  );
}

function PlanTaskCard({ current, task }) {
  return (
    <article
      data-plan-step={task.step}
      className={`flex w-[190px] shrink-0 flex-col justify-between rounded-2xl p-3 ${
        current ? 'bg-[#07c160]/10 ring-1 ring-[#07c160]/25' : 'bg-[#f6f8f7]'
      }`}
    >
      <div>
        <div className="flex items-center justify-between">
          <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
            task.done ? 'bg-[#07c160] text-white' : 'bg-white text-[#6c7b6c] ring-1 ring-[#dbe5df]'
          }`}>
            {task.done ? '✓' : task.step}
          </span>
          {current ? <span className="text-[11px] font-semibold text-[#07c160]">当前</span> : null}
        </div>
        <h3 className="mt-3 text-sm font-semibold leading-5 text-gray-900">{task.title}</h3>
        <p className="mt-1 text-xs leading-5 text-[#6c7b6c]">{task.desc}</p>
      </div>
      <button
        className="mt-3 flex h-9 items-center justify-center gap-1 rounded-full bg-[#1a1c1c] px-3 text-xs font-semibold text-white transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-70"
        disabled={task.loading}
        onClick={task.onClick}
        type="button"
      >
        {task.loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
        {task.action}
      </button>
    </article>
  );
}

function AgentTimeline({ embedded = false, events = [] }) {
  const visibleEvents = events.length
    ? events
    : [
        {
          id: 'empty-agent-log',
          at: new Date().toISOString(),
          title: '等待第一次操盘动作',
          detail: '生成方案、复制文案、完成复盘后，这里会记录系统每次判断。'
        }
      ];

  return (
    <section className={embedded ? 'mt-4 border-t border-[#eef1ef] pt-4' : 'rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]'}>
      {!embedded ? (
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#07c160]" />
          <h2 className="text-base font-semibold text-gray-900">AI 操盘日志</h2>
        </div>
      ) : null}
      <div className={embedded ? 'space-y-3' : 'mt-3 space-y-3'}>
        {visibleEvents.map(event => (
          <div className="border-l-2 border-[#07c160]/30 pl-3" key={event.id}>
            <div className="text-xs font-semibold text-gray-900">{event.title}</div>
            <p className="mt-1 text-xs leading-5 text-[#6c7b6c]">{event.detail}</p>
            <p className="mt-1 text-[10px] leading-4 text-[#9aa59f]">{formatTime(event.at).slice(0, 16)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function DashboardMetric({ compact = false, label, value }) {
  return (
    <div className="rounded-2xl bg-white/14 px-3 py-3 backdrop-blur-sm">
      <div className={`${compact ? 'text-base' : 'text-2xl'} font-bold leading-7`}>{value}</div>
      <div className="mt-1 text-[11px] font-medium text-white/75">{label}</div>
    </div>
  );
}

function ReminderSetupScreen({ activePlatform, onBack, onSave, onSetPublishAt, publishAt, scheduleStatus }) {
  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f6f8f7] pb-10 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-center bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="absolute left-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d]"
          onClick={onBack}
          type="button"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">设置定时提醒</h1>
      </header>

      <main className="px-4 pt-6">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#07c160]/10 text-[#07c160]">
              <AlarmPlus className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900">到点提醒你发布</h2>
              <p className="mt-2 text-sm leading-6 text-[#6c7b6c]">
                当前发布平台：{activePlatform.label}。设置后，系统会在指定时间提醒你复制并发布。
              </p>
            </div>
          </div>

          <label className="mt-6 block">
            <span className="text-sm font-semibold text-gray-900">提醒时间</span>
            <input
              className="mt-2 h-12 w-full rounded-2xl border border-[#dbe5df] bg-[#f6f8f7] px-4 text-sm text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
              onChange={event => onSetPublishAt(event.target.value)}
              type="datetime-local"
              value={publishAt}
            />
          </label>

          <button
            className="mt-5 h-12 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white shadow-[0_8px_18px_rgba(7,193,96,0.22)]"
            onClick={onSave}
            type="button"
          >
            保存提醒
          </button>

          {scheduleStatus ? (
            <p className="mt-3 rounded-2xl bg-[#f6f8f7] p-3 text-sm leading-6 text-[#3d4a3d]">{scheduleStatus}</p>
          ) : null}
        </section>
      </main>
    </div>
  );
}

function NextRoundSetupScreen({
  activePlatform,
  form,
  loading,
  nextRoundPlan,
  reviewInsight,
  selectedTrend,
  onBack,
  onChooseNewTrend,
  onContinueTrend
}) {
  const trendTitle = selectedTrend?.title || '上一轮验证过的热点方向';
  const reviewSignal = reviewInsight?.verdict || nextRoundPlan || '上一轮效果会作为本轮生成依据，继续帮你减少试错。';

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f6f8f7] pb-8 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-center bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="absolute left-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBack}
          type="button"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">开启下一轮养号计划</h1>
      </header>

      <main className="px-4 pt-6">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#07c160]/10 text-[#07c160]">
              <RefreshCcw className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#07c160]">Next Cycle</p>
              <h2 className="mt-1 text-2xl font-bold leading-8 text-gray-900">不用重填信息，直接续上</h2>
              <p className="mt-2 text-sm leading-6 text-[#6c7b6c]">
                账号领域、粉丝阶段和痛点已经保留。你只需要决定下一轮继续追这个方向，还是换一个新热点。
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#f6f8f7] p-3">
              <p className="text-xs font-medium text-[#6c7b6c]">账号领域</p>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">{form.niche || '未填写'}</p>
            </div>
            <div className="rounded-2xl bg-[#f6f8f7] p-3">
              <p className="text-xs font-medium text-[#6c7b6c]">发布平台</p>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">{activePlatform.label}</p>
            </div>
            <div className="rounded-2xl bg-[#f6f8f7] p-3">
              <p className="text-xs font-medium text-[#6c7b6c]">粉丝阶段</p>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">{form.followers || '未填写'}</p>
            </div>
            <div className="rounded-2xl bg-[#f6f8f7] p-3">
              <p className="text-xs font-medium text-[#6c7b6c]">核心痛点</p>
              <p className="mt-1 truncate text-sm font-semibold text-gray-900">{form.painPoint || '内容没互动'}</p>
            </div>
          </div>
        </section>

        <section className="mt-4 rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#07c160]" />
            <h2 className="text-lg font-bold text-gray-900">上一轮可承接的信号</h2>
          </div>
          <div className="mt-4 rounded-2xl bg-emerald-50 p-4">
            <p className="text-xs font-semibold text-[#07c160]">当前热点方向</p>
            <p className="mt-1 text-base font-bold leading-6 text-gray-900">#{trendTitle}</p>
          </div>
          <p className="mt-3 rounded-2xl bg-[#f6f8f7] p-4 text-sm leading-6 text-[#3d4a3d]">
            {reviewSignal}
          </p>
        </section>

        <section className="mt-4 rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <h2 className="text-lg font-bold text-gray-900">下一轮怎么走？</h2>
          <div className="mt-4 flex flex-col gap-3">
            <button
              className="flex min-h-[92px] w-full items-center justify-between gap-4 rounded-3xl bg-[#07c160] px-5 py-4 text-left text-white shadow-[0_10px_22px_rgba(7,193,96,0.22)] transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-80"
              disabled={loading}
              onClick={onContinueTrend}
              type="button"
            >
              <span>
                <span className="block text-base font-bold">沿着这个热点继续养号</span>
                <span className="mt-1 block text-xs leading-5 text-white/85">适合上一轮有互动、有收藏，想继续放大同一方向。</span>
              </span>
              {loading ? <LoaderCircle className="h-5 w-5 shrink-0 animate-spin" /> : <ChevronRight className="h-5 w-5 shrink-0" />}
            </button>

            <button
              className="flex min-h-[92px] w-full items-center justify-between gap-4 rounded-3xl border border-[#dbe5df] bg-[#f9f9f9] px-5 py-4 text-left text-gray-900 transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-70"
              disabled={loading}
              onClick={onChooseNewTrend}
              type="button"
            >
              <span>
                <span className="block text-base font-bold">重新选择一个热点方向</span>
                <span className="mt-1 block text-xs leading-5 text-[#6c7b6c]">适合上一轮信号一般，想换角度重新试一轮。</span>
              </span>
              {loading ? <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-[#07c160]" /> : <Search className="h-5 w-5 shrink-0 text-[#07c160]" />}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

function AuthScreenV2({ onBack, onSuccess }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');

  function sendCode() {
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入 11 位手机号');
      return;
    }
    setError('');
    window.alert('短信验证码：111111');
  }

  function submit() {
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入 11 位手机号');
      return;
    }
    if (code !== '111111') {
      setError('验证码错误，请输入 111111');
      return;
    }
    onSuccess(phone);
  }

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f6f8f7] pb-10 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-center bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        {onBack ? (
          <button
            className="absolute left-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d]"
            onClick={onBack}
            type="button"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        ) : null}
        <h1 className="text-lg font-bold text-gray-900">{mode === 'login' ? '手机号登录' : '手机号注册'}</h1>
      </header>

      <main className="px-4 pt-8">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="mb-6">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#07c160]/10 text-[#07c160]">
              <UserRound className="h-7 w-7" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">欢迎使用星火 KOC 操盘手</h2>
            <p className="mt-2 text-sm leading-6 text-[#6c7b6c]">登录后进入账号填报页，开始生成你的专属起号方案。</p>
          </div>

          <label className="block">
            <span className="text-sm font-semibold text-gray-900">手机号</span>
            <input
              className="mt-2 h-12 w-full rounded-2xl border border-[#dbe5df] bg-[#f6f8f7] px-4 text-sm text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
              inputMode="tel"
              maxLength={11}
              onChange={event => setPhone(event.target.value.replace(/\D/g, ''))}
              placeholder="请输入手机号"
              value={phone}
            />
          </label>

          <label className="mt-4 block">
            <span className="text-sm font-semibold text-gray-900">短信验证码</span>
            <div className="mt-2 flex gap-2">
              <input
                className="h-12 min-w-0 flex-1 rounded-2xl border border-[#dbe5df] bg-[#f6f8f7] px-4 text-sm text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
                inputMode="numeric"
                maxLength={6}
                onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
                placeholder="111111"
                value={code}
              />
              <button
                className="shrink-0 rounded-2xl bg-[#1a1c1c] px-4 text-sm font-semibold text-white"
                onClick={sendCode}
                type="button"
              >
                获取验证码
              </button>
            </div>
          </label>

          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

          <button
            className="mt-6 h-12 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white shadow-[0_8px_18px_rgba(7,193,96,0.22)]"
            onClick={submit}
            type="button"
          >
            {mode === 'login' ? '登录并开始' : '注册并开始'}
          </button>

          <button
            className="mt-4 w-full text-center text-sm font-semibold text-[#07c160]"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            type="button"
          >
            {mode === 'login' ? '没有账号？立即注册' : '已有账号？去登录'}
          </button>
        </section>
      </main>
    </div>
  );
}

function AuthScreen({ onBack, onSuccess }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');

  function sendCode() {
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入 11 位手机号');
      return;
    }
    setError('');
    window.alert('短信验证码：111111');
  }

  function submit() {
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入 11 位手机号');
      return;
    }
    if (code !== '111111') {
      setError('验证码错误，请输入 111111');
      return;
    }
    onSuccess(phone);
  }

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f6f8f7] pb-10 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-center bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="absolute left-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d]"
          onClick={onBack}
          type="button"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">{mode === 'login' ? '手机号登录' : '手机号注册'}</h1>
      </header>

      <main className="px-4 pt-8">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-gray-900">欢迎回来</h2>
            <p className="mt-2 text-sm leading-6 text-[#6c7b6c]">登录后可在个人中心切换账号，并同步查看执行数据。</p>
          </div>

          <label className="block">
            <span className="text-sm font-semibold text-gray-900">手机号</span>
            <input
              className="mt-2 h-12 w-full rounded-2xl border border-[#dbe5df] bg-[#f6f8f7] px-4 text-sm text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
              inputMode="tel"
              maxLength={11}
              onChange={event => setPhone(event.target.value.replace(/\D/g, ''))}
              placeholder="请输入手机号"
              value={phone}
            />
          </label>

          <label className="mt-4 block">
            <span className="text-sm font-semibold text-gray-900">短信验证码</span>
            <div className="mt-2 flex gap-2">
              <input
                className="h-12 min-w-0 flex-1 rounded-2xl border border-[#dbe5df] bg-[#f6f8f7] px-4 text-sm text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
                inputMode="numeric"
                maxLength={6}
                onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
                placeholder="111111"
                value={code}
              />
              <button
                className="shrink-0 rounded-2xl bg-[#1a1c1c] px-4 text-sm font-semibold text-white"
                onClick={sendCode}
                type="button"
              >
                获取验证码
              </button>
            </div>
          </label>

          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

          <button
            className="mt-6 h-12 w-full rounded-full bg-[#07c160] text-sm font-semibold text-white shadow-[0_8px_18px_rgba(7,193,96,0.22)]"
            onClick={submit}
            type="button"
          >
            {mode === 'login' ? '登录' : '注册并登录'}
          </button>

          <button
            className="mt-4 w-full text-center text-sm font-semibold text-[#07c160]"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            type="button"
          >
            {mode === 'login' ? '没有账号？立即注册' : '已有账号？去登录'}
          </button>
        </section>
      </main>
    </div>
  );
}

function ProfileCenterV3({
  accounts,
  activePlatform,
  activeVariant,
  currentAccount,
  onAddAccount,
  onBackToWorkspace,
  onCreateAgain,
  onOpenReminder,
  onSwitchAccount,
  publishAt,
  trendsCount,
  workspaceState
}) {
  const [profilePanel, setProfilePanel] = useState('');
  const completedFollowUps = workspaceState.completedFollowUps || [];
  const reviewMetrics = workspaceState.reviewMetrics || {};
  const reviewDone = Boolean(workspaceState.reviewSaved);
  const interactionTotal = sumMetrics(reviewMetrics.likes, reviewMetrics.comments, reviewMetrics.saves);
  const progress = 2 + (completedFollowUps.length >= 3 ? 1 : 0) + (reviewDone ? 1 : 0);

  function openReminder() {
    const result = onOpenReminder();
    if (result === 'show-current') setProfilePanel('提醒管理');
  }

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f3f5f4] pb-28 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBackToWorkspace}
          type="button"
        >
          <Search className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">个人中心</h1>
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-[#07c160]" onClick={openReminder} type="button">
          <Bell className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-5 px-4 pt-4">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#07c160] to-[#00a67a] text-2xl font-bold text-white">
              {currentAccount?.isGuest ? 'K' : currentAccount.name.slice(-1)}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-gray-900">{currentAccount?.name || '星火创作者'}</h2>
              <p className="mt-1 text-sm leading-5 text-[#6c7b6c]">{currentAccount?.phone || '未登录账号'} · {activePlatform.label}</p>
              <button
                className="mt-2 rounded-full bg-[#07c160]/10 px-3 py-1 text-xs font-semibold text-[#07c160]"
                onClick={() => setProfilePanel('切换账号')}
                type="button"
              >
                切换账号
              </button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-3 gap-3 rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileAsset label="草稿" value={activeVariant ? '1' : '0'} />
          <ProfileAsset label="热点" value={String(trendsCount || 0)} />
          <ProfileAsset label="互动" value={interactionTotal || '0'} />
        </section>

        <section className="rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <h2 className="text-base font-semibold text-gray-900">执行同步</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <MiniSyncCard label="起号进度" value={`${progress}/4`} done={progress >= 4} />
            <MiniSyncCard label="数据复盘" value={reviewDone ? '已保存' : '未完成'} done={reviewDone} />
            <MiniSyncCard label="点赞" value={reviewMetrics.likes || '--'} done={Boolean(reviewMetrics.likes)} />
            <MiniSyncCard label="评论" value={reviewMetrics.comments || '--'} done={Boolean(reviewMetrics.comments)} />
          </div>
        </section>

        <section className="rounded-3xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileMenuItem description="重新填写账号信息并生成新策略" icon={<Sparkles className="h-5 w-5" />} onClick={onCreateAgain} title="生成新方案" />
          <ProfileDivider />
          <ProfileMenuItem description="查看发布计划、互动跟进和复盘数据" icon={<TrendingUp className="h-5 w-5" />} onClick={onBackToWorkspace} title="我的起号执行台" />
          <ProfileDivider />
          <ProfileMenuItem
            description={publishAt ? `下次提醒：${formatTime(publishAt)}` : '暂未设置，点击去设置'}
            icon={<AlarmPlus className="h-5 w-5" />}
            onClick={openReminder}
            title="提醒管理"
          />
        </section>

        <section className="rounded-3xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileMenuItem description="手机号登录、注册与账号切换" icon={<UserRound className="h-5 w-5" />} onClick={() => setProfilePanel('切换账号')} title="账号管理" />
          <ProfileDivider />
          <ProfileMenuItem description="使用问题、功能建议、演示反馈" icon={<Lightbulb className="h-5 w-5" />} onClick={() => setProfilePanel('帮助与反馈')} title="帮助与反馈" />
          <ProfileDivider />
          <ProfileMenuItem description="Spark KOC Copilot MVP" icon={<Flame className="h-5 w-5" />} onClick={() => setProfilePanel('关于产品')} title="关于星火 KOC 操盘手" />
        </section>
      </main>

      {profilePanel ? (
        <WorkspaceDrawer title={profilePanel} onClose={() => setProfilePanel('')}>
          {profilePanel === '切换账号' ? (
            <div className="space-y-3">
              {accounts.map(account => (
                <button
                  className={`flex w-full items-center justify-between rounded-2xl p-4 text-left ${
                    account.id === currentAccount?.id ? 'bg-[#07c160]/10 text-[#07c160]' : 'bg-[#f6f8f7] text-gray-900'
                  }`}
                  key={account.id}
                  onClick={() => {
                    onSwitchAccount(account.id);
                    setProfilePanel('');
                  }}
                  type="button"
                >
                  <span>
                    <span className="block text-sm font-semibold">{account.name}</span>
                    <span className="mt-1 block text-xs text-[#6c7b6c]">{account.phone}</span>
                  </span>
                  {account.id === currentAccount?.id ? <span className="text-sm font-bold">当前</span> : null}
                </button>
              ))}
              <button className="h-11 w-full rounded-full bg-[#1a1c1c] text-sm font-semibold text-white" onClick={onAddAccount} type="button">
                添加 / 登录新账号
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#f6f8f7] p-4">
              <p className="text-sm leading-6 text-[#3d4a3d]">{getProfilePanelText(profilePanel, activePlatform.label, publishAt)}</p>
              <button className="mt-4 h-11 w-full rounded-full bg-[#1a1c1c] text-sm font-semibold text-white" onClick={() => setProfilePanel('')} type="button">
                返回个人中心
              </button>
            </div>
          )}
        </WorkspaceDrawer>
      ) : null}

      <nav className="fixed bottom-0 left-1/2 z-50 flex h-20 w-full max-w-md -translate-x-1/2 items-center justify-around rounded-t-[24px] border-t border-gray-100 bg-white px-6 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-gray-400 transition active:scale-95" onClick={onBackToWorkspace} type="button">
          <Search className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-medium">工作台</span>
        </button>
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-[#07c160]" type="button">
          <UserRound className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-bold">个人中心</span>
        </button>
      </nav>
    </div>
  );
}

function ProfileCenterV2({
  activePlatform,
  activeVariant,
  onBackToWorkspace,
  onCreateAgain,
  publishAt,
  trendsCount,
  workspaceState
}) {
  const [profilePanel, setProfilePanel] = useState('');
  const completedFollowUps = workspaceState.completedFollowUps || [];
  const reviewMetrics = workspaceState.reviewMetrics || {};
  const reviewDone = Boolean(workspaceState.reviewSaved);
  const interactionTotal = sumMetrics(reviewMetrics.likes, reviewMetrics.comments, reviewMetrics.saves);
  const progress = 2 + (completedFollowUps.length >= 3 ? 1 : 0) + (reviewDone ? 1 : 0);

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f3f5f4] pb-28 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBackToWorkspace}
          type="button"
        >
          <Search className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">个人中心</h1>
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full text-[#07c160]"
          onClick={() => setProfilePanel('提醒管理')}
          type="button"
        >
          <Bell className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-5 px-4 pt-4">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#07c160] to-[#00a67a] text-2xl font-bold text-white">
              K
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-gray-900">星火创作者</h2>
              <p className="mt-1 text-sm leading-5 text-[#6c7b6c]">默认发布平台：{activePlatform.label}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#07c160]/10 px-2.5 py-1 text-xs font-semibold text-[#07c160]">
                  起号进度 {progress}/4
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-600">
                  {reviewDone ? '已完成复盘' : '待复盘'}
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-3 gap-3 rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileAsset label="草稿" value={activeVariant ? '1' : '0'} />
          <ProfileAsset label="热点" value={String(trendsCount || 0)} />
          <ProfileAsset label="互动" value={interactionTotal || '0'} />
        </section>

        <section className="rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <h2 className="text-base font-semibold text-gray-900">执行同步</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <MiniSyncCard label="互动跟进" value={`${completedFollowUps.length}/3`} done={completedFollowUps.length >= 3} />
            <MiniSyncCard label="数据复盘" value={reviewDone ? '已保存' : '未完成'} done={reviewDone} />
            <MiniSyncCard label="点赞" value={reviewMetrics.likes || '--'} done={Boolean(reviewMetrics.likes)} />
            <MiniSyncCard label="评论" value={reviewMetrics.comments || '--'} done={Boolean(reviewMetrics.comments)} />
          </div>
        </section>

        <section className="rounded-3xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileMenuItem
            description="重新填写账号信息并生成新策略"
            icon={<Sparkles className="h-5 w-5" />}
            onClick={onCreateAgain}
            title="生成新方案"
          />
          <ProfileDivider />
          <ProfileMenuItem
            description="查看发布计划、互动跟进和复盘数据"
            icon={<TrendingUp className="h-5 w-5" />}
            onClick={onBackToWorkspace}
            title="我的起号执行台"
          />
          <ProfileDivider />
          <ProfileMenuItem
            description={publishAt ? `下次提醒：${formatTime(publishAt)}` : '暂无提醒，可在文案页设置'}
            icon={<AlarmPlus className="h-5 w-5" />}
            onClick={() => setProfilePanel('提醒管理')}
            title="提醒管理"
          />
        </section>

        <section className="rounded-3xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          {['账号设置', '帮助与反馈', '关于星火 KOC 操盘手'].map((title, index) => (
            <div key={title}>
              <ProfileMenuItem
                description={['管理资料、默认平台和偏好', '查看常见问题或提交建议', '查看产品版本和演示说明'][index]}
                icon={[<UserRound className="h-5 w-5" />, <Lightbulb className="h-5 w-5" />, <Flame className="h-5 w-5" />][index]}
                onClick={() => setProfilePanel(title)}
                title={title}
              />
              {index < 2 ? <ProfileDivider /> : null}
            </div>
          ))}
        </section>
      </main>

      {profilePanel ? (
        <WorkspaceDrawer title={profilePanel} onClose={() => setProfilePanel('')}>
          <div className="rounded-2xl bg-[#f6f8f7] p-4">
            <p className="text-sm leading-6 text-[#3d4a3d]">
              {getProfilePanelText(profilePanel, activePlatform.label, publishAt)}
            </p>
            <button
              className="mt-4 h-11 w-full rounded-full bg-[#1a1c1c] text-sm font-semibold text-white"
              onClick={() => setProfilePanel('')}
              type="button"
            >
              返回个人中心
            </button>
          </div>
        </WorkspaceDrawer>
      ) : null}

      <nav className="fixed bottom-0 left-1/2 z-50 flex h-20 w-full max-w-md -translate-x-1/2 items-center justify-around rounded-t-[24px] border-t border-gray-100 bg-white px-6 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <button
          className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-gray-400 transition active:scale-95"
          onClick={onBackToWorkspace}
          type="button"
        >
          <Search className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-medium">工作台</span>
        </button>
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-[#07c160]" type="button">
          <UserRound className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-bold">个人中心</span>
        </button>
      </nav>
    </div>
  );
}

function MiniSyncCard({ done, label, value }) {
  return (
    <div className="rounded-2xl bg-[#f6f8f7] p-3">
      <div className={`text-xs font-semibold ${done ? 'text-[#07c160]' : 'text-[#6c7b6c]'}`}>
        {label}
      </div>
      <div className="mt-2 text-lg font-bold text-gray-900">{value}</div>
    </div>
  );
}

function getProfilePanelText(title, platformLabel, publishAt) {
  if (title === '提醒管理') {
    return publishAt
      ? `当前已设置提醒：${formatTime(publishAt)}，到点后系统会提醒你去${platformLabel}发布。`
      : '当前还没有设置提醒。你可以回到文案页，在定时提醒区域选择时间。';
  }
  if (title === '账号设置') return `你当前的默认发布平台是 ${platformLabel}。后续可以在这里管理头像、昵称、默认平台和内容偏好。`;
  if (title === '帮助与反馈') return '这里会放常见问题、产品使用说明和反馈入口。MVP 阶段先保留为本地演示窗口。';
  return '星火 KOC 操盘手是一个帮助普通创作者完成选题、文案、发布提醒和数据复盘的起号执行工具。';
}

function ProfileCenterScreen({ activePlatform, onBackToWorkspace, onCreateAgain }) {
  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f3f5f4] pb-28 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-white/85 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBackToWorkspace}
          type="button"
        >
          <Search className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">个人中心</h1>
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-[#07c160]" type="button">
          <Bell className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-5 px-4 pt-4">
        <section className="rounded-3xl bg-white p-5 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#07c160] to-[#00a67a] text-2xl font-bold text-white">
              K
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-gray-900">星火创作者</h2>
              <p className="mt-1 text-sm leading-5 text-[#6c7b6c]">
                默认发布平台：{activePlatform.label}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#07c160]/10 px-2.5 py-1 text-xs font-semibold text-[#07c160]">
                  Lv.1 起号期
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-600">
                  KOC 操盘手
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-3 gap-3 rounded-3xl bg-white p-4 shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileAsset label="我的草稿" value="1" />
          <ProfileAsset label="收藏热点" value="5" />
          <ProfileAsset label="提醒任务" value="2" />
        </section>

        <section className="rounded-3xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileMenuItem
            description="继续生成新的热点方案"
            icon={<Sparkles className="h-5 w-5" />}
            onClick={onCreateAgain}
            title="生成新方案"
          />
          <ProfileDivider />
          <ProfileMenuItem
            description="查看发布计划和复盘数据"
            icon={<TrendingUp className="h-5 w-5" />}
            onClick={onBackToWorkspace}
            title="我的起号执行台"
          />
          <ProfileDivider />
          <ProfileMenuItem
            description="管理定时提醒与发布节奏"
            icon={<AlarmPlus className="h-5 w-5" />}
            title="提醒管理"
          />
        </section>

        <section className="rounded-3xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.04)]">
          <ProfileMenuItem
            description="账号资料、默认平台、偏好设置"
            icon={<UserRound className="h-5 w-5" />}
            title="账号设置"
          />
          <ProfileDivider />
          <ProfileMenuItem
            description="使用问题、功能建议、演示反馈"
            icon={<Lightbulb className="h-5 w-5" />}
            title="帮助与反馈"
          />
          <ProfileDivider />
          <ProfileMenuItem
            description="Spark KOC Copilot MVP"
            icon={<Flame className="h-5 w-5" />}
            title="关于星火 KOC 操盘手"
          />
        </section>
      </main>

      <nav className="fixed bottom-0 left-1/2 z-50 flex h-20 w-full max-w-md -translate-x-1/2 items-center justify-around rounded-t-[24px] border-t border-gray-100 bg-white px-6 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <button
          className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-gray-400 transition active:scale-95"
          onClick={onBackToWorkspace}
          type="button"
        >
          <Search className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-medium">工作台</span>
        </button>
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-[#07c160]" type="button">
          <UserRound className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-bold">个人中心</span>
        </button>
      </nav>
    </div>
  );
}

function ProfileAsset({ label, value }) {
  return (
    <div className="text-center">
      <div className="text-2xl font-bold leading-8 text-gray-900">{value}</div>
      <div className="mt-1 text-xs font-medium text-[#6c7b6c]">{label}</div>
    </div>
  );
}

function ProfileMenuItem({ description, icon, onClick, title }) {
  return (
    <button
      className="flex w-full items-center gap-3 px-4 py-4 text-left transition active:scale-[0.99]"
      onClick={onClick}
      type="button"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#07c160]/10 text-[#07c160]">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-gray-900">{title}</span>
        <span className="mt-0.5 block truncate text-xs leading-4 text-[#6c7b6c]">{description}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[#9aa6a0]" />
    </button>
  );
}

function ProfileDivider() {
  return <div className="mx-4 h-px bg-[#eef1ef]" />;
}

function PublishTaskCard({ onClick, task }) {
  const statusClass = {
    green: 'bg-[#07c160]/10 text-[#07c160]',
    orange: 'bg-orange-50 text-orange-600',
    blue: 'bg-blue-50 text-blue-600',
    gray: 'bg-[#f3f3f3] text-[#6c7b6c]'
  }[task.statusTone];

  return (
    <article className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${statusClass}`}>{task.status}</span>
            <span className="text-xs font-medium text-[#6c7b6c]">{task.platform}</span>
          </div>
          <h3 className="line-clamp-2 text-base font-semibold leading-6 text-gray-900">{task.title}</h3>
          <p className="mt-1 text-xs leading-4 text-[#6c7b6c]">
            {task.time} · {task.metric}
          </p>
        </div>
        <button
          className="shrink-0 rounded-full bg-[#1a1c1c] px-3 py-2 text-xs font-semibold text-white"
          onClick={onClick}
          type="button"
        >
          {task.action}
        </button>
      </div>
    </article>
  );
}

function DataTile({ hint, label, value }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)]">
      <p className="text-xs font-medium text-[#6c7b6c]">{label}</p>
      <div className="mt-2 text-2xl font-bold text-gray-900">{value}</div>
      <p className="mt-1 text-[11px] leading-4 text-[#6c7b6c]">{hint}</p>
    </div>
  );
}

function FollowUpCheckItem({ checked = false, onToggle, text, title }) {
  return (
    <button
      className="w-full rounded-2xl border border-[#e8e8e8] bg-[#fbfbfb] p-4 text-left transition active:scale-[0.99]"
      onClick={onToggle}
      type="button"
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
            checked ? 'bg-[#07c160] text-white' : 'bg-white text-[#6c7b6c] ring-1 ring-[#d9e2dc]'
          }`}
        >
          {checked ? '✓' : ''}
        </span>
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
          <p className="mt-1 text-sm leading-6 text-[#3d4a3d]">{text}</p>
        </div>
      </div>
    </button>
  );
}

function WorkspaceDrawer({ children, onClose, title }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30 px-0" onClick={onClose}>
      <section
        className="max-h-[78vh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white p-5 shadow-[0_-18px_50px_rgba(0,0,0,0.18)]"
        onClick={event => event.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#07c160]">Action Window</p>
            <h2 className="mt-1 text-xl font-bold text-gray-900">{title}</h2>
          </div>
          <button
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d]"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function FollowUpItem({ checked = false, text, title }) {
  return (
    <div className="rounded-2xl border border-[#e8e8e8] bg-[#fbfbfb] p-4">
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
            checked ? 'bg-[#07c160] text-white' : 'bg-white text-[#6c7b6c] ring-1 ring-[#d9e2dc]'
          }`}
        >
          {checked ? '✓' : ''}
        </span>
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
          <p className="mt-1 text-sm leading-6 text-[#3d4a3d]">{text}</p>
        </div>
      </div>
    </div>
  );
}

function MetricInput({ label, onChange, value }) {
  return (
    <label className="block rounded-2xl bg-[#f6f8f7] p-3">
      <span className="text-xs font-medium text-[#6c7b6c]">{label}</span>
      <input
        className="mt-2 h-10 w-full rounded-xl border border-[#dbe5df] bg-white px-3 text-base font-semibold text-gray-900 focus:border-[#07c160] focus:ring-1 focus:ring-[#07c160]"
        inputMode="numeric"
        onChange={event => onChange(event.target.value.replace(/\D/g, ''))}
        placeholder="0"
        type="text"
        value={value}
      />
    </label>
  );
}

function sumMetrics(...values) {
  const total = values.reduce((sum, value) => sum + (Number(value) || 0), 0);
  return total ? String(total) : '';
}

function getCurrentPlanDay(planStartedAt) {
  if (!planStartedAt) return 1;
  const start = new Date(planStartedAt);
  if (Number.isNaN(start.getTime())) return 1;
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  const diff = Math.floor((today.getTime() - start.getTime()) / 86400000) + 1;
  return Math.max(1, Math.min(7, diff));
}

function hasAnyReviewMetric(reviewMetrics = {}, platformValue = 'moments') {
  return getReviewFields(platformValue).some(field => Number(reviewMetrics[field.key]) > 0);
}

function getResolvedPlanDay(workspaceState = {}, activeVariant = null, platformValue = 'moments') {
  const completedFollowUps = workspaceState.completedFollowUps || [];
  const reviewMetrics = workspaceState.reviewMetrics || {};
  const hasReviewData = Boolean(workspaceState.reviewSaved) && hasAnyReviewMetric(reviewMetrics, platformValue);
  const hasCopiedOrPublished =
    Boolean(workspaceState.copiedAt) ||
    Boolean(workspaceState.publishedAt) ||
    completedFollowUps.length > 0 ||
    hasReviewData;
  const hasCompletedFollowUp = completedFollowUps.length >= 3 || hasReviewData;
  const hasAiReviewAction = hasReviewData && Boolean(workspaceState.reviewSuggestion || workspaceState.nextAction);
  const hasOptimizedCopy = Boolean(workspaceState.optimizedCopyGeneratedAt);
  const hasComparison = Boolean(workspaceState.comparisonDoneAt);
  const hasNextRoundPlan = Boolean(workspaceState.nextRoundPlan);

  if (!activeVariant) return 1;
  if (!hasCopiedOrPublished) return 1;
  if (!hasCompletedFollowUp) return 2;
  if (!hasReviewData) return 3;
  if (!hasAiReviewAction) return 4;
  if (!hasOptimizedCopy) return 5;
  if (!hasComparison) return 6;
  if (!hasNextRoundPlan) return 7;
  return 7;
}

function getPlanSuccessSignal(day, platformValue = 'moments') {
  const reviewText = platformValue === 'moments' ? '已保存点赞和评论' : '已保存点赞、评论和收藏';
  const signals = {
    1: '文案已复制，或已出现互动/复盘记录',
    2: '置顶评论、前 3 条回复、私信/评论引导全部完成',
    3: reviewText,
    4: '已生成复盘建议和下一条行动方向',
    5: '基于复盘建议完成一条优化版内容',
    6: '对比两条内容数据，明确保留角度和调整点',
    7: '形成可连续发布的栏目模板或下一轮选题'
  };

  return signals[Number(day)] || '完成当前步骤要求的关键动作';
}

function pushAgentEvent(events = [], event = {}) {
  const item = {
    id: `agent_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    at: new Date().toISOString(),
    type: event.type || 'decision',
    title: event.title || 'AI 操盘判断已更新',
    detail: event.detail || '系统已根据当前信息更新下一步动作。'
  };

  return [item, ...(Array.isArray(events) ? events : [])].slice(0, 30);
}

function buildPlanTaskEngine({
  activeVariant,
  comparisonDone,
  completedCount,
  firstPublishDone,
  nextRoundPlan,
  optimizedDone,
  optimizing,
  reviewDone,
  reviewInsight,
  setActivePanel,
  onBackToDetail,
  onGenerateNextRound,
  onGenerateOptimizedCopy,
  onMarkComparisonDone,
  onOpenNextRoundSetup
}) {
  return [
    {
      step: 1,
      title: '发布首条内容',
      desc: activeVariant ? '确认文案并复制发布' : '先生成可发布文案',
      done: firstPublishDone,
      action: firstPublishDone ? '查看文案' : '去复制',
      onClick: onBackToDetail
    },
    {
      step: 2,
      title: '完成互动跟进',
      desc: `置顶、回复、复用评论：${completedCount}/3`,
      done: completedCount >= 3 || reviewDone,
      action: '去跟进',
      onClick: () => setActivePanel('engage')
    },
    {
      step: 3,
      title: '录入复盘数据',
      desc: reviewDone ? '数据已保存' : '填写关键互动数据',
      done: reviewDone,
      action: reviewDone ? '查看复盘' : '去复盘',
      onClick: () => setActivePanel('review')
    },
    {
      step: 4,
      title: '读取复盘判断',
      desc: reviewInsight?.verdict || '让系统判断下一步',
      done: Boolean(reviewInsight),
      action: reviewInsight ? '看判断' : '先复盘',
      onClick: () => setActivePanel('review')
    },
    {
      step: 5,
      title: '生成优化版',
      desc: optimizing ? '正在把复盘结论写进新版文案' : optimizedDone ? '已根据复盘改写' : '用复盘结果反向生成',
      done: optimizedDone,
      action: optimizing ? '生成中...' : optimizedDone ? '查看新版' : '生成新版',
      loading: optimizing,
      onClick: optimizedDone ? onBackToDetail : onGenerateOptimizedCopy
    },
    {
      step: 6,
      title: '对比内容信号',
      desc: comparisonDone ? '对比结论已记录' : '判断该放大还是换角度',
      done: comparisonDone,
      action: comparisonDone ? '看对比' : '去对比',
      onClick: comparisonDone ? () => setActivePanel('compare') : () => setActivePanel('compare')
    },
    {
      step: 7,
      title: '生成下一轮选题',
      desc: nextRoundPlan ? '可开启下一轮养号' : '沉淀连续栏目方向',
      done: Boolean(nextRoundPlan),
      action: nextRoundPlan ? '开启下一轮' : '生成选题',
      onClick: nextRoundPlan ? onOpenNextRoundSetup : onGenerateNextRound
    }
  ];
}

function buildComparisonInsight(metrics = {}, platformValue = 'moments') {
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;

  if (!likes && !comments && !saves) {
    return '目前还没有可对比的数据。先完成一次复盘录入，再判断是放大、改写还是换角度。';
  }

  if (comments >= likes && comments >= 3) {
    return '评论信号更强，说明用户愿意表达。下一轮应优先做答疑、观点碰撞或评论区问题复用。';
  }

  if (platformValue !== 'moments' && saves > likes) {
    return '收藏信号更强，说明内容有工具价值。下一轮应放大清单、步骤、避坑和模板化表达。';
  }

  if (likes > 0 && comments < 2) {
    return '点赞有基础反馈，但讨论不够。下一轮需要降低评论门槛，用二选一或真实经历征集。';
  }

  return '当前内容有基础互动但信号不够尖锐。下一轮建议保留热点方向，重点测试更强开头。';
}

function buildNextRoundPlan({ activeVariant, form, platform, reviewInsight, selectedTrend }) {
  const platformText = PLATFORM_OPTIONS.find(item => item.value === platform)?.label || '当前平台';
  const trendTitle = selectedTrend?.title || activeVariant?.title || '当前热点';
  const niche = form?.niche || '当前领域';
  const verdict = reviewInsight?.verdict || '继续测试';

  return [
    `1. 复盘延展：围绕“${trendTitle}”做一条答疑版，承接上一条评论区问题。`,
    `2. 表达测试：在${platformText}发布一个“反差观点版”，验证用户是否更愿意评论。`,
    `3. 栏目沉淀：把${niche}内容固定成“热点 + 判断 + 行动建议”的连续栏目。`,
    `本轮依据：${verdict}，优先保留已被验证的信号，再测试一个新变量。`
  ].join('\n');
}

function getReviewFields(platformValue) {
  if (platformValue === 'moments') {
    return [
      { key: 'likes', label: '点赞' },
      { key: 'comments', label: '评论' }
    ];
  }

  return [
    { key: 'likes', label: '点赞' },
    { key: 'comments', label: '评论' },
    { key: 'saves', label: '收藏' }
  ];
}

function buildLocalDiagnosis(form, sourceData = {}) {
  return {
    score: 76,
    stage: '冷启动',
    summary:
      sourceData?.positioning ||
      `当前账号适合围绕“${form.niche || '垂直领域'}”做连续内容，用热点切入、用真实经验建立信任。`,
    strengths: [`${form.niche || '当前领域'}有持续内容需求`, '适合用热点做第一轮破圈测试'],
    risks: [form.painPoint || '内容方向容易发散', '需要更明确的评论区互动钩子']
  };
}

function buildLocalSevenDayPlan(form = {}) {
  const niche = form.niche || '当前领域';
  return [
    {
      day: 1,
      theme: '今日发布与首评',
      action: `发布当前生成的“${niche}”热点内容，发布后 30 分钟内完成置顶评论和前 3 条回复。`,
      success_signal: getPlanSuccessSignal(1)
    },
    {
      day: 2,
      theme: '数据复盘与二条优化',
      action: '录入第一条内容的点赞、评论和收藏，根据复盘建议生成第二条优化内容。',
      success_signal: getPlanSuccessSignal(2)
    },
    {
      day: 3,
      theme: '观点对照测试',
      action: '用同一热点做观点对照版，结尾使用二选一问题引导评论。',
      success_signal: getPlanSuccessSignal(3)
    },
    {
      day: 4,
      theme: '评论复用',
      action: '从前两条评论里挑一个真实问题，做成答疑型内容。',
      success_signal: getPlanSuccessSignal(4)
    },
    {
      day: 5,
      theme: '高互动角度放大',
      action: '把表现最好的角度改成清单、避坑或案例版，测试收藏与转发。',
      success_signal: getPlanSuccessSignal(5)
    },
    {
      day: 6,
      theme: '数据复盘',
      action: '录入点赞、评论和收藏，判断继续追热点还是换角度。',
      success_signal: getPlanSuccessSignal(6)
    },
    {
      day: 7,
      theme: '下一轮放大',
      action: '基于最高互动点，生成下一轮 3 条连续选题。',
      success_signal: getPlanSuccessSignal(7)
    }
  ];
}

function buildLocalNextAction(activeVariant, platformValue) {
  const title = activeVariant?.title || '当前话题';
  const platformText = platformValue === 'moments' ? '朋友圈' : platformValue === 'xiaohongshu' ? '小红书' : '视频号';
  return `下一条建议做“观点对照版”：围绕《${title}》提出一个更有反差的判断，再给出 3 个理由，结尾用“你更认同哪一种？”引导${platformText}互动。`;
}

function buildReviewSuggestionV2(metrics, platformValue) {
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;
  const interactions = likes + comments + saves;

  if (!interactions) {
    return platformValue === 'moments'
      ? '发布后填写点赞和评论，系统会帮你判断这条朋友圈适合继续追问、私聊转化，还是换一个表达角度。'
      : '发布后填写点赞、评论和收藏，系统会帮你判断这条内容是该继续放大，还是需要调整标题和互动钩子。';
  }

  if (comments >= likes && comments >= 3) {
    return '评论表现很好，说明话题有讨论欲。建议优先回复高质量评论，并把用户问题整理成下一条内容。';
  }

  if (platformValue !== 'moments' && saves > likes) {
    return '收藏表现突出，说明内容有实用价值。下一条可以做成清单、步骤或避坑合集，继续强化可收藏属性。';
  }

  if (likes > 0 && comments < 2) {
    return '点赞有反馈但评论偏少。下一条建议降低评论门槛，把结尾改成二选一问题或真实经历征集。';
  }

  return '数据已保存。建议保留当前热点方向，再测试一个更强开头和一个更明确的评论区问题。';
}

function buildLocalReviewInsight(metrics, platformValue) {
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;

  if (!likes && !comments && !saves) {
    return {
      verdict: '等待数据',
      reason: '还没有足够互动样本，先不要凭感觉判断内容方向。',
      experiment: '先完成一次发布和互动跟进，再看点赞、评论或收藏哪个信号更强。',
      risk: '没有数据就继续发，容易让账号方向越来越散。'
    };
  }

  if (comments >= likes && comments >= 3) {
    return {
      verdict: '强化评论',
      reason: '评论信号最强，说明这个话题能激发用户表达，适合把评论问题变成下一条内容。',
      experiment: '下一条用评论区真实问题做开头，测试答疑型内容能否带来更多追问。',
      risk: '如果不复用评论问题，会浪费已经出现的真实用户需求。'
    };
  }

  if (platformValue !== 'moments' && saves > likes) {
    return {
      verdict: '放大收藏',
      reason: '收藏高于点赞，说明内容有工具价值，下一条应该更像清单、步骤或避坑指南。',
      experiment: '下一条在标题里明确“保存备用”，测试收藏率是否继续提升。',
      risk: '继续写情绪观点，可能削弱已经被验证的实用价值。'
    };
  }

  return {
    verdict: '调整开头',
    reason: '有基础反馈但评论信号不够强，下一条需要降低互动门槛。',
    experiment: '结尾只保留一个二选一问题，测试评论率能否提升。',
    risk: '开放式提问太宽，用户可能只点赞不留言。'
  };
}

function buildReviewSuggestion(metrics) {
  const views = Number(metrics.views) || 0;
  const likes = Number(metrics.likes) || 0;
  const comments = Number(metrics.comments) || 0;
  const saves = Number(metrics.saves) || 0;
  const interactions = likes + comments + saves;

  if (!views && !interactions) {
    return '先按计划完成第一条发布。发布后补充曝光和互动数据，系统会判断是继续放大同类话题，还是切换新的热点角度。';
  }

  if (views > 0 && interactions / views >= 0.08) {
    return '这条内容互动率不错，说明选题和表达都能引发回应。建议继续围绕同一热点补一条观点版，并把评论区高频问题做成下一条内容。';
  }

  if (views > 0 && comments < 3) {
    return '曝光已经有了，但评论偏少。下一条建议把结尾改成更低门槛的问题，例如“你遇到过吗？”或“你更支持哪一种做法？”。';
  }

  if (saves > likes) {
    return '收藏表现相对更好，说明用户把它当成有用信息。下一条可以做成清单式、步骤式内容，继续强化实用价值。';
  }

  return '数据已记录。建议保留当前热点方向，再测试一个更强开头和一个更明确的评论区问题。';
}

function WorkspaceScreen({ activePlatform, activeVariant, onBackToDetail, onCreateAgain }) {
  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#f9f9f9] pb-28 text-[#1a1c1c]">
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between bg-white/80 px-4 shadow-sm shadow-black/5 backdrop-blur-md">
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f3f3f3] text-[#3d4a3d] transition active:scale-95"
          onClick={onBackToDetail}
          type="button"
        >
          <Clipboard className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-bold text-gray-900">星火KOC操盘手</h1>
        <button className="flex h-8 w-8 items-center justify-center rounded-full text-[#07c160]" type="button">
          <Bell className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-col gap-8 px-4 pt-4">
        <section className="flex flex-col gap-2">
          <div className="mb-2 flex items-end justify-between">
            <h2 className="text-xl font-semibold leading-7 text-[#1a1c1c]">创作进行时</h2>
            <span className="rounded-full bg-[#07c160]/10 px-2 py-1 text-xs font-medium text-[#07c160]">
              进行中
            </span>
          </div>

          <div className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold leading-[26px] text-[#1a1c1c]">
                  {activeVariant?.title || '已复制文案'}
                </h3>
                <p className="mt-1 text-sm leading-5 text-[#3d4a3d]">{activePlatform.label}内容已放入工作台</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#07c160]/10 text-[#07c160]">
                <Sparkles className="h-5 w-5" />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-xs font-medium text-[#3d4a3d]">
                <span>发布准备进度</span>
                <span className="font-semibold text-[#07c160]">100%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#e8e8e8]">
                <div className="h-full w-full rounded-full bg-[#07c160]" />
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold leading-7 text-[#1a1c1c]">数据概览</h2>
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="我的草稿" value="1" />
            <StatCard label="收藏热点" value="5" />
            <StatCard label="发布平台" value={activePlatform.label} small />
          </div>
        </section>

        <section className="flex flex-col gap-3 pb-8">
          <h2 className="text-xl font-semibold leading-7 text-[#1a1c1c]">核心功能区</h2>
          <div className="grid grid-cols-2 gap-3">
            <WorkspaceAction
              description="继续发现可借势话题"
              icon={<Flame className="h-6 w-6" />}
              onClick={onCreateAgain}
              title="寻找热点"
              tone="green"
            />
            <WorkspaceAction
              description="再生成一条新内容"
              icon={<Sparkles className="h-6 w-6" />}
              onClick={onBackToDetail}
              title="生成文案"
              tone="blue"
            />
            <WorkspaceAction
              description="查看刚刚复制的内容"
              icon={<Clipboard className="h-6 w-6" />}
              onClick={onBackToDetail}
              title="发布草稿"
              tone="gray"
            />
            <WorkspaceAction
              description="优化账号方向建议"
              icon={<UserRound className="h-6 w-6" />}
              onClick={onCreateAgain}
              title="账号诊断"
              tone="orange"
            />
          </div>
        </section>
      </main>

      <nav className="fixed bottom-0 left-1/2 z-50 flex h-20 w-full max-w-md -translate-x-1/2 items-center justify-around rounded-t-[24px] border-t border-gray-100 bg-white px-6 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-[#07c160]" type="button">
          <Search className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-bold">工作台</span>
        </button>
        <button className="flex h-16 w-16 flex-col items-center justify-center rounded-xl text-gray-400" type="button">
          <UserRound className="mb-1 h-6 w-6" />
          <span className="text-[10px] font-medium">个人中心</span>
        </button>
      </nav>
    </div>
  );
}

function StatCard({ label, small = false, value }) {
  return (
    <div className="flex min-h-[82px] flex-col items-center justify-center rounded-xl bg-white p-3 text-center shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
      <span className={`${small ? 'text-base' : 'text-2xl'} font-bold leading-8 text-[#1a1c1c]`}>{value}</span>
      <span className="mt-1 text-xs font-normal text-[#3d4a3d]">{label}</span>
    </div>
  );
}

function WorkspaceAction({ description, icon, onClick, title, tone }) {
  const toneClass = {
    green: 'bg-[#07c160]/10 text-[#07c160]',
    blue: 'bg-blue-50 text-blue-600',
    gray: 'bg-[#e8e8e8] text-[#3d4a3d]',
    orange: 'bg-orange-50 text-orange-600'
  }[tone];

  return (
    <button
      className="flex min-h-[150px] flex-col items-start gap-2 rounded-xl border border-transparent bg-white p-4 text-left shadow-[0_4px_16px_rgba(0,0,0,0.02)] transition hover:border-[#e8e8e8] active:scale-[0.98]"
      onClick={onClick}
      type="button"
    >
      <div className={`mb-2 flex h-12 w-12 items-center justify-center rounded-full ${toneClass}`}>{icon}</div>
      <span className="text-lg font-semibold leading-[26px] text-[#1a1c1c]">{title}</span>
      <span className="text-xs font-medium leading-4 text-[#3d4a3d]">{description}</span>
    </button>
  );
}

function ChoiceSection({ children, title }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-semibold leading-[26px] text-[#1a1c1c]">{title}</h3>
      {children}
    </section>
  );
}

function Pill({ active, children, onClick }) {
  return (
    <button
      className={`rounded-full border px-4 py-2 text-xs font-medium transition active:scale-95 ${
        active ? 'border-[#07c160] bg-emerald-50 text-[#07c160]' : 'border-[#e2e2e2] bg-white text-[#3d4a3d]'
      }`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function TopBar({ onBack, title }) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between bg-[#f9f9f9]/80 px-4 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <button
          className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#e2e2e2] text-[#3d4a3d]"
          onClick={onBack}
          type="button"
        >
          <UserRound className="h-4 w-4" />
        </button>
        <h1 className="text-lg font-extrabold tracking-tight text-zinc-900">{title}</h1>
      </div>
      <button className="flex h-10 w-10 items-center justify-center rounded-full text-[#07c160]" type="button">
        <Bell className="h-5 w-5" />
      </button>
    </header>
  );
}

function TrendCard({ loading, onGenerate, trend }) {
  const [showSignalInfo, setShowSignalInfo] = useState(false);
  const tone = getSignalTone(trend.signal);
  const aiJudgment = trend.ai_judgment || buildTrendAiJudgment(trend);
  const fitReason = trend.fit_reason || buildTrendFitReason(trend);

  return (
    <article className="flex flex-col gap-3 rounded-xl bg-white p-5 shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
      <div className="flex items-start gap-3">
        <button
          className={`inline-flex h-7 shrink-0 items-center rounded-md px-2.5 text-xs font-medium leading-none whitespace-nowrap ${tone}`}
          onClick={() => setShowSignalInfo(current => !current)}
          type="button"
        >
          {trend.signal || '趋势热'}
        </button>
        <h3 className="min-w-0 flex-1 text-lg font-semibold leading-[26px] text-[#1a1c1c]">#{trend.title}</h3>
      </div>
      {showSignalInfo ? (
        <div className="rounded-xl bg-[#f6f8f7] px-3 py-2 text-xs leading-5 text-[#3d4a3d]">
          {getSignalDefinition(trend.signal)}
        </div>
      ) : null}
      <p className="line-clamp-2 text-sm font-normal leading-5 text-[#3d4a3d]">{trend.summary}</p>
      {trend.angle ? <p className="text-xs leading-5 text-[#6c7b6c]">切入点：{trend.angle}</p> : null}
      <div className="grid grid-cols-1 gap-2 rounded-xl bg-[#f6f8f7] px-3 py-2 text-xs leading-5 text-[#3d4a3d]">
        <p>
          <span className="font-semibold text-gray-900">匹配理由：</span>
          {fitReason}
        </p>
        <p>
          <span className="font-semibold text-gray-900">AI 判断：</span>
          {aiJudgment}
        </p>
        {trend.decision_score ? (
          <p className="text-[11px] leading-4 text-[#6c7b6c]">适配度：{trend.decision_score}/100</p>
        ) : null}
      </div>
      <div className="mt-1 flex justify-end">
        <button
          className="flex items-center gap-1 text-xs font-medium text-[#07c160] transition hover:opacity-80 disabled:opacity-70"
          disabled={loading}
          onClick={onGenerate}
          type="button"
        >
          {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          一键生成文案
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </article>
  );
}

function InsightBlock({ icon, label, loading, text, tone }) {
  const isGreen = tone === 'green';

  return (
    <div
      className={`flex items-start gap-3 rounded-xl p-3 ${
        isGreen ? 'bg-[#07c160]/5' : 'border border-[#fff4e5] bg-[#fff4e5]/50'
      }`}
    >
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          isGreen ? 'bg-[#07c160]/10 text-[#07c160]' : 'bg-[#ff9800]/10 text-[#ff9800]'
        }`}
      >
        {loading ? <LoaderCircle className="h-[18px] w-[18px] animate-spin" /> : icon}
      </div>
      <div className="flex flex-col">
        <span className="mb-0.5 text-xs font-medium text-[#6c7b6c]">{label}</span>
        <span className={`text-sm font-medium leading-5 ${isGreen ? 'text-[#00471f]' : 'text-[#3d4a3d]'}`}>
          {loading ? '正在同步生成...' : text}
        </span>
      </div>
    </div>
  );
}

function InlineThinking({ text }) {
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center gap-3 text-center text-[#3d4a3d]">
      <LoaderCircle className="h-8 w-8 animate-spin text-[#07c160]" />
      <span className="text-sm font-medium">{text}</span>
    </div>
  );
}

function EmptyState({ loading, loadingText }) {
  return (
    <div className="rounded-xl bg-white p-8 text-center shadow-[0_4px_16px_rgba(0,0,0,0.02)]">
      {loading ? (
        <InlineThinking text={loadingText} />
      ) : (
        <div className="flex flex-col items-center gap-3 text-[#3d4a3d]">
          <Search className="h-8 w-8 text-[#07c160]" />
          <p className="text-sm">热点会展示在这里。</p>
        </div>
      )}
    </div>
  );
}

function ErrorBox({ message, onRetry }) {
  return (
    <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm leading-5 text-red-700">
      <p>{message}</p>
      {onRetry ? (
        <button className="mt-3 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white" onClick={onRetry} type="button">
          重试
        </button>
      ) : null}
    </div>
  );
}

function getSignalTone(signal = '') {
  if (signal.includes('规则')) return 'bg-yellow-50 text-yellow-600';
  if (signal.includes('话题')) return 'bg-green-50 text-green-600';
  if (signal.includes('案例')) return 'bg-blue-50 text-blue-600';
  if (signal.includes('新品')) return 'bg-orange-50 text-orange-600';
  return 'bg-blue-50 text-blue-600';
}

function extractTrendSubject(title = '') {
  return String(title || '这个热点')
    .replace(/^#/, '')
    .split(/[：:，,、\s]/)[0]
    .slice(0, 12) || '这个热点';
}

function buildTrendAiJudgment(trend = {}) {
  const signal = String(trend.signal || '');
  const title = String(trend.title || '');
  const summary = String(trend.summary || '');
  const subject = extractTrendSubject(title);

  if (signal.includes('规则') || /新规|监管|政策|封号|标准|合规/.test(`${title}${summary}`)) {
    return '适合做“避坑提醒 + 操作清单”，重点讲清规则变化影响谁、普通用户现在该怎么做，第一步先测试用户是否有焦虑和追问。';
  }

  if (signal.includes('案例') || /案例|品牌|门店|爆款|翻车|增长/.test(`${title}${summary}`)) {
    return `适合做“案例拆解”，把“${subject}”拆成用户能模仿的动作，第一步重点观察收藏和转发，判断这个方法论是否值得连续讲。`;
  }

  if (signal.includes('新品') || /新品|上新|升级|发布|测评|体验/.test(`${title}${summary}`)) {
    return '适合做“体验测评/对比清单”，用真实场景降低硬广感，第一步看评论区是否出现购买咨询、避坑问题或使用追问。';
  }

  if (signal.includes('话题') || /争议|讨论|吐槽|反差|焦虑/.test(`${title}${summary}`)) {
    return '适合做“观点碰撞”，用一个反差判断引导用户站队，第一步重点看评论质量，而不是只看点赞数量。';
  }

  return '适合做“趋势解读 + 行动建议”，先解释为什么现在变热，再给一个普通人能用的判断标准，验证这个方向能否持续追。';
}

function buildTrendFitReason(trend = {}) {
  const signal = String(trend.signal || '');
  const title = String(trend.title || '这个热点');

  if (signal.includes('规则')) return `“${title}”能解决用户怕踩坑的问题，适合用来建立可信度。`;
  if (signal.includes('案例')) return `“${title}”有明确对象可拆，适合转成普通人能模仿的方法。`;
  if (signal.includes('新品')) return `“${title}”有新鲜感和体验空间，适合用测评或对比吸引精准用户。`;
  if (signal.includes('话题')) return `“${title}”自带讨论欲，适合用观点表达拉起评论。`;
  return `“${title}”代表需求变化，适合用趋势解读测试账号方向。`;
}

function getSignalDefinition(signal = '') {
  if (signal.includes('规则')) return '规则热：平台规则、政策标准或行业要求发生变化，适合做“影响谁、怎么应对”的内容。';
  if (signal.includes('案例')) return '案例热：品牌、门店或人物案例正在被讨论，适合做复盘拆解和方法提炼。';
  if (signal.includes('话题')) return '话题热：讨论度和争议度较高，适合用观点表达引导评论互动。';
  if (signal.includes('新品')) return '新品热：产品、服务或功能有新动作，适合做体验、测评和避坑内容。';
  return '趋势热：用户需求或市场风向正在变化，适合做趋势解读和机会判断。';
}

function formatTime(value) {
  if (!value) return '';
  return value.replace('T', ' ');
}

function maskPhone(phone) {
  const value = String(phone || '').trim();
  if (!/^1\d{10}$/.test(value)) return value || '未登录账号';
  return `${value.slice(0, 3)}****${value.slice(-4)}`;
}

function isMobile() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export default App;
