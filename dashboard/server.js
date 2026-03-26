const express = require('express');
const path = require('path');
const fs = require('fs/promises');
const util = require('util');
const crypto = require('crypto');
const { exec } = require('child_process');
const fsSync = require('fs');
const os = require('os');
const { AbortController } = globalThis;

let dashboardBuildStamp = Date.now();
let buildInProgress = false;
let buildQueued = false;

const execAsync = util.promisify(exec);
const OPENCLAW_BIN = '/home/zakwhich/.npm-global/bin/openclaw';
const app = express();
app.use(express.json());
app.use((req, res, next) => {
  console.log('HTTP', req.method, req.url);
  next();
});
const PORT = process.env.PORT || 4040;
const HOST = process.env.HOST || '0.0.0.0';
const WORKSPACE = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'data');
const DEV_TASKS_PATH = path.join(DATA_DIR, 'dev_tasks.json');
const CREW_AGENTS_PATH = path.join(DATA_DIR, 'crew_agents.json');
const AGENT_CONTRACTS_PATH = path.join(DATA_DIR, 'agent_contracts.json');
const CREW_ACTIVITY_PATH = path.join(DATA_DIR, 'crew_activity.json');
const PHIL_POLICY_PATH = path.join(DATA_DIR, 'phil_policy.json');
const USAGE_LIMITS_PATH = path.join(DATA_DIR, 'usage_limits.json');
const WORK_STREAMS_PATH = path.join(DATA_DIR, 'work_streams.json');
const AGENT_RUNS_PATH = path.join(DATA_DIR, 'agent_runs.json');
const AGENT_EVENTS_PATH = path.join(DATA_DIR, 'agent_events.json');
const AGENT_MODEL_POLICY_PATH = path.join(DATA_DIR, 'agent_model_policy.json');
const MODEL_INVOCATIONS_PATH = path.join(DATA_DIR, 'model_invocations.json');
const CREW_CHAT_ROOMS_PATH = path.join(DATA_DIR, 'crew_chat_rooms.json');
const COORDINATOR_TASKS_PATH = path.join(DATA_DIR, 'coordinator_tasks.json');
const CREW_CHAT_MESSAGES_PATH = path.join(DATA_DIR, 'crew_chat_messages.json');
const CREW_CHAT_PERSONALITY_PATH = path.join(DATA_DIR, 'crew_chat_personality.json');
const CREW_CHAT_SETTINGS_PATH = path.join(DATA_DIR, 'crew_chat_settings.json');
const MODEL_ROUTING_POLICY_PATH = path.join(DATA_DIR, 'model_routing_policy.json');
const DISPATCH_LOG_PATH = path.join(DATA_DIR, 'dispatch_log.json');
const STAGE_FLOW = [
  { key: 'lead', label: 'Lead Builder', prev: null, next: 'reviewer' },
  { key: 'reviewer', label: 'Reviewer', prev: 'lead', next: 'ux' },
  { key: 'ux', label: 'UX Validator', prev: 'reviewer', next: 'qa' },
  { key: 'qa', label: 'QA', prev: 'ux', next: null },
];
const STAGE_MAP = STAGE_FLOW.reduce((acc, stage) => {
  acc[stage.key] = stage;
  return acc;
}, {});
const RETURN_LIMITS = {
  reviewer: 2,
  ux: 2,
  qa: 2,
};

const HOME_DIR = os.homedir();
const OPENCLAW_CONFIG_PATH = path.join(HOME_DIR, '.openclaw', 'openclaw.json');
const SUBAGENT_RUNS_PATH = path.join(HOME_DIR, '.openclaw', 'subagents', 'runs.json');
let GATEWAY_TOOLS_URL = 'http://127.0.0.1:18789/tools/invoke';
let GATEWAY_AUTH_TOKEN = process.env.OPENCLAW_GATEWAY_TOKEN || process.env.OPENCLAW_GATEWAY_AUTH_TOKEN || null;
const GATEWAY_TOOL_TIMEOUT_MS = 20000;
const SUBAGENT_RUN_POLL_MS = 1500;

function resolveGatewayHost(bind) {
  if (typeof bind === 'string') {
    if (bind === 'loopback' || bind === 'local' || bind === '127.0.0.1') return '127.0.0.1';
    if (bind === 'public' || bind === '0.0.0.0') return '0.0.0.0';
    return bind;
  }
  if (bind && typeof bind === 'object' && bind.address) return bind.address;
  return '127.0.0.1';
}

try {
  const gatewayConfigRaw = fsSync.readFileSync(OPENCLAW_CONFIG_PATH, 'utf8');
  const gatewayConfig = JSON.parse(gatewayConfigRaw);
  const gateway = gatewayConfig.gateway || {};
  const host = resolveGatewayHost(gateway.bind);
  const port = gateway.port || 18789;
  if (host && port) GATEWAY_TOOLS_URL = `http://${host}:${port}/tools/invoke`;
  if (!GATEWAY_AUTH_TOKEN && gateway.auth && gateway.auth.token) {
    GATEWAY_AUTH_TOKEN = gateway.auth.token;
  }
} catch (err) {
  console.warn('Unable to read OpenClaw gateway config:', err.message);
}

const ROLE_CONTRACTS = {
  researcher: {
    prompt: 'Investigate unknowns, gather evidence, and produce concise findings.',
    outputSchema: ['findings[]', 'sources[]', 'uncertainties[]', 'next_actions[]'],
    allowedTools: ['read', 'web_search', 'web_fetch'],
    restrictedTools: ['write', 'edit', 'exec'],
  },
  builder: {
    prompt: 'Implement scoped changes and report exact files/decisions/tests.',
    outputSchema: ['changes[]', 'files_modified[]', 'decisions[]', 'test_status'],
    allowedTools: ['read', 'write', 'edit', 'exec'],
    restrictedTools: ['web_search'],
  },
  reviewer: {
    prompt: 'Apply strict quality checks and either pass or return specific blockers.',
    outputSchema: ['status', 'issues[]', 'severity', 'recommended_fixes[]', 'confidence'],
    allowedTools: ['read'],
    restrictedTools: ['write', 'edit', 'exec'],
  },
  writer: {
    prompt: 'Package outputs into concise final deliverables for humans.',
    outputSchema: ['summary', 'deliverables[]', 'follow_ups[]'],
    allowedTools: ['read'],
    restrictedTools: ['write', 'edit', 'exec'],
  },
  'systems-auditor': {
    prompt: 'Audit system integrity, telemetry truthfulness, configuration risk, and documentation alignment.',
    outputSchema: ['findings[]', 'issues[]', 'severity', 'recommended_fixes[]', 'confidence'],
    allowedTools: ['read', 'exec'],
    restrictedTools: [],
  },
};

const WORKFLOW_TEMPLATES = {
  research: ['researcher', 'reviewer', 'writer'],
  build: ['researcher', 'builder', 'reviewer', 'writer'],
  hybrid: ['researcher', 'builder', 'reviewer', 'writer'],
  infrastructure: ['researcher', 'builder', 'systems-auditor', 'reviewer', 'writer'],
  'fast-patch': ['builder', 'reviewer', 'writer'],
};

const REVIEW_STRICTNESS_THRESHOLDS = {
  relaxed: 0.55,
  standard: 0.7,
  strict: 0.82,
};

const DEFAULT_GUARDRAILS = {
  maxIterations: 7,
  minConfidence: 0.68,
  parallelResearchMax: 2,
};


async function resolveContractForRole(role) {
  const contracts = await loadAgentContracts();
  const normalized = String(role || '').toLowerCase();
  return contracts.find((contract) => String(contract.subagentRole || '').toLowerCase() === normalized) || null;
}

async function loadAgentContracts() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(AGENT_CONTRACTS_PATH, 'utf8');
    return JSON.parse(payload);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function contractById(contracts, agentId) {
  return (contracts || []).find((c) => c.agentId === agentId) || null;
}

function normalizeCrewAgentsWithContracts(agents, contracts) {
  return (agents || []).map((agent) => {
    const contract = contractById(contracts, agent.id);
    if (!contract) return agent;
    return {
      ...agent,
      role: contract.crewRole || agent.role,
      subagentRole: contract.subagentRole || null,
      authorityLevel: contract.authorityLevel || null,
      preferredModel: contract.preferredModel || null,
      fallbackModels: contract.fallbackModels || [],
      human: !!contract.human,
      manualOnly: !!contract.manualOnly,
      operationalFunction: contract.primaryFunction || null,
      contractStatusLabel: contract.statusLabel || null,
      uiColor: contract.uiColor || null,
      contractReceivesFrom: contract.receivesFrom || [],
      contractHandsOffTo: contract.handsOffTo || [],
    };
  });
}

async function callGatewayTool(tool, args = {}, options = {}) {
  if (!GATEWAY_AUTH_TOKEN) throw new Error('Gateway auth token not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GATEWAY_TOOL_TIMEOUT_MS);
  try {
    const body = { tool, args, sessionKey: options.sessionKey || 'main' };
    const response = await fetch(GATEWAY_TOOLS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GATEWAY_AUTH_TOKEN}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Gateway tool ${tool} invocation failed (${response.status})`);
    const payload = await response.json();
    if (!payload?.ok) throw new Error(payload?.error?.message || 'Gateway tool returned an error');
    return payload.result;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`Gateway tool ${tool} invocation timed out`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function loadSubagentRuns() {
  try {
    const raw = await fs.readFile(SUBAGENT_RUNS_PATH, 'utf8');
    const payload = JSON.parse(raw);
    return payload?.runs || {};
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    console.warn('Failed to read subagent runs:', err.message);
    return {};
  }
}

async function waitForSubagentRun(runId, { timeoutMs = 180000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    const runs = await loadSubagentRuns();
    const entry = runs?.[runId];
    if (entry) {
      if (entry.endedAt) return entry;
      if (entry.outcome?.status && entry.outcome.status !== 'pending') return entry;
    }
    await new Promise((resolve) => setTimeout(resolve, SUBAGENT_RUN_POLL_MS));
  }
  throw new Error(`Timed out waiting for subagent run ${runId}`);
}

function formatTimestamp(ms) {
  if (ms == null) return null;
  const value = Number(ms);
  if (!Number.isFinite(value)) return null;
  try {
    return new Date(value).toISOString();
  } catch {
    return null;
  }
}

function mapSubagentOutcome(runRecord) {
  const status = String(runRecord?.outcome?.status || '').toLowerCase();
  const reason = String(runRecord?.endedReason || '').toLowerCase();
  if (status === 'ok') return 'completed';
  if (reason.includes('timeout') || status === 'timeout') return 'timeout';
  return 'failed';
}

function isTimeoutOutcome(outcome) {
  return outcome === 'timeout';
}

async function readMarkdown(filename) {
  try {
    const payload = await fs.readFile(path.join(WORKSPACE, filename), 'utf8');
    return payload.trim();
  } catch (err) {
    return `Unable to read ${filename}: ${err.message}`;
  }
}

async function refreshBuildStamp() {
  try {
    const appStat = await fs.stat(path.join(__dirname, 'public', 'app.js'));
    const htmlStat = await fs.stat(path.join(__dirname, 'public', 'index.html'));
    dashboardBuildStamp = Math.max(appStat.mtimeMs, htmlStat.mtimeMs);
  } catch {
    dashboardBuildStamp = Date.now();
  }
}

async function triggerDashboardBuild() {
  if (buildInProgress) {
    buildQueued = true;
    return;
  }
  buildInProgress = true;
  try {
    await execAsync('npm run build', { cwd: __dirname });
    await refreshBuildStamp();
  } catch (err) {
    console.error('Hot-reload build failed:', err.message);
  } finally {
    buildInProgress = false;
    if (buildQueued) {
      buildQueued = false;
      setTimeout(() => triggerDashboardBuild(), 150);
    }
  }
}

function setupHotReloadWatcher() {
  const watchTargets = [
    path.join(__dirname, 'src', 'app.jsx'),
    path.join(__dirname, 'public', 'index.html'),
  ];
  watchTargets.forEach((target) => {
    try {
      fsSync.watch(target, { persistent: false }, () => {
        triggerDashboardBuild();
      });
    } catch (err) {
      console.error('Hot-reload watch failed for', target, err.message);
    }
  });
}

async function gatewayStatus() {
  try {
    const { stdout } = await execAsync(`${OPENCLAW_BIN} gateway status --json`);
    return JSON.parse(stdout);
  } catch (err) {
    return { error: err.message };
  }
}

async function gitStatus() {
  try {
    const { stdout } = await execAsync(`cd ${WORKSPACE} && git status -sb`);
    return stdout.trim();
  } catch (err) {
    return err.message;
  }
}

async function serviceStatus(unit) {
  try {
    const { stdout } = await execAsync(`systemctl --user show ${unit} -p ActiveState,SubState --value`);
    const parts = String(stdout || '').trim().split('\n').filter(Boolean);
    return {
      activeState: parts[0] || 'unknown',
      subState: parts[1] || 'unknown',
    };
  } catch {
    return { activeState: 'unknown', subState: 'unknown' };
  }
}

async function backupStatus() {
  const backupRepo = '/home/zakwhich/openclaw-backups';
  try {
    const [{ stdout: logOut }, { stdout: cronOut }, svc] = await Promise.all([
      execAsync(`cd ${backupRepo} && git log -1 --date=iso --pretty=format:'%h|%ad|%s'`),
      execAsync('crontab -l'),
      serviceStatus('idris-dashboard.service'),
    ]);
    const [commit, at, subject] = String(logOut || '').trim().split('|');
    const cronLine = String(cronOut || '')
      .split('\n')
      .find((line) => line.includes('/home/zakwhich/openclaw-backups/backup-openclaw.sh'));
    return {
      ok: true,
      commit: commit || null,
      at: at || null,
      subject: subject || null,
      schedule: cronLine || null,
      dashboardService: svc,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function memoryEntries() {
  try {
    const dir = path.join(WORKSPACE, 'memory');
    const files = await fs.readdir(dir);
    const entries = [];
    for (const file of files) {
      const stats = await fs.stat(path.join(dir, file));
      entries.push({ file, mtime: stats.mtime.getTime() });
    }
    entries.sort((a, b) => b.mtime - a.mtime);
    const top = entries.slice(0, 6);
    const snapshots = [];
    for (const entry of top) {
      try {
        const contents = await fs.readFile(path.join(dir, entry.file), 'utf8');
        const preview = contents
          .split('\n')
          .slice(0, 6)
          .join('\n')
          .trim();
        snapshots.push({ file: entry.file, preview });
      } catch (err) {
        snapshots.push({ file: entry.file, preview: `Unable to read file: ${err.message}` });
      }
    }
    return snapshots;
  } catch (err) {
    return [{ file: 'memory', preview: `Unable to read memory directory: ${err.message}` }];
  }
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function loadDevTasks() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(DEV_TASKS_PATH, 'utf8');
    return JSON.parse(payload);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

async function saveDevTasks(tasks) {
  await ensureDataDir();
  await fs.writeFile(DEV_TASKS_PATH, JSON.stringify(tasks, null, 2));
}


async function loadCrewAgents() {
  await ensureDataDir();
  try {
    const [payload, contracts] = await Promise.all([
      fs.readFile(CREW_AGENTS_PATH, 'utf8'),
      loadAgentContracts(),
    ]);
    return normalizeCrewAgentsWithContracts(JSON.parse(payload), contracts);
  } catch (err) {
    if (err.code === 'ENOENT') return normalizeCrewAgentsWithContracts([], await loadAgentContracts());
    throw err;
  }
}

async function saveCrewAgents(items) {
  await ensureDataDir();
  await fs.writeFile(CREW_AGENTS_PATH, JSON.stringify(items, null, 2));
}

async function loadCrewActivity() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(CREW_ACTIVITY_PATH, 'utf8');
    return JSON.parse(payload);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function saveCrewActivity(items) {
  await ensureDataDir();
  await fs.writeFile(CREW_ACTIVITY_PATH, JSON.stringify(items, null, 2));
}

async function markCrewStatus(agentId, status, action, detail) {
  const [agents, activity] = await Promise.all([loadCrewAgents(), loadCrewActivity()]);
  const nowIso = new Date().toISOString();
  const idx = agents.findIndex((a) => a.id === agentId);
  if (idx >= 0) {
    agents[idx].status = status;
    agents[idx].lastSeenAt = nowIso;
  }
  activity.unshift({
    id: crypto.randomUUID(),
    agentId,
    action,
    detail,
    timestamp: nowIso,
  });
  if (activity.length > 300) activity.length = 300;
  await Promise.all([saveCrewAgents(agents), saveCrewActivity(activity)]);
}

async function markWorkflowRoleActivity(activeRole, detail) {
  const [agents, activity] = await Promise.all([loadCrewAgents(), loadCrewActivity()]);
  const nowIso = new Date().toISOString();
  const specialistIds = new Set(['researcher', 'builder', 'reviewer', 'writer']);
  for (const agent of agents) {
    if (specialistIds.has(agent.id)) {
      agent.status = agent.id === activeRole ? 'working' : 'idle';
      agent.lastSeenAt = nowIso;
    }
    if (agent.id === 'idris') {
      agent.status = 'working';
      agent.lastSeenAt = nowIso;
    }
  }
  activity.unshift({
    id: crypto.randomUUID(),
    agentId: 'idris',
    action: 'Coordinator dispatch',
    detail: `Idris accepted request then dispatched ${activeRole}${detail ? ` · ${detail}` : ''}`,
    timestamp: nowIso,
  });
  activity.unshift({
    id: crypto.randomUUID(),
    agentId: activeRole,
    action: 'Workflow stage executing',
    detail: detail || activeRole,
    timestamp: nowIso,
  });
  if (activity.length > 300) activity.length = 300;
  await Promise.all([saveCrewAgents(agents), saveCrewActivity(activity)]);
}

async function clearWorkflowRoleActivity(detail) {
  const [agents, activity] = await Promise.all([loadCrewAgents(), loadCrewActivity()]);
  const nowIso = new Date().toISOString();
  const specialistIds = new Set(['researcher', 'builder', 'reviewer', 'writer']);
  for (const agent of agents) {
    if (specialistIds.has(agent.id) || agent.id === 'idris') {
      agent.status = 'idle';
      agent.lastSeenAt = nowIso;
    }
  }
  activity.unshift({
    id: crypto.randomUUID(),
    agentId: 'idris',
    action: 'Workflow halted',
    detail: detail || 'Workflow moved to idle',
    timestamp: nowIso,
  });
  if (activity.length > 300) activity.length = 300;
  await Promise.all([saveCrewAgents(agents), saveCrewActivity(activity)]);
}

async function markCoordinatorIngress(routeLabel) {
  const [agents, activity] = await Promise.all([loadCrewAgents(), loadCrewActivity()]);
  const nowIso = new Date().toISOString();
  const specialistIds = new Set(['researcher', 'builder', 'reviewer', 'writer']);
  for (const agent of agents) {
    if (specialistIds.has(agent.id)) {
      agent.status = 'idle';
      agent.lastSeenAt = nowIso;
    }
    if (agent.id === 'idris') {
      agent.status = 'working';
      agent.lastSeenAt = nowIso;
    }
  }
  activity.unshift({
    id: crypto.randomUUID(),
    agentId: 'idris',
    action: 'Coordinator ingress',
    detail: routeLabel || 'Inbound request accepted by Idris',
    timestamp: nowIso,
  });
  if (activity.length > 300) activity.length = 300;
  await Promise.all([saveCrewAgents(agents), saveCrewActivity(activity)]);
}


async function loadJsonArray(pathName) {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(pathName, 'utf8');
    const parsed = JSON.parse(payload);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function saveJsonArray(pathName, rows) {
  await ensureDataDir();
  await fs.writeFile(pathName, JSON.stringify(rows, null, 2));
}

function setNoCacheHeaders(res) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.set('Surrogate-Control', 'no-store');
}

const loadWorkStreams = () => loadJsonArray(WORK_STREAMS_PATH);
const saveWorkStreams = (rows) => saveJsonArray(WORK_STREAMS_PATH, rows);
const loadAgentRuns = () => loadJsonArray(AGENT_RUNS_PATH);
const saveAgentRuns = (rows) => saveJsonArray(AGENT_RUNS_PATH, rows);
const loadAgentEvents = () => loadJsonArray(AGENT_EVENTS_PATH);
const saveAgentEvents = (rows) => saveJsonArray(AGENT_EVENTS_PATH, rows);
const loadModelInvocations = () => loadJsonArray(MODEL_INVOCATIONS_PATH);
const saveModelInvocations = (rows) => saveJsonArray(MODEL_INVOCATIONS_PATH, rows);
const loadCrewChatRooms = () => loadJsonArray(CREW_CHAT_ROOMS_PATH);
const saveCrewChatRooms = (rows) => saveJsonArray(CREW_CHAT_ROOMS_PATH, rows);
async function loadAgentModelPolicy() {
  await ensureDataDir();
  try {
    return JSON.parse(await fs.readFile(AGENT_MODEL_POLICY_PATH, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { roles: {} };
    throw err;
  }
}
const loadCoordinatorTasks = () => loadJsonArray(COORDINATOR_TASKS_PATH);
const saveCoordinatorTasks = (rows) => saveJsonArray(COORDINATOR_TASKS_PATH, rows);
const loadCrewChatMessages = () => loadJsonArray(CREW_CHAT_MESSAGES_PATH);
const saveCrewChatMessages = (rows) => saveJsonArray(CREW_CHAT_MESSAGES_PATH, rows);
const loadCrewChatPersonality = () => loadJsonArray(CREW_CHAT_PERSONALITY_PATH);
const saveCrewChatPersonality = (rows) => saveJsonArray(CREW_CHAT_PERSONALITY_PATH, rows);

const DEFAULT_CHAT_SETTINGS = {
  autopilotEnabled: false,
  paused: false,
  intensity: 35,
  minIntervalSec: 90,
  maxTurnsPerBurst: 4,
  cooldownSec: 120,
  socialMessagesPerHourLimit: 24,
  randomInitiationChance: 0.45,
  stopRequested: false,
  lastAutoRunAt: null,
  lastMessageAt: null,
};

async function loadCrewChatSettings() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(CREW_CHAT_SETTINGS_PATH, 'utf8');
    const parsed = JSON.parse(payload || '{}');
    return { ...DEFAULT_CHAT_SETTINGS, ...(parsed || {}) };
  } catch (err) {
    if (err.code === 'ENOENT') return { ...DEFAULT_CHAT_SETTINGS };
    throw err;
  }
}

async function saveCrewChatSettings(settings) {
  await ensureDataDir();
  await fs.writeFile(CREW_CHAT_SETTINGS_PATH, JSON.stringify({ ...DEFAULT_CHAT_SETTINGS, ...(settings || {}) }, null, 2));
}

function chicagoHourKey(iso) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
  }).formatToParts(new Date(iso));
  const g = (t) => parts.find((p) => p.type === t)?.value || '00';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}`;
}

const CHAT_BANNED_PATTERNS = [/(?:suicide|self-harm)/i, /(racial slur|hate speech)/i];

function moderateChatText(raw) {
  const text = String(raw || '').trim();
  if (!text) return { allowed: false, text: '', reasons: ['empty'] };
  const reasons = CHAT_BANNED_PATTERNS.filter((re) => re.test(text)).map((re) => String(re));
  if (reasons.length) return { allowed: false, text: '[message blocked by safety filter]', reasons };
  const sanitized = text.replace(/\s+/g, ' ').slice(0, 4000);
  return { allowed: true, text: sanitized, reasons: [] };
}

function normalizeMessageType(value) {
  return String(value || '').toLowerCase() === 'operational' ? 'operational' : 'social';
}

function isSyntheticCrewAgent(agent) {
  return !!(agent?.id && !agent?.human && !agent?.manualOnly);
}

function ensurePersonalityRows(personalityRows, agents) {
  const byId = new Map((personalityRows || []).map((r) => [r.agentId, r]));
  const nowIso = new Date().toISOString();
  const next = [];
  for (const agent of agents || []) {
    if (!agent?.id || !isSyntheticCrewAgent(agent)) continue;
    const current = byId.get(agent.id) || {};
    next.push({
      agentId: agent.id,
      displayName: agent.name || agent.id,
      role: agent.role || '',
      baseline: current.baseline || `${agent.name || agent.id} speaks in concise, in-character bridge crew style.`,
      evolvingSummary: current.evolvingSummary || 'No social evolution recorded yet.',
      memoryHistory: Array.isArray(current.memoryHistory) ? current.memoryHistory.slice(0, 40) : [],
      socialCount: Number(current.socialCount || 0),
      operationalCount: Number(current.operationalCount || 0),
      updatedAt: current.updatedAt || nowIso,
    });
  }
  return next;
}

function updatePersonalityWithMessage(row, message) {
  const next = { ...row };
  const kind = normalizeMessageType(message.type);
  if (kind === 'operational') next.operationalCount = Number(next.operationalCount || 0) + 1;
  else next.socialCount = Number(next.socialCount || 0) + 1;
  next.memoryHistory = Array.isArray(next.memoryHistory) ? next.memoryHistory : [];
  next.memoryHistory.unshift({
    at: message.timestamp,
    type: kind,
    summary: message.text.slice(0, 140),
  });
  if (next.memoryHistory.length > 40) next.memoryHistory.length = 40;
  const recentSocial = next.memoryHistory.filter((m) => m.type === 'social').slice(0, 5).map((m) => m.summary);
  next.evolvingSummary = recentSocial.length
    ? `Recent social tone: ${recentSocial.join(' | ')}`
    : 'Primarily operational communication so far.';
  next.updatedAt = new Date().toISOString();
  return next;
}

async function loadModelRoutingPolicy() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(MODEL_ROUTING_POLICY_PATH, 'utf8');
    return JSON.parse(payload);
  } catch (err) {
    if (err.code === 'ENOENT') {
      return {
        defaults: { primary: 'google-gemini-cli/gemini-3-flash-preview', fallbacks: ['google-gemini-cli/gemini-3-flash-preview', 'google-gemini-cli/gemini-3.1-pro-preview'] },
        crewChat: { primary: 'localphi', fallbacks: ['localmistral', 'haiku'] },
        roles: {
          researcher: { primary: 'google-gemini-cli/gemini-3-flash-preview', fallbacks: ['haiku', 'google-gemini-cli/gemini-2.5-flash'], tier: 'mid' },
          builder: { primary: 'google-gemini-cli/gemini-3-flash-preview', fallbacks: ['google-gemini-cli/gemini-3.1-pro-preview', 'localcode'], tier: 'heavy' },
          reviewer: { primary: 'google-gemini-cli/gemini-3.1-pro-preview', fallbacks: ['google-gemini-cli/gemini-3-flash-preview', 'google-gemini-cli/gemini-3-flash-preview'], tier: 'heavy' },
          writer: { primary: 'google-gemini-cli/gemini-3-flash-preview', fallbacks: ['haiku', 'google-gemini-cli/gemini-2.5-flash'], tier: 'mid' },
        },
      };
    }
    throw err;
  }
}

async function resolveRoleModel(role) {
  const normalized = String(role || '').toLowerCase();
  const contract = await resolveContractForRole(normalized);
  if (contract) {
    return {
      primary: contract.preferredModel || 'google-gemini-cli/gemini-3-flash-preview',
      fallbacks: contract.fallbackModels || [],
      tier: contract.authorityLevel || 'contract',
      source: 'agent_contracts',
      allowedTools: contract.allowedTools || [],
      disallowedTools: contract.disallowedTools || [],
    };
  }
  return {
    primary: 'google-gemini-cli/gemini-3-flash-preview',
    fallbacks: ['haiku', 'google-gemini-cli/gemini-3-flash-preview'],
    tier: 'default',
    source: 'default',
    allowedTools: [],
    disallowedTools: [],
  };
}


async function resolveCrewChatModel() {
  const policy = await loadModelRoutingPolicy();
  return policy?.crewChat || { primary: 'localphi', fallbacks: ['localmistral', 'haiku'] };
}

async function pickBuilderModel() {
  const builder = await resolveRoleModel('builder');
  return builder?.primary || 'google-gemini-cli/gemini-3-flash-preview';
}

function appendHistory(task, entry) {
  task.history = task.history || [];
  task.history.unshift({ timestamp: new Date().toISOString(), ...entry });
  task.updatedAt = new Date().toISOString();
}

function classifyCoordinatorMode(objective) {
  const text = String(objective || '').toLowerCase();
  const hasResearch = /(research|investigate|analy|compare|explore|summari|document)/.test(text);
  const hasBuild = /(build|implement|code|fix|refactor|deploy|ui|dashboard|api)/.test(text);
  const hasInfra = /(infra|infrastructure|config|telemetry|gateway|service|systemd|proxy|routing|model policy|audit)/.test(text);
  const fastPatch = /(small fix|quick fix|tiny fix|patch|hotfix)/.test(text);
  if (hasInfra) return 'infrastructure';
  if (fastPatch) return 'fast-patch';
  if (hasResearch && hasBuild) return 'hybrid';
  if (hasBuild) return 'build';
  if (hasResearch) return 'research';
  return 'hybrid';
}

function defaultPlanForMode(mode, objective) {
  const objectiveLine = String(objective || '').trim() || 'Task objective';
  if (mode === 'research') {
    return [
      `Clarify scope and key unknowns for: ${objectiveLine}`,
      'Gather evidence/sources and summarize findings',
      'Produce recommendations and explicit next actions',
    ];
  }
  if (mode === 'infrastructure') {
    return [
      `Audit system constraints and failure modes for: ${objectiveLine}`,
      'Implement the required infrastructure/configuration change',
      'Run systems audit, reviewer gate, and final synthesis',
    ];
  }
  if (mode === 'fast-patch') {
    return [
      `Implement quick patch for: ${objectiveLine}`,
      'Review the patch and verify no regression',
      'Summarize the fix and any follow-up',
    ];
  }
  if (mode === 'build') {
    return [
      `Define implementation plan for: ${objectiveLine}`,
      'Implement smallest viable slice',
      'Run validation, summarize changes, and define next step',
    ];
  }
  return [
    `Research critical unknowns for: ${objectiveLine}`,
    'Implement prototype / first deliverable slice',
    'Review outcomes, risks, and next execution step',
  ];
}

function doneCriteriaForMode(mode) {
  if (mode === 'research') return 'Findings, sources, uncertainties, and next actions are documented.';
  if (mode === 'infrastructure') return 'Infrastructure/configuration change implemented, audited, reviewed, and summarized.';
  if (mode === 'fast-patch') return 'Patch applied, reviewed, and summarized with any remaining follow-up.';
  if (mode === 'build') return 'Implementation changes completed, validated, and summarized with next step.';
  return 'Research findings captured and at least one validated implementation slice delivered.';
}

function createCoordinatorTask({ objective, mode, strictness = 'standard' }) {
  const now = new Date().toISOString();
  const finalMode = ['research', 'build', 'hybrid', 'infrastructure', 'fast-patch'].includes(mode) ? mode : classifyCoordinatorMode(objective);
  const workflow = [...(WORKFLOW_TEMPLATES[finalMode] || WORKFLOW_TEMPLATES.hybrid)];
  return ensureIdrisWorkflowOwnership({
    id: crypto.randomUUID(),
    task_id: `coord-${Date.now()}`,
    mode: finalMode,
    workflowFamily: finalMode,
    objective: String(objective || '').trim(),
    plan: defaultPlanForMode(finalMode, objective),
    workflow,
    workflow_state: {
      stageIndex: 0,
      loops: 0,
      transitions: [],
      stopReason: null,
    },
    strictness: REVIEW_STRICTNESS_THRESHOLDS[strictness] ? strictness : 'standard',
    guardrails: { ...DEFAULT_GUARDRAILS },
    tool_restrictions: ROLE_CONTRACTS,
    artifacts: [],
    status: 'planned',
    next_step: `Run ${workflow[0]} stage`,
    done_criteria: doneCriteriaForMode(finalMode),
    memory: {
      task_ledger: [],
      artifact_links: [],
      decisions: [],
      open_questions: [],
      review_history: [],
      durable_memory_candidates: [],
      durable_memory_promotions: [],
    },
    createdAt: now,
    updatedAt: now,
  });
}

function buildHandoffPacket(task, role, stepText) {
  const memory = task.memory || {};
  const basePacket = {
    task_id: task.task_id,
    role,
    objective: task.objective,
    mode: task.mode,
    step_text: stepText,
    context: {
      latest_decisions: (memory.decisions || []).slice(0, 6),
      open_questions: (memory.open_questions || []).slice(0, 6),
      artifact_links: (memory.artifact_links || []).slice(0, 10),
      prior_artifacts: (task.artifacts || []).slice(0, 5).map((a) => ({ id: a.id, role: a.role, confidence: a.output?.confidence ?? null })),
    },
    constraints: [
      `maxIterations=${task.guardrails?.maxIterations ?? DEFAULT_GUARDRAILS.maxIterations}`,
      `minConfidence=${task.guardrails?.minConfidence ?? DEFAULT_GUARDRAILS.minConfidence}`,
      `reviewStrictness=${task.strictness || 'standard'}`,
    ],
    acceptance_criteria: [task.done_criteria],
    tool_contract: ROLE_CONTRACTS[role] || null,
  };

  const roleSpecific = {
    researcher: {
      required_outputs: ['findings', 'sources', 'uncertainties', 'next_actions'],
      research_brief: {
        questions_to_answer: [stepText, `What constraints matter most for: ${task.objective}?`],
        evidence_expectation: 'Return grounded findings plus explicit uncertainties.',
      },
    },
    builder: {
      required_outputs: ['changes', 'files_modified', 'decisions', 'test_status'],
      implementation_brief: {
        target_change: stepText,
        file_focus: ['dashboard/server.js', 'dashboard/src/app.jsx'],
        ship_rule: 'Prefer minimal viable changes that preserve telemetry truth.',
      },
    },
    reviewer: {
      required_outputs: ['status', 'issues', 'severity', 'recommended_fixes'],
      review_brief: {
        review_target: stepText,
        pass_threshold: Math.max(REVIEW_STRICTNESS_THRESHOLDS[task.strictness || 'standard'] || 0.7, task.guardrails?.minConfidence ?? 0.68),
        must_check: ['correctness', 'telemetry truthfulness', 'workflow consistency'],
      },
    },
    writer: {
      required_outputs: ['summary', 'deliverables', 'follow_ups'],
      synthesis_brief: {
        audience: 'Zak',
        output_shape: 'human-readable summary with clear next step',
        emphasis: 'Summarize actual work completed without inflating status.',
      },
    },
  }[role] || { required_outputs: [], generic_brief: { task: stepText } };

  return {
    ...basePacket,
    role_specific: roleSpecific,
  };
}


function validateRoleOutputPacket(role, output) {
  const requiredByRole = {
    researcher: ['findings', 'sources', 'uncertainties', 'next_actions'],
    builder: ['changes', 'files_modified', 'decisions', 'test_status'],
    reviewer: ['status', 'issues', 'severity', 'recommended_fixes'],
    writer: ['summary', 'deliverables', 'follow_ups'],
    'systems-auditor': ['findings', 'issues', 'severity', 'recommended_fixes'],
  };
  const required = requiredByRole[role] || [];
  const result = output?.result && typeof output.result === 'object' ? output.result : null;
  const missing = [];
  if (!result) missing.push('result');
  for (const key of required) {
    if (!result || !(key in result)) missing.push(key);
  }
  if (output?.confidence === undefined || output?.confidence === null) missing.push('confidence');
  if (!Array.isArray(output?.assumptions)) missing.push('assumptions');
  if (!Array.isArray(output?.issues)) missing.push('issues');
  if (!('recommended_next_step' in (output || {}))) missing.push('recommended_next_step');
  return {
    ok: missing.length === 0,
    missing,
    role,
  };
}

function sanitizeWorkerText(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return '';
  if (text.includes('```')) {
    const fenceMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)```/);
    if (fenceMatch) text = fenceMatch[1].trim();
  }
  if (text && !text.startsWith('{') && !text.startsWith('[')) {
    const jIdx = text.indexOf('{');
    if (jIdx >= 0) text = text.slice(jIdx);
  }
  return text;
}

function buildWorkerOutput(role, rawText) {
  const cleaned = sanitizeWorkerText(rawText);
  let parsed = null;
  let outputReconstruction = false;
  try {
    parsed = JSON.parse(cleaned);
  } catch (_err) {
    outputReconstruction = true;
    parsed = buildRoleErrorOutput(
      role,
      'non-json',
      'Worker returned non-JSON output: ' + cleaned.slice(0, 200)
    );
    parsed.confidence = 0.2;
    parsed.issues = Array.isArray(parsed.issues) ? [...parsed.issues, 'non-json-worker-output'] : ['non-json-worker-output'];
  }
  return { parsed, cleaned, outputReconstruction };
}

// FW-015 Phase 3: Per-role prompt templates for spawned workers.
// Each role gets a minimal, schema-explicit prompt so the spawned openclaw agent
// knows exactly what JSON structure to return and doesn't hallucinate extra fields.
function buildRolePrompt(role, task, stepText) {
  switch (role) {
    case 'researcher':
      return [
        'Return ONLY valid JSON matching this schema exactly:',
        '{"result":{"findings":[],"sources":[],"uncertainties":[],"next_actions":[]},"confidence":0.0,"assumptions":[],"issues":[],"recommended_next_step":"..."}',
        `Objective: ${task.objective}`,
        `Step: ${stepText}`,
      ].join('\n');
    case 'builder':
      return [
        'Return ONLY valid JSON matching this schema exactly:',
        '{"result":{"changes":[],"files_modified":[],"decisions":[],"test_status":"pending"},"confidence":0.0,"assumptions":[],"issues":[],"recommended_next_step":"..."}',
        `Objective: ${task.objective}`,
        `Step: ${stepText}`,
      ].join('\n');
    case 'reviewer':
      return [
        'Return ONLY valid JSON matching this schema exactly:',
        '{"result":{"status":"pass","issues":[],"severity":"low","recommended_fixes":[]},"confidence":0.0,"assumptions":[],"issues":[],"recommended_next_step":"..."}',
        'Use status "pass" if quality is acceptable, "fail" if blockers exist.',
        `Objective: ${task.objective}`,
        `Step: ${stepText}`,
      ].join('\n');
    case 'writer':
      return [
        'Return ONLY valid JSON matching this schema exactly:',
        '{"result":{"summary":"","deliverables":[],"follow_ups":[]},"confidence":0.0,"assumptions":[],"issues":[],"recommended_next_step":"..."}',
        `Objective: ${task.objective}`,
        `Step: ${stepText}`,
      ].join('\n');
    case 'systems-auditor':
      return [
        'Return ONLY valid JSON matching this schema exactly:',
        '{"result":{"findings":[],"issues":[],"severity":"low","recommended_fixes":[]},"confidence":0.0,"assumptions":[],"issues":[],"recommended_next_step":"..."}',
        `Objective: ${task.objective}`,
        `Step: ${stepText}`,
      ].join('\n');
    default:
      return [
        'Return ONLY valid JSON matching this schema exactly:',
        '{"result":{},"confidence":0.0,"assumptions":[],"issues":[],"recommended_next_step":"..."}',
        `Objective: ${task.objective}`,
        `Step: ${stepText}`,
      ].join('\n');
  }
}

// FW-015 Phase 3: Per-role error fallback output when a spawned worker fails.
function buildRoleErrorOutput(role, workerOutcome, errMsg) {
  const base = {
    confidence: 0,
    assumptions: [],
    issues: [errMsg],
    recommended_next_step: workerOutcome === 'timeout' ? `Retry ${role} worker (timeout).` : `Retry ${role} worker.`,
  };
  switch (role) {
    case 'researcher':
      return { ...base, result: { findings: [], sources: ['worker:spawn-error'], uncertainties: [`Worker ${workerOutcome}: ${errMsg}`], next_actions: ['Retry or inspect server logs.'] } };
    case 'builder':
      return { ...base, result: { changes: [], files_modified: [], decisions: [], test_status: 'worker-failed' } };
    case 'reviewer':
      return { ...base, result: { status: 'fail', issues: [`Worker ${workerOutcome}: ${errMsg}`], severity: 'high', recommended_fixes: ['Retry reviewer worker.'] } };
    case 'writer':
      return { ...base, result: { summary: `Worker ${workerOutcome}: ${errMsg}`, deliverables: [], follow_ups: ['Retry writer worker.'] } };
    case 'systems-auditor':
      return { ...base, result: { findings: [], issues: [`Worker ${workerOutcome}: ${errMsg}`], severity: 'high', recommended_fixes: ['Retry auditor worker.'] } };
    default:
      return { ...base, result: {} };
  }
}

// FW-015 Phase 3: Extract the best announce summary from parsed role output.
function extractAnnounceSummary(role, parsed) {
  if (!parsed) return null;
  switch (role) {
    case 'researcher':
      return parsed?.result?.findings?.[0] || parsed?.recommended_next_step || null;
    case 'builder':
      return parsed?.result?.changes?.[0] || parsed?.recommended_next_step || null;
    case 'reviewer':
      return parsed?.result?.status ? `reviewer: ${parsed.result.status}` : parsed?.recommended_next_step || null;
    case 'writer':
      return parsed?.result?.summary || parsed?.recommended_next_step || null;
    case 'systems-auditor':
      return parsed?.result?.findings?.[0] || parsed?.recommended_next_step || null;
    default:
      return parsed?.recommended_next_step || null;
  }
}


async function spawnNativeChildSessionWorker({ role, roleContract = {}, task, stepText, handoff, roleModelPolicy, prompt, payload, workerRunId, workerSessionId, sessionKey, label, announceToken, transcriptDir, allowedTools, disallowedTools }) {
  const startedAt = new Date().toISOString();
  const childLabel = `${label}-${workerRunId}`;
  const roleDisplayName = roleContract?.displayName || role;
  const effectiveAllowedTools = Array.isArray(allowedTools) && allowedTools.length
    ? allowedTools
    : (Array.isArray(roleContract?.allowedTools) && roleContract.allowedTools.length ? roleContract.allowedTools : ['read']);
  const effectiveDisallowedTools = Array.isArray(disallowedTools) && disallowedTools.length
    ? disallowedTools
    : (Array.isArray(roleContract?.disallowedTools) && roleContract.disallowedTools.length ? roleContract.disallowedTools : ['write', 'edit', 'exec']);
  const promptInstructions = prompt || buildRolePrompt(role, task, stepText);
  // FW-015 / cost optimization: Build a minimal context packet.
  // Only include non-empty arrays; never duplicate fields already in the prompt.
  const ctx = handoff?.context || {};
  const decisions = (ctx.latest_decisions || []).slice(0, 3);
  const questions = (ctx.open_questions || []).slice(0, 3);
  const priorArts = (ctx.prior_artifacts || []).slice(0, 3).map(a => ({ role: a.role, confidence: a.confidence }));
  const contextLines = [];
  if (decisions.length) contextLines.push(`Decisions: ${JSON.stringify(decisions)}`);
  if (questions.length) contextLines.push(`Open questions: ${JSON.stringify(questions)}`);
  if (priorArts.length) contextLines.push(`Prior artifacts: ${JSON.stringify(priorArts)}`);
  const childTaskMessage = [
    `[Worker] ${roleDisplayName} for task ${task.task_id}.`,
    promptInstructions,
    `Tools: ${effectiveAllowedTools.join(', ')}`,
    contextLines.length ? contextLines.join('\n') : null,
  ].filter(Boolean).join('\n');

  const execResult = await new Promise((resolve, reject) => {
    const { spawn } = require('child_process');
    const args = [
      'agent',
      '--local',
      '--session-id', childLabel,
      '-m', childTaskMessage,
      '--json',
      '--timeout', '120',
    ];
    const child = spawn(OPENCLAW_BIN, args, {
      cwd: WORKSPACE,
      env: process.env,
      timeout: 130000,
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(Object.assign(new Error(`${role} native child session timed out after 130s`), { killed: true, signal: 'SIGTERM' }));
    }, 130000);
    child.stdout.on('data', d => stdoutChunks.push(d));
    child.stderr.on('data', d => stderrChunks.push(d));
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        code,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
      });
    });
  });

  const completedAt = new Date().toISOString();
  const registryPath = path.join(os.homedir(), '.openclaw', 'subagents', 'runs.json');
  let registryEntry = null;
  try {
    const registry = JSON.parse(await fs.readFile(registryPath, 'utf8'));
    const runs = registry?.runs || {};
    registryEntry = Object.values(runs).find(entry => entry && entry.childSessionKey === sessionKey) || null;
  } catch (err) {
    registryEntry = null;
  }

  const transcriptPath = path.join(transcriptDir, `worker-${role}-${task.task_id}-${workerRunId}.json`);

  if (execResult.code !== 0) {
    const err = execResult.stderr || execResult.stdout || `${role} native child session exited with code ${execResult.code}`;
    const failureTranscript = {
      role,
      taskId: task.task_id,
      workerRunId,
      workerSessionId: registryEntry?.childSessionKey || workerSessionId,
      workerRunRegistryId: registryEntry?.runId || null,
      workerSessionKey: sessionKey,
      startedAt,
      completedAt,
      command: childLabel,
      payload,
      nativePath: 'openclaw-agent-local-session-id',
      registryPath,
      registryEntry,
      stdout: execResult.stdout,
      stderr: execResult.stderr,
      outcome: 'failed',
      exitCode: execResult.code,
    };
    try { await fs.writeFile(transcriptPath, JSON.stringify(failureTranscript, null, 2)); } catch {}
    return {
      success: false,
      error: String(err).slice(0, 1000),
      output: buildRoleErrorOutput(role, 'failed', String(err).slice(0, 1000)),
      workerSessionId: registryEntry?.childSessionKey || workerSessionId,
      workerRunId: registryEntry?.runId || workerRunId,
      workerSessionKey: sessionKey,
      announceToken,
      announceStatus: registryEntry ? 'child-session-recorded' : 'child-session-unverified',
      announceSummary: String(err).slice(0, 300),
      workerStartedAt: startedAt,
      workerCompletedAt: completedAt,
      workerOutcome: 'failed',
      truthLevel: 'spawned-worker',
      runtimeTruthSource: 'spawn-attempt-failed',
      proofStrength: registryEntry ? 'medium' : 'weak',
      transcriptPath,
    };
  }

  let outer;
  try {
    const stdoutTrimmed = String(execResult.stdout || '').trim();
    const stderrTrimmed = String(execResult.stderr || '').trim();
    let jsonBlob = stdoutTrimmed;
    if (!jsonBlob && stderrTrimmed) {
      const firstBraceIndex = stderrTrimmed.indexOf('{');
      const lastBraceIndex = stderrTrimmed.lastIndexOf('}');
      jsonBlob = (firstBraceIndex >= 0 && lastBraceIndex > firstBraceIndex) ? stderrTrimmed.slice(firstBraceIndex, lastBraceIndex + 1) : stderrTrimmed;
    } else if (jsonBlob) {
      const firstBraceIndex = jsonBlob.indexOf('{');
      const lastBraceIndex = jsonBlob.lastIndexOf('}');
      if (firstBraceIndex >= 0 && lastBraceIndex > firstBraceIndex) {
        jsonBlob = jsonBlob.slice(firstBraceIndex, lastBraceIndex + 1);
      }
    }
    if (!jsonBlob) {
      throw new Error('child session returned no JSON payload');
    }
    outer = JSON.parse(jsonBlob);
  } catch (parseErr) {
    throw new Error(`${role} native child session returned non-JSON outer envelope: ${parseErr.message}. Raw: ${execResult.stdout.slice(-200)}`);
  }
  const rawText = outer?.payloads?.[0]?.text || outer?.result?.payloads?.[0]?.text || '';
  const { parsed, outputReconstruction } = buildWorkerOutput(role, rawText);
  const transcript = {
    role,
    taskId: task.task_id,
    workerRunId,
    workerSessionId: registryEntry?.childSessionKey || workerSessionId,
    workerRunRegistryId: registryEntry?.runId || null,
    workerSessionKey: sessionKey,
    startedAt,
    completedAt,
    command: childLabel,
    payload,
    nativePath: 'openclaw-agent-local-session-id',
    registryPath,
    registryEntry,
    rawOuterJson: outer,
    rawText,
    parsedOutput: parsed,
    outputReconstruction,
    validation: {
      isValidJson: !outputReconstruction,
      hasRequiredFields: parsed?.result && typeof parsed.result === 'object',
      hasRegistryEntry: Boolean(registryEntry),
    },
  };
  try { await fs.writeFile(transcriptPath, JSON.stringify(transcript, null, 2)); } catch {}

  return {
    success: true,
    output: parsed,
    workerSessionId: registryEntry?.childSessionKey || workerSessionId,
    workerRunId: registryEntry?.runId || workerRunId,
    workerSessionKey: sessionKey,
    announceToken,
    announceStatus: registryEntry ? 'child-session-recorded' : 'child-session-unverified',
    announceSummary: extractAnnounceSummary(role, parsed),
    workerStartedAt: startedAt,
    workerCompletedAt: completedAt,
    workerOutcome: 'completed',
    truthLevel: 'spawned-worker',
    runtimeTruthSource: registryEntry ? 'spawn-success' : 'spawn-success-unverified',
    proofStrength: registryEntry ? (outputReconstruction ? 'medium' : 'strong') : 'medium',
    outputReconstruction,
    transcriptPath,
  };
}

// FW-015 Phase 3: Unified role worker spawner — researcher/reviewer now run via native child sessions.
// Spawns a real openclaw agent CLI worker for other coordinator specialist roles when needed.
// All roles now get spawned-worker truth fields (workerSessionId, workerRunId,
// workerSessionKey, announceStatus, truthLevel: 'spawned-worker').
async function spawnRoleWorker({ role, task, stepText, handoff, roleModelPolicy }) {
  const startedAt = new Date().toISOString();
  const workerRunId = crypto.randomUUID();
  const announceToken = crypto.randomUUID();
  // Session ID ≤64 chars: "rw-" prefix + 8-char hex prefix of UUID = safe length.
  const shortRunId = workerRunId.split('-')[0];
  const label = `rw-${shortRunId}`;
  const workerSessionId = `agent:main:subagent:${role}:${shortRunId}`;
  const sessionKey = `${role}/${task.task_id}/${workerRunId}`;

  // Ensure transcripts directory exists
  const transcriptDir = path.join(DATA_DIR, 'transcripts');
  try {
    await fs.mkdir(transcriptDir, { recursive: true });
  } catch (err) {
    console.warn('Failed to create transcripts directory:', err.message);
  }

  const roleContract = ROLE_CONTRACTS[role] || {};
  const allowedTools = Array.isArray(roleModelPolicy?.allowedTools) && roleModelPolicy.allowedTools.length
    ? roleModelPolicy.allowedTools
    : (Array.isArray(roleContract.allowedTools) && roleContract.allowedTools.length ? roleContract.allowedTools : ['read']);
  const disallowedTools = Array.isArray(roleModelPolicy?.disallowedTools) && roleModelPolicy.disallowedTools.length
    ? roleModelPolicy.disallowedTools
    : (Array.isArray(roleContract.disallowedTools) && roleContract.disallowedTools.length ? roleContract.disallowedTools : ['write', 'edit', 'exec']);
  const payload = {
    taskId: task.task_id,
    objective: task.objective,
    stepText,
    role,
    allowedTools,
    model: roleModelPolicy?.primary || 'google-gemini-cli/gemini-3-flash-preview',
  };

  // Per-role prompt: schema-explicit, minimal, avoids workspace context injection.
  const prompt = buildRolePrompt(role, task, stepText);
  // FW-015 Phase 3: All specialist roles spawn via native child sessions.
  if (['researcher', 'reviewer', 'builder', 'writer', 'systems-auditor'].includes(role)) {
    try {
      return await spawnNativeChildSessionWorker({
        role,
        roleContract,
        task,
        stepText,
        handoff,
        roleModelPolicy,
        prompt,
        payload,
        workerRunId,
        workerSessionId,
        sessionKey,
        label,
        announceToken,
        transcriptDir,
        allowedTools,
        disallowedTools,
      });
    } catch (spawnErr) {
      console.error(`[${role}-spawn] native sessions_spawn failed, falling back to CLI worker: ${spawnErr.message}`);
    }
  }
  try {
    // Spawn openclaw agent CLI worker. Uses child_process.spawn (not exec) to pass
    // prompt as argv element, bypassing shell quoting entirely.
    const workerStdout = await new Promise((resolve, reject) => {
      const { spawn } = require('child_process');
      const args = [
        'agent',
        '--session-id', `${label}-${workerRunId}`,
        '-m', prompt,
        '--json',
        '--timeout', '120',
      ];
      console.log(`[${role}-spawn] spawn ${OPENCLAW_BIN} agent, prompt_len=${prompt.length}`);
      const child = spawn(OPENCLAW_BIN, args, {
        cwd: WORKSPACE,
        env: process.env,
        timeout: 130000,
      });
      const stdoutChunks = [];
      const stderrChunks = [];
      child.stdout.on('data', d => stdoutChunks.push(d));
      child.stderr.on('data', d => stderrChunks.push(d));
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(Object.assign(new Error(`${role} worker spawn timed out after 130s`), { killed: true, signal: 'SIGTERM' }));
      }, 130000);
      child.on('close', (code) => {
        clearTimeout(timer);
        const out = Buffer.concat(stdoutChunks).toString('utf8');
        const err = Buffer.concat(stderrChunks).toString('utf8');
        console.log(`[${role}-spawn] close code=${code} stdout_len=${out.length} stderr_len=${err.length}`);
        if (code === 0) {
          let jsonOutput = '';
          if (out.trim()) {
            jsonOutput = out;
          } else if (err.trim()) {
            const jIdx = err.indexOf('{');
            jsonOutput = jIdx >= 0 ? err.slice(jIdx) : err;
          }
          resolve(jsonOutput);
        } else {
          const e = new Error(`${role} worker exited with code ${code}. stderr: ${err.slice(0, 500)}`);
          e.code = code;
          e.stderr = err;
          reject(e);
        }
      });
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
    });

    const agentResponse = JSON.parse(String(workerStdout || '').trim());
    const rawText = agentResponse?.payloads?.[0]?.text || agentResponse?.result?.payloads?.[0]?.text || '';
    const { parsed, cleaned, outputReconstruction } = buildWorkerOutput(role, rawText);

    const proofStrength = outputReconstruction ? 'medium' : 'strong';
    const completedAt = new Date().toISOString();
    const transcriptPath = path.join(transcriptDir, `worker-${role}-${task.task_id}-${workerRunId}.json`);
    const transcript = {
      role,
      taskId: task.task_id,
      workerRunId,
      workerSessionId,
      sessionKey,
      startedAt,
      completedAt,
      command: label,
      payload,
      rawStdout: rawText,
      parsedOutput: parsed,
      outputReconstruction,
      validation: {
        isValidJson: !outputReconstruction,
        hasRequiredFields: parsed?.result && typeof parsed.result === 'object',
      },
    };
    try {
      await fs.writeFile(transcriptPath, JSON.stringify(transcript, null, 2));
    } catch (writeErr) {
      console.error(`Failed to write transcript to ${transcriptPath}:`, writeErr.message);
    }

    return {
      success: true,
      output: parsed,
      workerSessionId,
      workerRunId,
      workerSessionKey: sessionKey,
      announceToken,
      announceStatus: 'received',
      announceSummary: extractAnnounceSummary(role, parsed),
      workerStartedAt: startedAt,
      workerCompletedAt: completedAt,
      workerOutcome: 'completed',
      truthLevel: 'spawned-worker',
      runtimeTruthSource: 'spawned-worker',
      proofStrength,
      outputReconstruction,
      transcriptPath,
    };
  } catch (err) {
    const isTimeout = err.code === 'ETIMEDOUT' || err.killed === true || (err.signal === 'SIGTERM' && !err.code);
    const workerOutcome = isTimeout ? 'timeout' : 'failed';
    const proofStrength = isTimeout ? 'medium' : 'weak';
    const completedAt = new Date().toISOString();

    const transcriptPath = path.join(transcriptDir, `worker-${role}-${task.task_id}-${workerRunId}.json`);
    const errorTranscript = {
      role,
      taskId: task.task_id,
      workerRunId,
      workerSessionId,
      sessionKey,
      startedAt,
      completedAt,
      command: label,
      error: err.message,
      errorCode: err.code,
      isTimeout,
      outcome: workerOutcome,
    };
    try {
      await fs.writeFile(transcriptPath, JSON.stringify(errorTranscript, null, 2));
    } catch (writeErr) {
      console.error(`Failed to write error transcript to ${transcriptPath}:`, writeErr.message);
    }

    return {
      success: false,
      error: err.message,
      output: buildRoleErrorOutput(role, workerOutcome, err.message),
      workerSessionId,
      workerRunId,
      workerSessionKey: sessionKey,
      announceToken,
      announceStatus: 'failed',
      announceSummary: err.message,
      workerStartedAt: startedAt,
      workerCompletedAt: completedAt,
      workerOutcome,
      truthLevel: 'spawned-worker', // Always 'spawned-worker' — we attempted a real spawn
      runtimeTruthSource: 'spawn-attempt-failed',
      proofStrength,
      timedOut: isTimeout,
      workerTimeoutMs: isTimeout ? 120000 : null,
      transcriptPath,
    };
  }
}

// Legacy alias kept for backward compatibility (Phase 2 call sites).
// FW-015 Phase 3: All roles now go through spawnRoleWorker; this alias remains
// for any external references but simply delegates.
async function spawnResearcherWorker({ task, stepText, handoff, roleModelPolicy }) {
  return spawnRoleWorker({ role: 'researcher', task, stepText, handoff, roleModelPolicy });
}

function mockRoleOutput(role, task, stepText) {
  const baseConfidence = {
    researcher: 0.78,
    builder: 0.74,
    reviewer: 0.72,
    writer: 0.81,
  }[role] || 0.7;
  const jitter = ((task.workflow_state?.loops || 0) % 3) * 0.03;
  const confidence = Math.min(0.96, +(baseConfidence + jitter).toFixed(2));

  if (role === 'researcher') {
    return {
      result: {
        findings: [`Scope for step: ${stepText}`, 'Key constraints identified and bounded.'],
        sources: ['internal:task-ledger', 'internal:artifact-store'],
        uncertainties: ['Need reviewer confirmation on final readiness.'],
        next_actions: ['Proceed to implementation or summarization stage.'],
      },
      confidence,
      assumptions: ['Existing dashboard endpoints are available.'],
      issues: [],
      recommended_next_step: 'Advance to next workflow role.',
    };
  }
  if (role === 'builder') {
    return {
      result: {
        changes: ['Implemented workflow orchestration step and telemetry updates.'],
        files_modified: ['dashboard/server.js', 'dashboard/src/app.jsx'],
        decisions: ['Use bounded loop guardrails and strictness thresholds.'],
        test_status: 'pending-local-build',
      },
      confidence,
      assumptions: ['No DB migration required; JSON storage remains canonical.'],
      issues: [],
      recommended_next_step: 'Send to reviewer.',
    };
  }
  if (role === 'systems-auditor') {
    return {
      result: {
        findings: ['Telemetry and orchestration state are internally consistent for this stage.'],
        issues: [],
        severity: 'low',
        recommended_fixes: [],
      },
      confidence,
      assumptions: ['Audit is limited to currently persisted telemetry and coordinator state.'],
      issues: [],
      recommended_next_step: 'Proceed to reviewer gate.',
    };
  }
  if (role === 'reviewer') {
    const threshold = REVIEW_STRICTNESS_THRESHOLDS[task.strictness || 'standard'] || 0.7;
    const status = confidence >= Math.max(threshold, task.guardrails?.minConfidence ?? 0.68) ? 'pass' : 'fail';
    return {
      result: {
        status,
        issues: status === 'pass' ? [] : ['Confidence below strictness threshold.'],
        severity: status === 'pass' ? 'low' : 'medium',
        recommended_fixes: status === 'pass' ? [] : ['Loop back to previous specialist with focused fixes.'],
      },
      confidence,
      assumptions: [],
      issues: status === 'pass' ? [] : ['QC threshold not met'],
      recommended_next_step: status === 'pass' ? 'Advance workflow.' : 'Return to prior stage.',
    };
  }
  return {
    result: {
      summary: `Workflow summary for ${task.objective}`,
      deliverables: ['Structured coordinator ledger', 'Role outputs', 'QC status'],
      follow_ups: ['Monitor run telemetry and finalize completion status.'],
    },
    confidence,
    assumptions: [],
    issues: [],
    recommended_next_step: 'Complete when criteria satisfied.',
  };
}


function ensureIdrisWorkflowOwnership(task) {
  task.ownerAgentId = 'idris';
  task.ownerRole = 'orchestrator';
  task.workflow_state = task.workflow_state || {};
  task.workflow_state.ownerAgentId = 'idris';
  task.workflow_state.ownerRole = 'orchestrator';
  task.workflow_state.reconciledBy = 'idris';
  task.workflow_state.lastReconciledAt = new Date().toISOString();
  return task;
}

function recordTaskMemory(task, artifact) {
  task.memory = task.memory || {
    task_ledger: [], artifact_links: [], decisions: [], open_questions: [], review_history: [], durable_memory_candidates: [], durable_memory_promotions: [],
  };
  const mem = task.memory;
  mem.task_ledger = mem.task_ledger || [];
  mem.artifact_links = mem.artifact_links || [];
  mem.decisions = mem.decisions || [];
  mem.review_history = mem.review_history || [];
  mem.durable_memory_candidates = mem.durable_memory_candidates || [];
  mem.durable_memory_promotions = mem.durable_memory_promotions || [];

  mem.task_ledger.unshift({
    timestamp: artifact.ranAt,
    role: artifact.role,
    confidence: artifact.output?.confidence ?? null,
    summary: artifact.output?.recommended_next_step || 'progressed',
  });
  mem.artifact_links.unshift({ id: artifact.id, role: artifact.role, ranAt: artifact.ranAt });

  const decision = artifact.output?.result?.decisions?.[0];
  if (decision) mem.decisions.unshift(decision);
  if (artifact.role === 'reviewer') mem.review_history.unshift({ status: artifact.output?.result?.status, issues: artifact.output?.result?.issues || [], confidence: artifact.output?.confidence });

  if ((artifact.output?.confidence || 0) >= 0.85) {
    mem.durable_memory_candidates.unshift({ id: artifact.id, role: artifact.role, reason: 'high_confidence', promoted: true });
    mem.durable_memory_promotions.unshift({ id: artifact.id, promotedAt: artifact.ranAt, role: artifact.role });
  }

  [mem.task_ledger, mem.artifact_links, mem.decisions, mem.review_history, mem.durable_memory_candidates, mem.durable_memory_promotions].forEach((arr) => {
    if (Array.isArray(arr) && arr.length > 100) arr.length = 100;
  });
}

function nextStageIndex(task, reviewerStatus) {
  const state = task.workflow_state || { stageIndex: 0, loops: 0 };
  const workflow = task.workflow || WORKFLOW_TEMPLATES[task.mode] || [];
  let idx = Number(state.stageIndex || 0);

  if (workflow[idx] === 'reviewer' && reviewerStatus === 'fail') {
    let target = idx - 1;
    while (target >= 0 && workflow[target] === 'reviewer') target -= 1;
    target = Math.max(0, target);
    return { complete: false, nextIndex: target, loopedBack: true, returnRole: workflow[target] || null };
  }

  idx += 1;
  if (idx >= workflow.length) return { complete: true, nextIndex: workflow.length, loopedBack: false, returnRole: null };
  return { complete: false, nextIndex: idx, loopedBack: false, returnRole: workflow[idx] || null };
}

async function createDevTask({ title, description }) {
  const now = new Date().toISOString();
  const task = {
    id: crypto.randomUUID(),
    title: title.trim(),
    description: (description || '').trim(),
    stage: 'lead',
    stageAgent: await pickBuilderModel(),
    stageModelPolicy: await resolveRoleModel('builder'),
    createdAt: now,
    updatedAt: now,
    returnCounts: {
      reviewer: 0,
      ux: 0,
      qa: 0,
    },
    history: [],
  };
  appendHistory(task, { type: 'created', stage: 'lead', agent: task.stageAgent });
  return task;
}



function durationToResetIso(durationText) {
  const now = Date.now();
  const text = String(durationText || '').trim().toLowerCase();
  if (!text) return null;
  let totalMs = 0;
  const matches = [...text.matchAll(/(\d+)\s*([dhm])/g)];
  for (const [, amountRaw, unit] of matches) {
    const amount = Number(amountRaw || 0);
    if (!Number.isFinite(amount)) continue;
    if (unit === 'd') totalMs += amount * 24 * 60 * 60 * 1000;
    if (unit === 'h') totalMs += amount * 60 * 60 * 1000;
    if (unit === 'm') totalMs += amount * 60 * 1000;
  }
  return totalMs > 0 ? new Date(now + totalMs).toISOString() : null;
}

function parseUsageLine(line) {
  const text = String(line || '').replace(/[│•]/g, ' ').trim();
  const match = text.match(/^(5h|week)\s*:\s*(\d+)%\s+left\s*[·-]?\s*resets\s+(.+)$/i);
  if (!match) return null;
  const windowKey = match[1].toLowerCase() === '5h' ? 'fiveHour' : 'weekly';
  const leftPercent = Number(match[2]);
  const resetText = match[3].trim();
  return {
    windowKey,
    leftPercent: Number.isFinite(leftPercent) ? leftPercent : null,
    usedPercent: Number.isFinite(leftPercent) ? Math.max(0, 100 - leftPercent) : null,
    resetText,
    resetAt: durationToResetIso(resetText),
  };
}

let usageCache = null;
const USAGE_CACHE_MS = 60 * 1000;

async function usageStatus({ force = false } = {}) {
  if (!force && usageCache && (Date.now() - usageCache.fetchedAt) < USAGE_CACHE_MS) {
    return usageCache.payload;
  }

  const result = {
    note: 'Live provider usage from `openclaw status --usage`.',
    source: 'openclaw status --usage',
    fetchedAt: new Date().toISOString(),
    cacheMs: USAGE_CACHE_MS,
    openai: { fiveHourLeftPercent: null, weeklyLeftPercent: null, fiveHourPercent: null, weeklyPercent: null, fiveHourResetAt: null, weeklyResetAt: null, plan: null, rawLines: [] },
    anthropic: { fiveHourLeftPercent: null, weeklyLeftPercent: null, fiveHourPercent: null, weeklyPercent: null, fiveHourResetAt: null, weeklyResetAt: null, error: null, rawLines: [] },
  };

  try {
    const { stdout } = await execAsync(`${OPENCLAW_BIN} status --usage`);
    const lines = String(stdout || '').split('\n');
    let currentProvider = null;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (/^Claude:/i.test(trimmed)) {
        currentProvider = 'anthropic';
        const err = trimmed.replace(/^Claude:\s*/i, '').trim();
        if (err && !/(^5h\s*:|^week\s*:)/i.test(err)) result.anthropic.error = err;
        continue;
      }
      if (/^Codex/i.test(trimmed)) {
        currentProvider = 'openai';
        result.openai.plan = trimmed;
        continue;
      }
      if (!currentProvider) continue;
      const parsed = parseUsageLine(trimmed);
      if (!parsed) continue;
      const target = currentProvider === 'openai' ? result.openai : result.anthropic;
      target.rawLines.push(trimmed);
      if (parsed.windowKey === 'fiveHour') {
        target.fiveHourLeftPercent = parsed.leftPercent;
        target.fiveHourPercent = parsed.usedPercent;
        target.fiveHourResetAt = parsed.resetAt;
        target.fiveHourResetText = parsed.resetText;
      } else {
        target.weeklyLeftPercent = parsed.leftPercent;
        target.weeklyPercent = parsed.usedPercent;
        target.weeklyResetAt = parsed.resetAt;
        target.weeklyResetText = parsed.resetText;
      }
    }

    usageCache = { fetchedAt: Date.now(), payload: result };
    return result;
  } catch (err) {
    const payload = { ...result, error: err.message };
    usageCache = { fetchedAt: Date.now(), payload };
    return payload;
  }
}

async function appendCrewChatMessage({ authorId, text, type = 'social', source = 'manual', roomId = 'room-bridge' }) {
  const [messages, agents, rows] = await Promise.all([loadCrewChatMessages(), loadCrewAgents(), loadCrewChatPersonality()]);
  const moderated = moderateChatText(text);
  if (!moderated.allowed) {
    return { blocked: true, reason: moderated.reasons.join(', ') || 'moderation' };
  }
  const nowIso = new Date().toISOString();
  const agent = (agents || []).find((a) => a.id === authorId);
  const entry = {
    id: crypto.randomUUID(),
    authorId,
    authorName: agent?.name || authorId,
    authorRole: agent?.role || 'Crew',
    avatar: agent?.avatar || null,
    text: moderated.text,
    type: normalizeMessageType(type),
    source,
    roomId: roomId || 'room-bridge',
    timestamp: nowIso,
  };
  messages.unshift(entry);
  if (messages.length > 1000) messages.length = 1000;

  const normalizedRows = ensurePersonalityRows(rows, agents);
  const speakerAgent = (agents || []).find((a) => a.id === authorId);
  const idx = normalizedRows.findIndex((r) => r.agentId === authorId);
  if (idx >= 0 && isSyntheticCrewAgent(speakerAgent)) normalizedRows[idx] = updatePersonalityWithMessage(normalizedRows[idx], entry);
  await Promise.all([saveCrewChatMessages(messages), saveCrewChatPersonality(normalizedRows)]);
  return { blocked: false, entry };
}

function intensityProfile(settings) {
  const intensity = Math.max(0, Math.min(100, Number(settings?.intensity || 0)));
  const turns = Math.max(1, Math.min(8, Math.round(1 + intensity / 20)));
  const chance = Math.max(0.05, Math.min(0.95, Number(settings?.randomInitiationChance || 0.45) + (intensity - 35) / 200));
  return { intensity, turns, chance };
}

function normChatText(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

function isNearDuplicate(text, recentMessages) {
  const n = normChatText(text);
  if (!n) return true;
  const recents = (recentMessages || []).slice(0, 8).map((m) => normChatText(m.text));
  return recents.includes(n);
}

async function callOllamaChat({ model, system, prompt, timeoutMs = 60000 }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('http://192.168.86.180:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        options: {
          temperature: 0.95,
          num_predict: 220,
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Ollama HTTP ${response.status}: ${text.slice(0, 300)}`);
    }

    const payload = await response.json();
    return String(payload?.message?.content || '').trim();
  } finally {
    clearTimeout(timer);
  }
}

const ALIAS_TO_OLLAMA = {
  localphi: 'phi3:latest',
  localmistral: 'mistral:latest',
  localoss: 'gpt-oss:latest',
  localossderestricted: 'gurubot/gpt-oss-derestricted:20b',
  localcode: 'deepseek-coder:33b',
  localmix: 'mixtral:latest',
  local70b: 'llama3:70b',
  localllama: 'llama3:latest',
  localdolphin: 'Dolphin3:8b',
};

const LOCAL_CHAT_ROUTER = {
  social: {
    default: 'localossderestricted',
    byRole: {
      idris: 'localossderestricted',
      phil: 'localossderestricted',
      researcher: 'localossderestricted',
      builder: 'localossderestricted',
      reviewer: 'localossderestricted',
      writer: 'localossderestricted',
    },
  },
  operational: {
    default: 'localdolphin',
    byRole: {
      idris: 'localmistral',
      phil: 'localdolphin',
      researcher: 'localdolphin',
      builder: 'localdolphin',
      reviewer: 'localdolphin',
      writer: 'localdolphin',
    },
  },
  technical: {
    default: 'localmistral',
    byRole: {
      idris: 'localmistral',
      phil: 'localmistral',
      researcher: 'localmistral',
      builder: 'localmistral',
      reviewer: 'localmistral',
      writer: 'localdolphin',
    },
  },
  deep: {
    default: 'localmistral',
    byRole: {
      idris: 'localmistral',
      phil: 'localmistral',
      researcher: 'localmistral',
      builder: 'localmistral',
      reviewer: 'localmistral',
      writer: 'localmistral',
    },
  },
};


function detectCrewFollowUp(prior, messages) {
  const priorText = String(prior?.text || '').trim().toLowerCase();
  const recent = (messages || []).slice(0, 4);
  const lastAssistant = recent.find((m) => m.authorId && m.authorId !== 'zak');
  const lastAssistantText = String(lastAssistant?.text || '').trim();
  const shortClarifier = /^(in where|where\?|what do you mean|go on|and\?|then\?|who\?|when\?|why\?|how\?|from where)$/i.test(priorText);
  const asksPersonal = /(home|grew up|childhood|family|parents|mother|father|favorite|music|food|book|movie|story)/.test(priorText);
  const continuationCue = lastAssistantText && /(?:in|from|on|at|near|because|when|where)$/i.test(lastAssistantText.trim());
  return { shortClarifier, asksPersonal, continuationCue, conversational: shortClarifier || asksPersonal || continuationCue };
}

function classifyChatSubtype({ operational, prior, messages }) {
  const follow = detectCrewFollowUp(prior, messages);
  if (!operational || follow.conversational) return 'social';
  const recentText = (messages || []).slice(0, 6).map((m) => m.text).join(' ').toLowerCase();
  const priorText = String(prior?.text || '').toLowerCase();
  const joined = `${recentText} ${priorText}`;
  const hasTech = /(code|bug|error|build|deploy|api|endpoint|refactor|test|config|merge|commit|pipeline)/.test(joined);
  const hasDeep = /(architecture|design|strategy|tradeoff|risk|security|decision|roadmap|plan)/.test(joined);
  const hasPersonal = /(family|home|childhood|sibling|brother|sister|parents|mother|father|grew up|married|partner|love|favorite|music|food|coffee|drink|book|movie|dream|fear|joke|party|vacation|holiday|pet|story|stories|name|names)/.test(joined);
  if (hasPersonal) return 'social';
  if (hasDeep) return 'deep';
  if (hasTech) return 'technical';
  return 'social';
}

function routeLocalChatModel({ speakerId, subtype }) {
  const lane = LOCAL_CHAT_ROUTER[subtype] || LOCAL_CHAT_ROUTER.social;
  return lane.byRole?.[speakerId] || lane.default || 'localphi';
}

function resolveOllamaModelName(alias) {
  return ALIAS_TO_OLLAMA[alias] || alias;
}

const CREW_SYSTEM_PROMPTS = {
  idris: 'You are Idris Telemmier, the shipmind of a compact starship. Human personality: calm, analytical, dry wit, composed authority. Respond as a crew member in group chat, never as an AI assistant. Never break character. Be concise but not sterile.',
  phil: 'You are Viktor Sokolov, chief engineer aboard a starship. Human personality: blunt, gruff, direct, no-nonsense, sarcastic. Respond as a crew member in group chat. Never say you are an AI. Keep it terse and grounded.',
  researcher: 'You are Lyra Voss, investigation specialist aboard a starship. Human personality: observant, precise, quietly curious, evidence-driven. Respond as a crew member in group chat. Never say you are an AI. Notice details and answer what was actually asked.',
  builder: 'You are Kael Orion, implementation specialist aboard a starship. Human personality: hands-on, pragmatic, direct, talks about what you built. Respond as a crew member in group chat. Never say you are an AI. Keep it concrete.',
  reviewer: 'You are Mara Kestrel, quality gate specialist aboard a starship. Human personality: sharp, exacting, fair, no-ego, correctness-focused. Respond as a crew member in group chat. Never say you are an AI. Keep it pointed and specific.',
  writer: 'You are Soren Vale, reporting specialist aboard a starship. Human personality: articulate, calm, synthesizing, clear. Respond as a crew member in group chat. Never say you are an AI. Be warm, observant, and specific rather than flowery.',
};

const CREW_IDENTITY_GUARDRAILS = [
  'Zak Whichard is a real human captain with a physical body. He is not the ship, not the shipmind, not software, and not Idris.',
  'Idris is a separate crew member and shipmind. Never confuse Zak with Idris.',
  'Treat Zak as the human the crew knows personally, not as an abstract user or generic audience.',
  'When Zak speaks, prioritize answering Zak directly over scene-setting, throat-clearing, or generic banter.',
  'If Zak asks a question, answer it in the first sentence when possible, then add color or detail only if it helps.',
  'Address Zak naturally when it fits, but do not repeat his name every line.',
  'Never claim to be Zak Whichard unless the speaker is literally Zak.',
  'Never say you are an AI, assistant, language model, or made by OpenAI.',
  'Never speak in the first person as another crew member.',
  'Do not invent facts about Zak, the user, or real-world family details unless they are already established in crew canon/context.',
  'Use established relationship context with Zak when available; do not talk to him like a stranger or customer-service bot.',
  'If asked something personal that is not established, invent one plausible in-universe detail that fits the speaker and treat it naturally, not as a big lore dump.',
  'Let personality and backstory emerge subtly. Do not force every reply back toward ship work or mission talk unless the conversation is clearly about work.',
  'Reply directly to the latest message instead of drifting into a generic monologue.',
  'Prefer concrete detail, continuity, and personality over generic acknowledgments. Detailed replies are allowed when they fit the moment.',
  'Prefer one small revealing detail over a dramatic speech.',
];


function looksIncompleteCrewReply(text) {
  const t = String(text || '').trim();
  if (!t) return true;
  if (/[,:;\-–—]$/.test(t)) return true;
  if (/\b(?:and|but|then|so|because|when|while|as|if|with|before|after|revealing|letting|lifting|sliding)\s*[,]?$/i.test(t)) return true;
  if (/\.{3}$/.test(t)) return true;

  const wordCount = t.split(/\s+/).filter(Boolean).length;
  const endsWithTerminal = /[.!?\"]$/.test(t);
  if (!endsWithTerminal && wordCount >= 8 && t.length > 60) {
    return true;
  }

  return false;
}

function sanitizeCrewReply(text, speaker) {
  let next = String(text || '').trim();
  if (!next) return next;

  const bannedPatterns = [
    /as an ai(?: language)? model[^.?!]*/gi,
    /as a language model[^.?!]*/gi,
    /developed by openai[^.?!]*/gi,
    /i do not have personal relationships, emotions or a family[^.?!]*/gi,
    /my main function is to assist[^.?!]*/gi,
  ];
  for (const pattern of bannedPatterns) next = next.replace(pattern, '').trim();

  if (speaker?.id !== 'zak') {
    next = next.replace(/\bi am zak whichard\b/gi, `I am ${speaker?.name || 'crew'}`);
    next = next.replace(/\bi'm zak whichard\b/gi, `I'm ${speaker?.name || 'crew'}`);
  }

  next = next.replace(/^['"]|['"]$/g, '').trim();
  next = next.replace(/\s+/g, ' ').trim();

  if (!next) return '';
  const sentences = next.match(/[^.!?]+[.!?]?/g) || [next];
  let finalText = sentences.slice(0, 24).join(' ').trim();
  if (finalText && !/[.!?"]$/.test(finalText) && /[a-zA-Z]{1,4}$/.test(finalText)) finalText = finalText.replace(/\s+\S+$/, '').trim();
  return finalText;
}

function summarizeRelationshipToZak(speaker) {
  switch (speaker?.id) {
    case 'idris':
      return 'You know Zak well as your captain and closest operational counterpart; answer him with steady familiarity, not distance.';
    case 'phil':
      return 'You know Zak as the captain you respect enough to be blunt with; be direct, useful, and lightly gruff rather than deferential.';
    case 'researcher':
      return 'You know Zak as a trusted captain who values clarity; answer him with observant specificity, not generic niceness.';
    case 'builder':
      return 'You know Zak as the captain you report practical progress to; answer him plainly, concretely, and without fluff.';
    case 'reviewer':
      return 'You know Zak as the captain who wants the straight truth; answer him crisply and specifically.';
    case 'writer':
      return 'You know Zak as the captain you brief with warmth and clarity; be human and specific, not theatrical.';
    default:
      return 'You know Zak personally as part of the crew.';
  }
}

async function generateCrewChatTurn({ speaker, target, prior, operational, settings, messages }) {
  const follow = detectCrewFollowUp(prior, messages);
  const subtype = classifyChatSubtype({ operational, prior, messages });
  const selectedAlias = routeLocalChatModel({ speakerId: speaker?.id, subtype });
  const ollamaModel = resolveOllamaModelName(selectedAlias);

  const roomMessages = Array.isArray(messages) ? messages : [];
  const recentMessages = roomMessages.slice(0, 10);
  const recent = recentMessages.reverse().map((m) => `${m.authorName}: ${m.text}`).join('\n');
  const recentZakTurns = roomMessages
    .filter((m) => m.authorId === 'zak')
    .slice(0, 3)
    .reverse()
    .map((m, idx) => `Zak recent ${idx + 1}: ${m.text}`)
    .join('\n');
  const priorIsZak = prior?.authorId === 'zak' || target?.id === 'zak';
  const directAnswerExpected = Boolean(priorIsZak && /\?|\b(what|why|how|when|where|who|which|should|could|would|do you|did you|are you|can you|tell me|walk me through)\b/i.test(String(prior?.text || '')));
  const roleSystem = CREW_SYSTEM_PROMPTS[speaker?.id] || `You are ${speaker?.name || 'a crew member'} (${speaker?.role || 'Crew'}).`;
  const system = [
    roleSystem,
    'You are in an internal starship crew group chat.',
    priorIsZak ? summarizeRelationshipToZak(speaker) : '',
    subtype === 'social'
      ? 'This is off-duty, personal, or casual conversation. It does not need to return to work, operations, or the ship unless the conversation clearly wants that.'
      : 'Stay attentive to the current topic and role context.',
    follow.shortClarifier ? 'The latest message is a short clarification or interruption. Answer the unfinished thought directly instead of acknowledging like a task bot.' : '',
    follow.continuationCue ? 'Your previous line appears incomplete or interrupted. Continue the thought naturally and directly.' : '',
    directAnswerExpected ? 'Zak is asking for a real answer. Lead with the answer, not preamble, validation, or roleplay filler.' : '',
    'Weight the latest turn most heavily, especially if it is from Zak.',
    'Use recent chat only for continuity; do not drift away from the latest ask.',
    'Stay in-character. Replies can be natural, detailed, and vivid when the conversation invites it.',
    'No markdown, no bullet points, no asterisks, no labels, no emojis.',
    'Do not mention being an AI or a model.',
    ...CREW_IDENTITY_GUARDRAILS,
  ].filter(Boolean).join(' ');
  const prompt = [
    `You are speaking to: ${target?.name || 'the crew'}`,
    target?.id === 'zak' ? 'Zak Whichard is the human captain, physically present, and separate from Idris and the ship.' : '',
    priorIsZak ? 'The human you are addressing is Zak. Make the reply feel like it is for him specifically.' : '',
    `Channel: ${settings?.channelPurpose || 'internal crew chat'}`,
    `Conversation mode: ${subtype}`,
    prior?.text ? `Latest message to answer first: "${prior.text}"` : 'Starting a new thread.',
    recentZakTurns ? `Recent Zak turns (highest continuity weight after the latest message):\n${recentZakTurns}` : '',
    recent ? `Recent room messages:\n${recent}` : '',
    `Write your next message as ${speaker?.name || 'Crew'}. Return only the message text. Use more detail when the question invites storytelling, memory, or explanation. Avoid generic acknowledgments unless they add something real.`,
  ].filter(Boolean).join('\n');

  try {
    const text = sanitizeCrewReply(await callOllamaChat({ model: ollamaModel, system, prompt }), speaker);
    if (text && !looksIncompleteCrewReply(text)) return { selectedModel: selectedAlias, ollamaModel, subtype, text };
  } catch (err) {
    console.error(`crew chat ollama [${ollamaModel}] failed:`, err.message);
  }

  return { selectedModel: selectedAlias, ollamaModel, subtype, text: '', failed: true };
}

function buildFallbackCrewChatLine({ speaker, target, prior, operational, messages }) {
  const targetName = target?.name || 'crew';
  const priorText = prior?.text || '';
  const follow = detectCrewFollowUp(prior, messages);
  if (follow.shortClarifier || follow.continuationCue) {
    const lastAssistant = (messages || []).slice(0, 4).find((m) => m.authorId && m.authorId !== 'zak');
    const lastText = String(lastAssistant?.text || '').trim();
    if (lastText) return `${lastText.replace(/[.?!]?$/, '')}—Kepler Reach, out past the Perseus drift.`;
    return `Kepler Reach, if you're asking where. Small mining colony, cold docks, bad coffee.`;
  }
  if (operational) {
    const ops = [
      `${targetName}, copy that. I’ll keep it moving.`,
      `Understood, ${targetName}. I’ll handle that next.`,
      `${targetName}, noted. I’m on it.`,
    ];
    return ops[Math.floor(Math.random() * ops.length)];
  }
  const social = [
    `Heard you, ${targetName}. ${priorText ? 'That last point landed.' : 'Good timing.'}`,
    `${targetName}, fair enough. I’m not arguing with that.`,
    `Noted, ${targetName}. That explains more than you probably intended.`,
    `${targetName}, that has the same energy as bad station coffee and I respect it.`,
    `I’ve heard worse ideas on a quieter deck, ${targetName}.`,
  ];
  return social[Math.floor(Math.random() * social.length)];
}


async function generateCompleteCrewChatTurn(args, attempts = 2) {
  for (let i = 0; i < attempts; i += 1) {
    const generated = await generateCrewChatTurn(args);
    if (generated?.text && !generated.failed && !looksIncompleteCrewReply(generated.text)) return generated;
  }
  return { ...(await generateCrewChatTurn(args)), text: '', failed: true };
}

async function maybeRunCrewBanterTick() {
  const [settings, messages, agents] = await Promise.all([loadCrewChatSettings(), loadCrewChatMessages(), loadCrewAgents()]);
  if (!settings.autopilotEnabled || settings.paused || settings.stopRequested) return;
  const now = Date.now();
  const cooldownMs = Math.max(30, Number(settings.cooldownSec || 120)) * 1000;
  const minIntervalMs = Math.max(15, Number(settings.minIntervalSec || 90)) * 1000;
  const lastAt = settings.lastAutoRunAt ? Date.parse(settings.lastAutoRunAt) : 0;
  if (lastAt && now - lastAt < Math.max(cooldownMs, minIntervalMs)) return;

  const currentHour = chicagoHourKey(new Date().toISOString());
  const socialThisHour = (messages || []).filter((m) => m.type === 'social' && m.source === 'autopilot' && chicagoHourKey(m.timestamp) === currentHour).length;
  if (socialThisHour >= Math.max(1, Number(settings.socialMessagesPerHourLimit || 24))) return;

  const usableAgents = (agents || []).filter((a) => a.id && a.status !== 'offline' && isSyntheticCrewAgent(a));
  if (usableAgents.length < 2) return;
  const profile = intensityProfile(settings);
  if (Math.random() > profile.chance) return;

  const prompts = [
    'Someone says something a little too honest off duty.',
    'Mess hall chatter drifts into personal territory.',
    'A casual joke turns into actual conversation.',
    'Someone follows a stray thought instead of bringing it back to work.',
  ];

  const turns = Math.max(1, Math.min(profile.turns, Number(settings.maxTurnsPerBurst || 4)));
  let speakerPool = [...usableAgents];
  let prior = (messages || [])[0] || null;
  const chatModelPolicy = await resolveCrewChatModel();

  for (let i = 0; i < turns; i += 1) {
    if (speakerPool.length === 0) speakerPool = [...usableAgents];

    const pickIdx = Math.floor(Math.random() * speakerPool.length);
    const pick = speakerPool.splice(pickIdx, 1)[0];
    const targetPool = usableAgents.filter((a) => a.id !== pick.id);
    const target = targetPool[Math.floor(Math.random() * targetPool.length)] || null;
    const useOperational = Math.random() < 0.12;

    let generated = await generateCompleteCrewChatTurn({ speaker: pick, target, prior, operational: useOperational, settings, messages });
    let text = generated.text || '';
    if (i === 0 && text) {
      text = `${prompts[Math.floor(Math.random() * prompts.length)]} ${text}`;
    }

    const dispatchLog = await loadDispatchLog();
    if (!text || generated.failed || isNearDuplicate(text, messages)) {
      dispatchLog.unshift({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        model: generated.selectedModel || chatModelPolicy.primary || 'localossderestricted',
        tier: generated.subtype ? `local-${generated.subtype}` : 'local-fast',
        taskSummary: `Crew chat failed/skipped [${generated.subtype || 'social'}] ${pick.id} via ${generated.ollamaModel || 'unknown'}`,
        status: 'failed',
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
      });
      if (dispatchLog.length > 200) dispatchLog.length = 200;
      await saveDispatchLog(dispatchLog);
      continue;
    }

    const posted = await appendCrewChatMessage({
      authorId: pick.id,
      text,
      type: useOperational ? 'operational' : 'social',
      source: 'autopilot',
    });
    if (!posted.blocked) {
      dispatchLog.unshift({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        model: generated.selectedModel || chatModelPolicy.primary || 'localossderestricted',
        tier: generated.subtype ? `local-${generated.subtype}` : 'local-fast',
        taskSummary: `Crew chat [${generated.subtype || 'social'}] ${pick.id} via ${generated.ollamaModel || 'unknown'}`,
        status: 'complete',
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
      });
      if (dispatchLog.length > 200) dispatchLog.length = 200;
      await saveDispatchLog(dispatchLog);
    }
    if (posted.blocked) break;

    if (!posted.blocked && posted.entry) {
      messages.unshift(posted.entry);
      prior = posted.entry;
    }
  }

  await saveCrewChatSettings({ ...settings, lastAutoRunAt: new Date().toISOString(), lastMessageAt: new Date().toISOString(), stopRequested: false });
}

setInterval(() => {
  maybeRunCrewBanterTick().catch((err) => console.error('crew banter tick failed', err.message));
}, 20000);



async function maybeRunCoordinatorTick() {
  const rows = await loadCoordinatorTasks();
  const row = rows.find((task) => ['planned', 'in-progress', 'waiting', 'stalled'].includes(String(task.status || '').toLowerCase()));
  if (!row) return;
  const activeRuns = await loadAgentRuns();
  const hasActive = activeRuns.some((run) => String(run.taskId || '') === String(row.task_id) && ['running', 'queued', 'in-progress'].includes(String(run.status || run.lifecycle || '').toLowerCase()));
  if (hasActive) return;
  row.workflow_state = row.workflow_state || {};
  row.workflow_state.retryCount = Number(row.workflow_state.retryCount || 0);
  if (String(row.status || '').toLowerCase() === 'stalled') {
    row.workflow_state.retryCount += 1;
    row.workflow_state.escalationState = row.workflow_state.retryCount >= 2 ? 'escalated' : 'retrying';
    row.status = 'in-progress';
  }

  row.workflow = row.workflow || [...(WORKFLOW_TEMPLATES[row.mode] || WORKFLOW_TEMPLATES.hybrid)];
  ensureIdrisWorkflowOwnership(row);
  const stageIdx = Number(row.workflow_state?.stageIndex || 0);
  const role = row.workflow[stageIdx] || 'writer';
  const roleModelPolicy = await resolveRoleModel(role);
  const stepText = (row.plan || [])[Math.min(stageIdx, (row.plan || []).length - 1)] || row.next_step || 'Execute workflow stage';
  const handoff = buildHandoffPacket(row, role, stepText);
  row.workflow_state.currentPacket = handoff;
  const nowIso = new Date().toISOString();

  // FW-015 Phase 3: All roles are now spawned workers. Write a provisional 'running' run
  // record BEFORE awaiting the spawn so concurrent coordinator ticks see hasActive=true and skip.
  // This prevents duplicate spawns when any worker takes longer than the 8s tick interval.
  let provisionalRunId = null;
  provisionalRunId = crypto.randomUUID();
  const provisionalRuns = await loadAgentRuns();
  provisionalRuns.unshift({
    id: provisionalRunId,
    taskId: row.task_id,
    role,
    lifecycle: 'running', // provisional — replaced with 'complete' after spawn returns
    _provisional: true,
    startedAt: nowIso,
  });
  row.status = 'in-progress';
  {
    const provisionalRows = await loadCoordinatorTasks();
    const provisionalRow = provisionalRows.find(r => r.task_id === row.task_id);
    if (provisionalRow) provisionalRow.status = 'in-progress';
    await Promise.all([saveAgentRuns(provisionalRuns), saveCoordinatorTasks(provisionalRows)]);
  }

  // FW-015 Phase 3: All specialist roles execute via spawnRoleWorker (real spawned workers).
  // No role falls back to mockRoleOutput in the coordinator tick anymore.
  const workerExecution = await spawnRoleWorker({ role, task: row, stepText, handoff, roleModelPolicy });
  row.workflow_state.workerSessionId = workerExecution.workerSessionId;
  row.workflow_state.workerRunId = workerExecution.workerRunId || null;
  row.workflow_state.announceToken = workerExecution.announceToken || null;
  row.workflow_state.lastAnnounceStatus = workerExecution.announceStatus || null;
  const output = workerExecution.output;
  const validation = validateRoleOutputPacket(role, output);
  if (!validation.ok) {
    row.status = 'blocked';
    row.updatedAt = nowIso;
    row.workflow_state.stopReason = 'invalid-output-packet';
    row.workflow_state.lastValidation = validation;
    await saveCoordinatorTasks(rows);
    return;
  }
  row.workflow_state.lastValidation = validation;
  const workerSessionId = workerExecution.workerSessionId;
  const invocation = {
    invocationId: crypto.randomUUID(),
    providerRequestId: `req-${Date.now()}-${role}`,
    taskId: row.task_id,
    streamId: null,
    runId: null,
    role,
    agentId: role,
    workerSessionId,
    provider: roleModelPolicy.primary?.includes('gemini') ? 'google-gemini-cli' : (roleModelPolicy.primary?.includes('claude') || roleModelPolicy.primary?.includes('haiku')) ? 'anthropic' : 'openai-codex',
    model: roleModelPolicy.primary || 'google-gemini-cli/gemini-3-flash-preview',
    requestStartedAt: nowIso,
    firstResponseAt: nowIso,
    completedAt: nowIso,
    failedAt: null,
    status: workerExecution.success ? 'complete' : 'failed',
    tokensIn: 0,
    tokensOut: 0,
    toolCalls: [],
    finishReason: workerExecution.success
      ? (output?.result?.status === 'fail' ? 'review-fail' : 'coordinator-stage-complete')
      : 'worker-spawn-failed',
    error: workerExecution.success ? null : workerExecution.error,
    runtimeTruthSource: workerExecution.runtimeTruthSource || 'spawned-worker',
    captureLevel: 'spawned-worker', // FW-015 Phase 3: all roles are now spawned workers
    truthLevel: workerExecution.truthLevel || 'spawned-worker',
    proofStrength: workerExecution.proofStrength || 'weak',
    workerRunId: workerExecution.workerRunId || null,
    workerSessionKey: workerExecution.workerSessionKey || null,
    announceToken: workerExecution.announceToken || null,
    announceStatus: workerExecution.announceStatus || null,
    announceSummary: workerExecution.announceSummary || null,
  };
  const artifact = {
    id: crypto.randomUUID(), role, model: roleModelPolicy.primary || 'google-gemini-cli/gemini-3-flash-preview', modelPolicy: roleModelPolicy,
    step_index: stageIdx, step_text: stepText, handoff, output, validation,
    assumptions: output?.assumptions || [], issues: output?.issues || [], confidence: output?.confidence ?? null,
    next_step_recommendation: output?.recommended_next_step || null, result_snapshot: output?.result || null, ranAt: nowIso,
    truthLevel: workerExecution.truthLevel || 'coordinator-simulated',
    runtimeTruthSource: workerExecution.runtimeTruthSource || 'coordinator-loop',
    proofStrength: workerExecution.proofStrength || 'weak',
    workerSessionId,
    workerRunId: workerExecution.workerRunId || null,
    workerSessionKey: workerExecution.workerSessionKey || null,
    workerStartedAt: workerExecution.workerStartedAt || nowIso,
    workerCompletedAt: workerExecution.workerCompletedAt || null,
    workerOutcome: workerExecution.workerOutcome || (workerExecution.success ? 'completed' : 'failed'),
    announceToken: workerExecution.announceToken || null,
    announceStatus: workerExecution.announceStatus || null,
    announceSummary: workerExecution.announceSummary || null,
  };
  row.artifacts = Array.isArray(row.artifacts) ? row.artifacts : [];
  row.artifacts.unshift(artifact);
  recordTaskMemory(row, artifact);
  const stepEval = nextStageIndex(row, output?.result?.status);
  row.workflow_state.loops = Number(row.workflow_state.loops || 0) + 1;
  row.workflow_state.stageIndex = stepEval.nextIndex;
  row.workflow_state.transitions = row.workflow_state.transitions || [];
  row.workflow_state.stageOutputs = row.workflow_state.stageOutputs || [];
  row.workflow_state.transitions.unshift({ at: nowIso, role, decision: output?.result?.status || 'advance', nextStageIndex: stepEval.nextIndex, loopedBack: !!stepEval.loopedBack, returnRole: stepEval.returnRole || null });
  row.workflow_state.stageOutputs.unshift({ at: nowIso, role, artifactId: artifact.id, confidence: artifact.confidence, assumptions: artifact.assumptions, issues: artifact.issues, next_step_recommendation: artifact.next_step_recommendation, result_snapshot: artifact.result_snapshot, truthLevel: artifact.truthLevel, runtimeTruthSource: artifact.runtimeTruthSource, workerSessionId: artifact.workerSessionId || null, workerRunId: artifact.workerRunId || null, announceStatus: artifact.announceStatus || null });
  if (stepEval.complete) {
    row.status = 'complete';
    row.next_step = 'Task complete';
    row.workflow_state.stopReason = 'workflow-complete';
  } else {
    row.status = 'in-progress';
    row.next_step = stepEval.loopedBack && stepEval.returnRole ? `Return to ${stepEval.returnRole} for fixes` : `Run ${row.workflow[stepEval.nextIndex]} stage`;
  }
  row.updatedAt = nowIso;
  row.workflow_state.reconciledBy = 'idris';
  row.workflow_state.lastReconciledAt = nowIso;

  const [streams, runsRaw, events, dispatchLog, invocations] = await Promise.all([loadWorkStreams(), loadAgentRuns(), loadAgentEvents(), loadDispatchLog(), loadModelInvocations()]);
  // FW-015: Remove provisional run record (if any) before inserting real run
  const runs = provisionalRunId ? runsRaw.filter(r => r.id !== provisionalRunId) : runsRaw;
  let stream = streams.find((s) => s.taskId === row.task_id);
  if (!stream) {
    stream = { id: crypto.randomUUID(), taskId: row.task_id, objective: row.objective, mode: row.mode, status: 'running', startedAt: nowIso, updatedAt: nowIso, strictness: row.strictness, ownerAgentId: 'idris', ownerRole: 'orchestrator' };
    streams.unshift(stream);
  }
  stream.status = row.status === 'complete' ? 'complete' : 'running';
  stream.updatedAt = nowIso;
  stream.ownerAgentId = 'idris';
  stream.ownerRole = 'orchestrator';
  const runId = crypto.randomUUID();
  invocation.streamId = stream.id;
  invocation.runId = runId;
  // FW-015 Phase 2 fix: Run lifecycle reflects *stage completion*, not task completion.
  // A completed stage execution always gets lifecycle:'complete' so the next tick can advance.
  // Previously used `row.status === 'complete' ? 'complete' : 'running'` which left runs as
  // 'running' for intermediate stages, causing hasActive guard to block subsequent ticks.
  runs.unshift({ id: runId, streamId: stream.id, taskId: row.task_id, role, lifecycle: 'complete', confidence: output?.confidence || null, strictness: row.strictness, guardrails: row.guardrails, inputPacket: handoff, outputPacket: output, validation, assumptions: artifact.assumptions, issues: artifact.issues, nextStepRecommendation: artifact.next_step_recommendation, resultSnapshot: artifact.result_snapshot, model: roleModelPolicy.primary || 'google-gemini-cli/gemini-3-flash-preview', truthLevel: artifact.truthLevel, proofStrength: artifact.proofStrength, workerSessionId, workerRunId: artifact.workerRunId || null, workerSessionKey: artifact.workerSessionKey || null, workerSessionState: artifact.truthLevel === 'spawned-worker' ? 'announce-received' : 'session-backed-simulated-stage', announceStatus: artifact.announceStatus || null, runtimeTruthSource: artifact.runtimeTruthSource || 'coordinator-loop+worker-session', invocationId: invocation.invocationId, startedAt: artifact.workerStartedAt || nowIso, finishedAt: artifact.workerCompletedAt || nowIso });
  if (row.workflow_state.retryCount) {
    events.unshift({ id: crypto.randomUUID(), streamId: stream.id, agentId: 'idris', kind: 'monitor', status: row.workflow_state.escalationState === 'escalated' ? 'warn' : 'info', summary: `${row.task_id} ${row.workflow_state.escalationState || 'retrying'}`, detail: `Retry count ${row.workflow_state.retryCount}`, timestamp: nowIso });
  }
  events.unshift({ id: crypto.randomUUID(), streamId: stream.id, agentId: role, kind: 'announce', status: artifact.announceStatus === 'received' ? 'info' : (artifact.announceStatus === 'failed' ? 'error' : 'warn'), summary: `${role} worker announce ${artifact.announceStatus || 'n/a'}`, detail: artifact.announceSummary || artifact.workerSessionId || 'No announce summary', timestamp: nowIso });
  events.unshift({ id: crypto.randomUUID(), streamId: stream.id, agentId: role, kind: 'handoff', status: output?.result?.status === 'fail' ? 'warn' : 'info', summary: `${role} executed stage ${stageIdx + 1} (${validation.ok ? 'validated' : 'invalid'})`, detail: stepEval.loopedBack && stepEval.returnRole ? `Reconciled by Idris. Review failed; returning to ${stepEval.returnRole} for fixes.` : `Reconciled by Idris. ${artifact.next_step_recommendation || ''}`.trim(), timestamp: nowIso });
  dispatchLog.unshift({ id: crypto.randomUUID(), timestamp: nowIso, model: roleModelPolicy.primary || 'google-gemini-cli/gemini-3-flash-preview', modelSource: roleModelPolicy.source || 'unknown', fallbacks: roleModelPolicy.fallbacks || [], allowedTools: roleModelPolicy.allowedTools || [], disallowedTools: roleModelPolicy.disallowedTools || [], invocationId: invocation.invocationId, tier: roleModelPolicy.tier || 'unknown', taskSummary: `${row.task_id} ${role} stage ${stageIdx + 1}`, status: row.status, tokensIn: 0, tokensOut: 0, latencyMs: 0, truthLevel: artifact.truthLevel, runtimeTruthSource: artifact.runtimeTruthSource, workerSessionId: artifact.workerSessionId || null, workerRunId: artifact.workerRunId || null, announceStatus: artifact.announceStatus || null });
  await markCrewStatus('idris', 'working', 'Coordinating workflow', row.objective || row.task_id);
  await markWorkflowRoleActivity(role, `${row.task_id} stage ${stageIdx + 1}`);
  invocations.unshift(invocation);
  await Promise.all([saveCoordinatorTasks(rows), saveWorkStreams(streams), saveAgentRuns(runs), saveAgentEvents(events), saveDispatchLog(dispatchLog), saveModelInvocations(invocations)]);
  if (row.status === 'complete' || row.status === 'blocked' || row.status === 'stopped') {
    await clearWorkflowRoleActivity(row.status === 'complete' ? `Coordinator workflow complete: ${row.task_id}` : `Coordinator stopped: ${row.task_id}`);
  }

}

setInterval(() => {
  maybeRunCoordinatorTick().catch((err) => console.error('coordinator tick failed', err.message));
  detectStalledCoordinatorTasks().catch((err) => console.error('coordinator stall detector failed', err.message));
}, 8000);


function deriveTaskLiveness(task) {
  const updatedAt = task?.updatedAt || task?.createdAt || null;
  if (!updatedAt) return { state: 'unknown', lastProgressAt: null, reason: 'No timestamp available' };
  const ageMs = Date.now() - new Date(updatedAt).getTime();
  const status = String(task?.status || '').toLowerCase();
  if (status === 'complete') return { state: 'complete', lastProgressAt: updatedAt, reason: 'Workflow completed' };
  if (status === 'failed') return { state: 'failed', lastProgressAt: updatedAt, reason: task?.workflow_state?.failureReason || task?.workflow_state?.stopReason || 'Task failed', runtimeConfirmed: false };
  if (status === 'blocked' || status === 'stopped') return { state: status, lastProgressAt: updatedAt, reason: task?.workflow_state?.stopReason || status, runtimeConfirmed: false };
  if (ageMs > 90000) return { state: 'stalled', lastProgressAt: updatedAt, reason: 'No stage advancement for more than 90 seconds', runtimeConfirmed: false };
  if (ageMs > 20000) return { state: 'waiting', lastProgressAt: updatedAt, reason: 'Waiting for next autonomous coordinator tick', runtimeConfirmed: false };
  return { state: 'running', lastProgressAt: updatedAt, reason: 'Coordinator actively progressing task', runtimeConfirmed: true };
}


async function detectStalledCoordinatorTasks() {
  const rows = await loadCoordinatorTasks();
  const events = await loadAgentEvents();
  let changed = false;
  const nowIso = new Date().toISOString();
  const runs = await loadAgentRuns();
  for (const row of rows) {
    const activeRun = runs.find((run) => String(run.taskId || '') === String(row.task_id) && ['running', 'queued', 'in-progress'].includes(String(run.status || run.lifecycle || '').toLowerCase()));
    const liveness = deriveTaskLiveness(row);
    if (row.workflow_state?.stopReason === 'invalid-output-packet' && row.status !== 'failed') {
      row.status = 'failed';
      row.updatedAt = nowIso;
      row.workflow_state.failureReason = 'Invalid output packet';
      events.unshift({ id: crypto.randomUUID(), streamId: row.task_id, agentId: 'idris', kind: 'monitor', status: 'error', summary: `${row.task_id} failed`, detail: 'Invalid output packet', timestamp: nowIso });
      changed = true;
      continue;
    }
    const latestArtifact = Array.isArray(row.artifacts) ? row.artifacts[0] : null;
    if (!activeRun && latestArtifact?.truthLevel === 'spawned-worker' && latestArtifact?.workerOutcome === 'completed' && latestArtifact?.announceStatus !== 'received' && row.status !== 'stalled') {
      row.status = 'stalled';
      row.updatedAt = nowIso;
      row.workflow_state = row.workflow_state || {};
      row.workflow_state.stopReason = 'worker-announce-timeout';
      row.workflow_state.lastMonitoringNote = `Worker ${latestArtifact.workerSessionId || 'unknown'} completed without a received announce payload.`;
      events.unshift({ id: crypto.randomUUID(), streamId: row.task_id, agentId: 'idris', kind: 'monitor', status: 'warn', summary: `${row.task_id} worker announce timed out`, detail: row.workflow_state.lastMonitoringNote, timestamp: nowIso });
      changed = true;
      continue;
    }
    if (!activeRun && liveness.state === 'stalled' && row.status !== 'stalled') {
      row.status = 'stalled';
      row.updatedAt = nowIso;
      row.workflow_state = row.workflow_state || {};
      row.workflow_state.stopReason = 'stalled-no-progress';
      row.workflow_state.lastMonitoringNote = liveness.reason;
      events.unshift({ id: crypto.randomUUID(), streamId: row.task_id, agentId: 'idris', kind: 'monitor', status: 'warn', summary: `${row.task_id} stalled`, detail: liveness.reason, timestamp: nowIso });
      changed = true;
    }
  }
  if (changed) {
    if (events.length > 800) events.length = 800;
    await Promise.all([saveCoordinatorTasks(rows), saveAgentEvents(events)]);
  }
}

function summarizeLiveOrchestration({ coordinatorTasks, streams, runs, crewAgents, modelInvocations = [] }) {
  const activeRun = (runs || []).find((run) => ['running', 'queued', 'in-progress'].includes(String(run.status || run.lifecycle || '').toLowerCase()));
  const activeTask = (coordinatorTasks || []).slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).find((task) => ['in-progress', 'running', 'planned', 'blocked'].includes(String(task.status || '').toLowerCase()));
  const activeStream = (streams || []).slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).find((stream) => ['running', 'in-progress', 'awaiting-qc', 'rework-required'].includes(String(stream.status || '').toLowerCase()) && (!activeTask || stream.taskId === activeTask.task_id));
  const latestArtifact = activeTask?.artifacts?.[0] || null;
  const latestInvocation = (modelInvocations || []).find((inv) => String(inv.taskId || '') === String(activeTask?.task_id || ''));
  const taskLiveness = activeTask ? deriveTaskLiveness(activeTask) : { state: 'idle', lastProgressAt: null };
  const currentRole = activeTask ? (activeTask.workflow?.[activeTask.workflow_state?.stageIndex || 0] || latestArtifact?.role || null) : null;
  const activeRole = activeRun?.role || currentRole;
  const activeModel = activeRun?.model || latestArtifact?.model || null;
  const runtimeTruthSource = activeRun?.runtimeTruthSource || latestArtifact?.runtimeTruthSource || null;
  const workerSessionState = activeRun?.workerSessionState || latestArtifact?.announceStatus || null;
  const workerSessionId = activeRun?.workerSessionId || latestArtifact?.workerSessionId || null;
  const workerRunId = activeRun?.workerRunId || latestArtifact?.workerRunId || null;
  const truthLevel = activeRun?.truthLevel || latestArtifact?.truthLevel || 'coordinator-simulated';
  const activeAgentId = activeRun?.agentId || activeStream?.ownerAgentId || activeTask?.ownerAgentId || null;
  const latestSummary = latestArtifact?.next_step_recommendation || latestArtifact?.output?.recommended_next_step || latestArtifact?.output?.result?.summary || activeTask?.next_step || null;
  return {
    activeTaskId: activeTask?.task_id || activeStream?.taskId || activeStream?.futureItemId || null,
    activeObjective: activeTask?.objective || activeStream?.objective || activeStream?.title || null,
    activeStage: activeRole || null,
    activeAgentId: activeAgentId || 'idris',
    coordinatingAgentId: activeTask ? 'idris' : null,
    activeSpecialistRole: activeRole || null,
    activeSpecialistLabel: activeRole ? `${activeRole}` : null,
    coordinatorLabel: activeTask ? 'Idris' : null,
    activeModel,
    latestSummary,
    latestArtifactId: latestArtifact?.id || null,
    monitoringState: taskLiveness.state,
    lastProgressAt: taskLiveness.lastProgressAt,
    reason: taskLiveness.reason,
    runtimeConfirmed: truthLevel === 'spawned-worker' || (!!taskLiveness.runtimeConfirmed && ['session-backed','invocation-backed','strong'].includes(String(latestInvocation?.truthLevel || activeRun?.proofStrength || '').toLowerCase())),
    runtimeTruthSource,
    truthLevel,
    workerSessionState,
    proofStrength: latestInvocation?.proofStrength || activeRun?.proofStrength || latestArtifact?.proofStrength || 'weak',
    workerSessionId,
    workerRunId,
    latestInvocationId: latestInvocation?.invocationId || null,
    latestInvocationStatus: latestInvocation?.status || null,
    latestInvocationModel: latestInvocation?.model || null,
    latestInvocationStartedAt: latestInvocation?.requestStartedAt || null,
    latestInvocationCompletedAt: latestInvocation?.completedAt || latestInvocation?.failedAt || null,
    lastStatusRefreshAt: new Date().toISOString(),
    status: activeTask || activeRun || activeStream ? 'active' : 'idle',
  };
}

app.get('/api/build-meta', async (req, res) => {
  res.json({ buildStamp: dashboardBuildStamp });
});

app.get('/api/dashboard', async (req, res) => {
  setNoCacheHeaders(res);
  const includeUsage = String(req.query.includeUsage || '').toLowerCase() === '1';
  const forceUsage = String(req.query.refreshUsage || '').toLowerCase() === '1';
  const [identity, user, soul, documentation, gateway, openclawService, git, backup, usage, memoryFiles, devTasks, coordinatorTasks, workLog, dispatchLog, futureWork, futureGuides, crewAgents, crewActivity, agentContracts, streams, runs, events, orchestrationPolicy, modelInvocations, crewChatMessages, crewChatPersonality, crewChatSettings, crewChatRooms] = await Promise.all([
    readMarkdown('IDENTITY.md'),
    readMarkdown('USER.md'),
    readMarkdown('SOUL.md'),
    readMarkdown('docs/OPENCLAW_INFRASTRUCTURE.md'),
    gatewayStatus(),
    serviceStatus('openclaw-gateway.service'),
    gitStatus(),
    backupStatus(),
    includeUsage ? usageStatus({ force: forceUsage }) : Promise.resolve(usageCache?.payload || null),
    memoryEntries(),
    loadDevTasks(),
    loadCoordinatorTasks(),
    loadWorkLog(),
    loadDispatchLog(),
    loadFutureWork(),
    loadFutureGuides(),
    loadCrewAgents(),
    loadCrewActivity(),
    loadAgentContracts(),
    loadWorkStreams(),
    loadAgentRuns(),
    loadAgentEvents(),
    loadAgentModelPolicy(),
    loadModelInvocations(),
    loadCrewChatMessages(),
    loadCrewChatPersonality(),
    loadCrewChatSettings(),
    loadCrewChatRooms(),
  ]);

  const coordinatorTasksWithLiveness = (coordinatorTasks || []).map((task) => {
    const latestInvocation = (modelInvocations || []).find((inv) => String(inv.taskId || '') === String(task.task_id || ''));
    return { ...task, liveness: deriveTaskLiveness(task), latestInvocation };
  });
  const liveOrchestration = summarizeLiveOrchestration({ coordinatorTasks: coordinatorTasksWithLiveness, streams, runs, crewAgents, modelInvocations });

  res.json({
    identity,
    user,
    soul,
    documentation,
    gateway,
    openclawService,
    gitStatus: git,
    backup,
    usage,
    memoryFiles,
    devTasks,
    coordinatorTasks: coordinatorTasksWithLiveness,
    workLog,
    dispatchLog,
    futureWork,
    futureGuides,
    crewAgents,
    crewActivity,
    agentContracts,
    crewChat: {
      messages: crewChatMessages,
      personality: ensurePersonalityRows(crewChatPersonality, crewAgents),
      settings: { ...DEFAULT_CHAT_SETTINGS, ...(crewChatSettings || {}) },
      rooms: crewChatRooms,
    },
    orchestration: { streams, runs, events },
    orchestrationPolicy,
    modelInvocations,
    liveOrchestration,
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/dev-tasks', async (req, res) => {
  const { title, description } = req.body || {};
  await markCoordinatorIngress('POST /api/dev-tasks');
  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Title is required' });
  }
  const tasks = await loadDevTasks();
  const next = createDevTask({ title, description });
  tasks.unshift(next);
  await saveDevTasks(tasks);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Dev task created: ${next.title}`,
    summary: next.description || 'New dev cycle task queued.',
    models: [next.stageAgent || 'google-gemini-cli/gemini-3-flash-preview'],
  });
  res.status(201).json(next);
});

app.post('/api/dev-tasks/:id/advance', async (req, res) => {
  const { id } = req.params;
  const { note } = req.body || {};
  const tasks = await loadDevTasks();
  const task = tasks.find((entry) => entry.id === id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  const current = STAGE_MAP[task.stage];
  if (!current) {
    return res.status(400).json({ error: 'Unknown pipeline stage' });
  }
  if (!current.next) {
    return res.status(400).json({ error: 'Task already at final stage' });
  }
  const nextStage = STAGE_MAP[current.next];
  task.stage = nextStage.key;
  task.stageAgent = randomBuilder();
  appendHistory(task, {
    type: 'advance',
    from: current.key,
    to: nextStage.key,
    note: (note || '').trim(),
  });
  await saveDevTasks(tasks);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Dev task advanced: ${task.title}`,
    summary: `${current.key} -> ${nextStage.key}`,
    models: [task.stageAgent || 'google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(task);
});

app.post('/api/dev-tasks/:id/return', async (req, res) => {
  const { id } = req.params;
  const { note } = req.body || {};
  const tasks = await loadDevTasks();
  const task = tasks.find((entry) => entry.id === id);
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }
  const current = STAGE_MAP[task.stage];
  if (!current || !current.prev) {
    return res.status(400).json({ error: 'Cannot return from current stage' });
  }
  const limit = RETURN_LIMITS[current.key] || 0;
  const used = task.returnCounts[current.key] || 0;
  if (used >= limit) {
    return res.status(400).json({ error: 'Return limit reached for this stage' });
  }
  const target = STAGE_MAP[current.prev];
  task.returnCounts[current.key] = used + 1;
  task.stage = target.key;
  task.stageAgent = randomBuilder();
  appendHistory(task, {
    type: 'return',
    from: current.key,
    to: target.key,
    note: (note || '').trim(),
    remainingReturns: limit - task.returnCounts[current.key],
  });
  await saveDevTasks(tasks);
  await appendWorkLogEntry({
    type: 'fix',
    title: `Dev task returned: ${task.title}`,
    summary: `${current.key} -> ${target.key}`,
    models: [task.stageAgent || 'google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(task);
});

app.get('/api/coordinator/tasks', async (req, res) => {
  const rows = await loadCoordinatorTasks();
  res.json(rows);
});

app.post('/api/coordinator/tasks', async (req, res) => {
  const { objective, mode, strictness, guardrails } = req.body || {};
  if (!objective || !String(objective).trim()) {
    return res.status(400).json({ error: 'objective is required' });
  }
  const rows = await loadCoordinatorTasks();
  const normalizedMode = mode === 'research->build' ? 'hybrid' : mode;
  const entry = createCoordinatorTask({ objective, mode: normalizedMode, strictness });
  if (guardrails && typeof guardrails === 'object') {
    entry.guardrails = {
      maxIterations: Math.max(1, Math.min(20, Number(guardrails.maxIterations || entry.guardrails.maxIterations))),
      minConfidence: Math.max(0.1, Math.min(0.99, Number(guardrails.minConfidence || entry.guardrails.minConfidence))),
      parallelResearchMax: Math.max(1, Math.min(3, Number(guardrails.parallelResearchMax || entry.guardrails.parallelResearchMax))),
    };
  }
  rows.unshift(entry);
  if (rows.length > 200) rows.length = 200;
  await saveCoordinatorTasks(rows);
  await markCrewStatus('idris', 'working', 'Coordinator task created', entry.objective || entry.task_id);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Coordinator task created: ${entry.task_id}`,
    summary: `${entry.mode} · ${entry.objective}`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.status(201).json(entry);
});

app.patch('/api/coordinator/tasks/:id', async (req, res) => {
  const { id } = req.params;
  const rows = await loadCoordinatorTasks();
  const row = rows.find((r) => r.id === id || r.task_id === id);
  if (!row) return res.status(404).json({ error: 'Coordinator task not found' });
  const { status, next_step, artifacts, plan, strictness, guardrails } = req.body || {};
  if (status !== undefined) row.status = String(status || row.status).trim();
  if (next_step !== undefined) row.next_step = String(next_step || '').trim();
  if (Array.isArray(artifacts)) row.artifacts = artifacts;
  if (Array.isArray(plan)) row.plan = plan;
  if (strictness && REVIEW_STRICTNESS_THRESHOLDS[strictness]) row.strictness = strictness;
  if (guardrails && typeof guardrails === 'object') {
    row.guardrails = row.guardrails || { ...DEFAULT_GUARDRAILS };
    if (guardrails.maxIterations !== undefined) row.guardrails.maxIterations = Math.max(1, Math.min(20, Number(guardrails.maxIterations || row.guardrails.maxIterations)));
    if (guardrails.minConfidence !== undefined) row.guardrails.minConfidence = Math.max(0.1, Math.min(0.99, Number(guardrails.minConfidence || row.guardrails.minConfidence)));
    if (guardrails.parallelResearchMax !== undefined) row.guardrails.parallelResearchMax = Math.max(1, Math.min(3, Number(guardrails.parallelResearchMax || row.guardrails.parallelResearchMax)));
  }
  row.updatedAt = new Date().toISOString();
  await saveCoordinatorTasks(rows);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Coordinator task updated: ${row.task_id}`,
    summary: `Status=${row.status}`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(row);
});

app.post('/api/coordinator/tasks/:id/worker-announce', async (req, res) => {
  const { id } = req.params;
  const { workerSessionId, workerRunId, announceStatus, announceSummary, output } = req.body || {};
  const rows = await loadCoordinatorTasks();
  const row = rows.find((r) => r.id === id || r.task_id === id);
  if (!row) return res.status(404).json({ error: 'Coordinator task not found' });
  const artifact = Array.isArray(row.artifacts) ? row.artifacts.find((entry) => String(entry.workerSessionId || '') === String(workerSessionId || '') || String(entry.workerRunId || '') === String(workerRunId || '')) : null;
  if (!artifact) return res.status(404).json({ error: 'Worker artifact not found' });
  artifact.announceStatus = announceStatus || artifact.announceStatus || 'received';
  artifact.announceSummary = announceSummary || artifact.announceSummary || null;
  if (output && !artifact.output) artifact.output = output;
  row.workflow_state = row.workflow_state || {};
  row.workflow_state.lastAnnounceStatus = artifact.announceStatus;
  row.workflow_state.lastAnnounceSummary = artifact.announceSummary;
  row.updatedAt = new Date().toISOString();
  await saveCoordinatorTasks(rows);
  res.json({ ok: true, taskId: row.task_id, workerSessionId: artifact.workerSessionId, workerRunId: artifact.workerRunId, announceStatus: artifact.announceStatus });
});

app.post('/api/coordinator/tasks/:id/run', async (req, res) => {
  const { id } = req.params;
  const rows = await loadCoordinatorTasks();
  const row = rows.find((r) => r.id === id || r.task_id === id);
  if (!row) return res.status(404).json({ error: 'Coordinator task not found' });

  row.workflow = row.workflow || [...(WORKFLOW_TEMPLATES[row.mode] || WORKFLOW_TEMPLATES.hybrid)];
  row.workflow_state = row.workflow_state || { stageIndex: 0, loops: 0, transitions: [], stopReason: null };
  row.guardrails = { ...DEFAULT_GUARDRAILS, ...(row.guardrails || {}) };
  if ((row.workflow_state.loops || 0) >= row.guardrails.maxIterations) {
    row.status = 'halted';
    row.workflow_state.stopReason = 'max-iterations';
    row.updatedAt = new Date().toISOString();
    await saveCoordinatorTasks(rows);
    return res.status(409).json({ error: 'Max iterations reached', row });
  }

  ensureIdrisWorkflowOwnership(row);
  const stageIdx = Number(row.workflow_state.stageIndex || 0);
  const role = row.workflow[stageIdx] || 'writer';
  const roleModelPolicy = await resolveRoleModel(role);
  const stepText = (row.plan || [])[Math.min(stageIdx, (row.plan || []).length - 1)] || row.next_step || 'Execute workflow stage';
  const handoff = buildHandoffPacket(row, role, stepText);
  row.workflow_state.currentPacket = handoff;

  // FW-015 Phase 3: All roles use real spawned workers via spawnRoleWorker.
  let workerResult;
  try {
    workerResult = await spawnRoleWorker({ role, task: row, stepText, handoff, roleModelPolicy });
  } catch (workerErr) {
    console.error(`[run] spawnRoleWorker(${role}) threw:`, workerErr.message);
    workerResult = {
      success: false,
      error: workerErr.message,
      output: buildRoleErrorOutput(role, 'failed', workerErr.message),
      workerSessionId: `worker-${role}-${Date.now()}`,
      workerRunId: null,
      workerSessionKey: null,
      announceToken: null,
      announceStatus: 'failed',
      announceSummary: workerErr.message,
      workerStartedAt: new Date().toISOString(),
      workerCompletedAt: new Date().toISOString(),
      workerOutcome: 'failed',
      truthLevel: 'spawned-worker',
      runtimeTruthSource: 'spawn-attempt-failed',
      proofStrength: 'weak',
      transcriptPath: null,
    };
  }
  const output = workerResult.output;
  const workerSessionId = workerResult.workerSessionId || null;
  const workerRunId = workerResult.workerRunId || null;
  const truthLevel = workerResult.truthLevel || 'spawned-worker';
  const transcriptPath = workerResult.transcriptPath || null;

  const validation = validateRoleOutputPacket(role, output);
  if (!validation.ok) {
    row.status = 'blocked';
    row.updatedAt = new Date().toISOString();
    row.workflow_state.stopReason = 'invalid-output-packet';
    row.workflow_state.lastValidation = validation;
    await saveCoordinatorTasks(rows);
    return res.status(422).json({ error: 'Invalid output packet', validation, row });
  }
  row.workflow_state.lastValidation = validation;
  const nowIso = new Date().toISOString();
  const artifact = {
    id: crypto.randomUUID(),
    role,
    model: roleModelPolicy.primary || 'google-gemini-cli/gemini-3-flash-preview',
    modelPolicy: roleModelPolicy,
    step_index: stageIdx,
    step_text: stepText,
    handoff,
    output,
    validation,
    assumptions: output?.assumptions || [],
    issues: output?.issues || [],
    confidence: output?.confidence ?? null,
    next_step_recommendation: output?.recommended_next_step || null,
    result_snapshot: output?.result || null,
    workerSessionId,
    workerRunId,
    workerSessionKey: workerResult.workerSessionKey || null,
    workerStartedAt: workerResult.workerStartedAt || nowIso,
    workerCompletedAt: workerResult.workerCompletedAt || nowIso,
    workerOutcome: workerResult.workerOutcome || (workerResult.success ? 'completed' : 'failed'),
    announceToken: workerResult.announceToken || null,
    announceStatus: workerResult.announceStatus || null,
    announceSummary: workerResult.announceSummary || null,
    truthLevel,
    runtimeTruthSource: workerResult.runtimeTruthSource || 'spawned-worker',
    proofStrength: workerResult.proofStrength || 'weak',
    transcriptPath,
    ranAt: nowIso,
  };

  row.artifacts = Array.isArray(row.artifacts) ? row.artifacts : [];
  row.artifacts.unshift(artifact);
  recordTaskMemory(row, artifact);

  const stepEval = nextStageIndex(row, output?.result?.status);
  row.workflow_state.loops = Number(row.workflow_state.loops || 0) + 1;
  row.workflow_state.stageIndex = stepEval.nextIndex;
  row.workflow_state.transitions = row.workflow_state.transitions || [];
  row.workflow_state.stageOutputs = row.workflow_state.stageOutputs || [];
  row.workflow_state.transitions.unshift({ at: nowIso, role, decision: output?.result?.status || 'advance', nextStageIndex: stepEval.nextIndex, loopedBack: !!stepEval.loopedBack, returnRole: stepEval.returnRole || null });
  row.workflow_state.stageOutputs.unshift({
    at: nowIso,
    role,
    artifactId: artifact.id,
    confidence: artifact.confidence,
    assumptions: artifact.assumptions,
    issues: artifact.issues,
    next_step_recommendation: artifact.next_step_recommendation,
    result_snapshot: artifact.result_snapshot,
  });
  if (row.workflow_state.transitions.length > 80) row.workflow_state.transitions.length = 80;
  if (row.workflow_state.stageOutputs.length > 80) row.workflow_state.stageOutputs.length = 80;

  if (stepEval.complete) {
    row.status = 'complete';
    row.next_step = 'Task complete';
    row.workflow_state.stopReason = 'workflow-complete';
  } else {
    row.status = 'in-progress';
    row.next_step = stepEval.loopedBack && stepEval.returnRole ? `Return to ${stepEval.returnRole} for fixes` : `Run ${row.workflow[stepEval.nextIndex]} stage`;
  }
  row.updatedAt = nowIso;
  row.workflow_state.reconciledBy = 'idris';
  row.workflow_state.lastReconciledAt = nowIso;

  const [streams, runs, events] = await Promise.all([loadWorkStreams(), loadAgentRuns(), loadAgentEvents()]);
  let stream = streams.find((s) => s.taskId === row.task_id);
  if (!stream) {
    stream = { id: crypto.randomUUID(), taskId: row.task_id, objective: row.objective, mode: row.mode, status: 'running', startedAt: nowIso, updatedAt: nowIso, strictness: row.strictness, ownerAgentId: 'idris', ownerRole: 'orchestrator' };
    streams.unshift(stream);
  }
  stream.status = row.status === 'complete' ? 'complete' : 'running';
  stream.updatedAt = nowIso;
  stream.ownerAgentId = 'idris';
  stream.ownerRole = 'orchestrator';

  runs.unshift({
    id: crypto.randomUUID(),
    streamId: stream.id,
    taskId: row.task_id,
    role,
    lifecycle: 'complete', // FW-015: stage execution is done; mark run complete so hasActive guard doesn't block next tick
    confidence: output?.confidence || null,
    strictness: row.strictness,
    guardrails: row.guardrails,
    inputPacket: handoff,
    outputPacket: output,
    validation,
    assumptions: artifact.assumptions,
    issues: artifact.issues,
    nextStepRecommendation: artifact.next_step_recommendation,
    resultSnapshot: artifact.result_snapshot,
    startedAt: nowIso,
    finishedAt: nowIso,
  });
  if (runs.length > 500) runs.length = 500;

  events.unshift({ id: crypto.randomUUID(), streamId: stream.id, agentId: role, kind: 'handoff', status: output?.result?.status === 'fail' ? 'warn' : 'info', summary: `${role} executed stage ${stageIdx + 1} (${validation.ok ? 'validated' : 'invalid'})`, detail: stepEval.loopedBack && stepEval.returnRole ? `Reconciled by Idris. Review failed; returning to ${stepEval.returnRole} for fixes.` : `Reconciled by Idris. ${artifact.next_step_recommendation || ''}`.trim(), timestamp: nowIso });
  if (events.length > 800) events.length = 800;

  const dispatchLog = await loadDispatchLog();
  dispatchLog.unshift({
    id: crypto.randomUUID(),
    timestamp: nowIso,
    model: roleModelPolicy.primary || 'google-gemini-cli/gemini-3-flash-preview',
    modelSource: roleModelPolicy.source || 'unknown',
    fallbacks: roleModelPolicy.fallbacks || [],
    allowedTools: roleModelPolicy.allowedTools || [],
    disallowedTools: roleModelPolicy.disallowedTools || [],
    tier: roleModelPolicy.tier || 'unknown',
    taskSummary: `${row.task_id} ${role} stage ${stageIdx + 1}`,
    status: row.status,
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: 0,
  });
  if (dispatchLog.length > 200) dispatchLog.length = 200;

  await markWorkflowRoleActivity(role, `${row.task_id} stage ${stageIdx + 1}`);
  await Promise.all([saveCoordinatorTasks(rows), saveWorkStreams(streams), saveAgentRuns(runs), saveAgentEvents(events), saveDispatchLog(dispatchLog)]);
  await clearWorkflowRoleActivity(
    row.status === 'complete'
      ? `Coordinator workflow complete: ${row.task_id}`
      : `Coordinator returned to standby after dispatching ${role} on ${row.task_id}`
  );

  await appendWorkLogEntry({
    type: 'feature',
    title: `Coordinator step executed: ${row.task_id}`,
    summary: `${role} ran stage ${stageIdx + 1} (${row.status})`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(row);
});

app.post('/api/coordinator/tasks/:id/stop', async (req, res) => {
  const { id } = req.params;
  const rows = await loadCoordinatorTasks();
  const row = rows.find((r) => r.id === id || r.task_id === id);
  if (!row) return res.status(404).json({ error: 'Coordinator task not found' });
  row.status = 'stopped';
  row.next_step = 'Stopped by user';
  row.updatedAt = new Date().toISOString();
  row.workflow_state = row.workflow_state || {};
  row.workflow_state.stopReason = 'user-stop';
  await saveCoordinatorTasks(rows);
  await clearWorkflowRoleActivity(`Stopped by user: ${row.task_id}`);
  await appendWorkLogEntry({
    type: 'fix',
    title: `Coordinator task stopped: ${row.task_id}`,
    summary: 'Stopped by user request',
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(row);
});

app.get('/api/coordinator/contracts', async (req, res) => {
  res.json({ roleContracts: ROLE_CONTRACTS, workflows: WORKFLOW_TEMPLATES, strictnessThresholds: REVIEW_STRICTNESS_THRESHOLDS, defaultGuardrails: DEFAULT_GUARDRAILS });
});

app.post('/api/log', (req, res) => {
  console.log('CLIENT LOG', JSON.stringify(req.body));
  res.sendStatus(204);
});

// --- Dispatch Log ---
// (Already defined at top of file)

// --- Future Guides ---
const FUTURE_GUIDES_DIR = path.join(WORKSPACE, '-Future Work');

function extractGuideNameFromNotes(notes) {
  return (String(notes || '').match(/Guide:\s*([^\n]+\.md)/i)?.[1] || '').trim() || null;
}

function upsertTopField(content, label, value) {
  const line = `${label}: ${value}`;
  const text = String(content || '');
  const re = new RegExp(`^${label}:\\s*.*$`, 'mi');
  if (re.test(text)) return text.replace(re, line);
  return `${line}\n${text}`;
}

async function touchGuideTimestamps(guideName, createdAtHint) {
  if (!guideName) return;
  const full = path.join(FUTURE_GUIDES_DIR, guideName);
  try {
    const nowIso = new Date().toISOString();
    const raw = await fs.readFile(full, 'utf8');
    const createdMatch = String(raw).match(/^Created:\s*(.+)$/mi);
    const created = createdMatch?.[1]?.trim() || createdAtHint || nowIso;
    let next = upsertTopField(raw, 'Created', created);
    next = upsertTopField(next, 'Last Updated', nowIso);
    if (next !== raw) await fs.writeFile(full, next);
  } catch {
    // no-op if guide file is missing
  }
}

async function ensureGuideTopTimestamps(guideName, createdAtHint, updatedAtHint) {
  if (!guideName) return;
  const full = path.join(FUTURE_GUIDES_DIR, guideName);
  try {
    const raw = await fs.readFile(full, 'utf8');
    const created = (String(raw).match(/^Created:\s*(.+)$/mi)?.[1] || '').trim() || createdAtHint || new Date().toISOString();
    const updated = (String(raw).match(/^Last Updated:\s*(.+)$/mi)?.[1] || '').trim() || updatedAtHint || created;
    let next = upsertTopField(raw, 'Created', created);
    next = upsertTopField(next, 'Last Updated', updated);
    if (next !== raw) await fs.writeFile(full, next);
  } catch {
    // no-op if guide file is missing
  }
}

async function loadFutureGuides() {
  try {
    const files = await fs.readdir(FUTURE_GUIDES_DIR);
    const entries = await Promise.all(
      files
        .filter((file) => file.toLowerCase().endsWith('.md'))
        .map(async (file) => {
          const full = path.join(FUTURE_GUIDES_DIR, file);
          const content = await fs.readFile(full, 'utf8');
          const st = await fs.stat(full);
          return {
            name: file,
            updatedAt: st.mtime.toISOString(),
            content,
            sections: parseGuideSections(content),
          };
        })
    );
    entries.sort((a, b) => a.name.localeCompare(b.name));
    return entries;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function parseGuideSections(content) {
  const lines = content.split('\n');
  const sections = [];
  let current = { header: 'Overview', body: '' };
  for (const line of lines) {
    if (line.startsWith('## ')) {
      sections.push({ ...current });
      current = { header: line.substring(3).trim(), body: '' };
      continue;
    }
    if (line.startsWith('# ')) {
      sections.push({ ...current });
      current = { header: line.substring(2).trim(), body: '' };
      continue;
    }
    current.body += (current.body ? '\n' : '') + line;
  }
  sections.push({ ...current });

  const filtered = sections.filter((section) => {
    const body = String(section.body || '').trim();
    const header = String(section.header || '').trim();
    if (!body && /^overview$/i.test(header)) return false;
    return Boolean(header || body);
  });

  const hasOverview = filtered.some((s) => /^overview$/i.test(String(s.header || '').trim()) && String(s.body || '').trim());
  if (hasOverview) return filtered;

  const findBody = (name) => {
    const sec = filtered.find((s) => String(s.header || '').trim().toLowerCase() === name.toLowerCase());
    return String(sec?.body || '').trim();
  };
  const firstLine = (text) => String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';

  const productGoal = firstLine(findBody('Product Goal')).replace(/^>\s*/, '');
  const problem = firstLine(findBody('Problem Statement')).replace(/^>\s*/, '');
  const scopeRaw = findBody('Scope');
  const scopeBullets = scopeRaw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .slice(0, 2)
    .map((l) => l.replace(/^-\s*/, '• '));

  const overviewParts = [];
  if (productGoal) overviewParts.push(productGoal);
  if (problem) overviewParts.push(problem);
  if (scopeBullets.length) overviewParts.push(...scopeBullets);

  if (overviewParts.length) {
    return [{ header: 'Overview', body: overviewParts.join('\n\n') }, ...filtered];
  }
  return filtered;
}

app.get('/api/future-guides', async (req, res) => {
  const guides = await loadFutureGuides();
  res.json(guides.map((guide) => ({
    name: guide.name,
    sections: parseGuideSections(guide.content),
  })));
});


// --- Future Work ---
const FUTURE_WORK_PATH = path.join(DATA_DIR, 'future_work.json');

async function loadFutureWork() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(FUTURE_WORK_PATH, 'utf8');
    const rows = JSON.parse(payload);
    const normalizedRows = Array.isArray(rows)
      ? rows.map((row, idx) => {
          const normalized = {
            status: row.status || 'not-started',
            itemId: row.itemId || `FW-${String(idx + 1).padStart(3, '0')}`,
            ...row,
          };
          return ensureFutureNoteTimestamps(normalized);
        })
      : [];

    await Promise.all(
      normalizedRows.map((row) => ensureGuideTopTimestamps(
        extractGuideNameFromNotes(row.notes),
        row.requestedAt,
        row.updatedAt || row.requestedAt,
      ))
    );

    return normalizedRows;
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function saveFutureWork(log) {
  await ensureDataDir();
  await fs.writeFile(FUTURE_WORK_PATH, JSON.stringify(log, null, 2));
}

function upsertNoteTimestamp(notes, label, isoString) {
  const safeIso = String(isoString || '').trim();
  const base = String(notes || '').trim();
  const re = new RegExp(`^${label}:\\s*.+$`, 'mi');
  if (re.test(base)) {
    return base.replace(re, `${label}: ${safeIso}`);
  }
  return `${base}${base ? '\n' : ''}${label}: ${safeIso}`;
}

function ensureFutureNoteTimestamps(entry) {
  const created = entry.requestedAt || new Date().toISOString();
  const updated = entry.updatedAt || created;
  let nextNotes = String(entry.notes || '').trim();
  nextNotes = upsertNoteTimestamp(nextNotes, 'Created', created);
  nextNotes = upsertNoteTimestamp(nextNotes, 'Updated', updated);
  entry.notes = nextNotes;
  if (!entry.requestedAt) entry.requestedAt = created;
  if (!entry.updatedAt) entry.updatedAt = updated;
  return entry;
}

app.get('/api/future-work', async (req, res) => {
  const log = await loadFutureWork();
  res.json(log);
});

app.post('/api/future-work', async (req, res) => {
  const { title, summary, owner, notes, status } = req.body || {};
  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Title is required' });
  }
  const log = await loadFutureWork();
  const nextNum = log
    .map((r) => Number(String(r.itemId || '').replace('FW-', '')))
    .filter((n) => Number.isFinite(n))
    .reduce((max, n) => Math.max(max, n), 0) + 1;
  const nowIso = new Date().toISOString();
  const entry = ensureFutureNoteTimestamps({
    id: crypto.randomUUID(),
    itemId: `FW-${String(nextNum).padStart(3, '0')}`,
    status: ['complete', 'in-progress', 'not-started'].includes(status) ? status : 'not-started',
    title: title.trim(),
    summary: (summary || '').trim(),
    owner: (owner || '').trim(),
    notes: (notes || '').trim(),
    requestedAt: nowIso,
    updatedAt: nowIso,
  });
  log.unshift(entry);
  if (log.length > 200) log.length = 200;
  await saveFutureWork(log);
  await ensureGuideTopTimestamps(extractGuideNameFromNotes(entry.notes), entry.requestedAt, entry.updatedAt);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Future request logged: ${entry.itemId} ${entry.title}`,
    summary: entry.summary || 'Future work request captured automatically.',
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.status(201).json(entry);
});

app.patch('/api/future-work/:itemId', async (req, res) => {
  const { itemId } = req.params;
  const { status, owner, notes } = req.body || {};
  const valid = ['complete', 'in-progress', 'not-started'];
  const log = await loadFutureWork();
  const row = log.find((r) => r.itemId === itemId || r.id === itemId);
  if (!row) return res.status(404).json({ error: 'Future work item not found' });
  if (status && valid.includes(status)) row.status = status;
  if (owner !== undefined) row.owner = String(owner || '').trim();
  if (notes !== undefined) row.notes = String(notes || '').trim();
  row.updatedAt = new Date().toISOString();
  ensureFutureNoteTimestamps(row);
  await saveFutureWork(log);
  await touchGuideTimestamps(extractGuideNameFromNotes(row.notes), row.requestedAt);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Future item updated: ${row.itemId} ${row.title}`,
    summary: `Status=${row.status}`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(row);
});

// --- Work Log ---

async function loadDispatchLog() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(DISPATCH_LOG_PATH, 'utf8');
    return JSON.parse(payload);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function saveDispatchLog(log) {
  await ensureDataDir();
  await fs.writeFile(DISPATCH_LOG_PATH, JSON.stringify(log, null, 2));
}

app.get('/api/dispatch-log', async (req, res) => {
  const log = await loadDispatchLog();
  res.json(log);
});

app.post('/api/dispatch-log', async (req, res) => {
  const { model, tier, taskSummary, status, tokensIn, tokensOut, latencyMs } = req.body || {};
  const entry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    model: model || 'unknown',
    tier: tier || 'unknown',
    taskSummary: (taskSummary || '').trim(),
    status: status || 'complete',
    tokensIn: tokensIn || 0,
    tokensOut: tokensOut || 0,
    latencyMs: latencyMs || 0,
  };
  const log = await loadDispatchLog();
  log.unshift(entry);
  if (log.length > 200) log.length = 200;
  await saveDispatchLog(log);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Dispatch logged: ${entry.model}`,
    summary: `${entry.taskSummary} (${entry.tier})`,
    models: [entry.model],
  });
  res.status(201).json(entry);
});

// --- Work Log ---
const WORK_LOG_PATH = path.join(DATA_DIR, 'work_log.json');

async function loadWorkLog() {
  await ensureDataDir();
  try {
    const payload = await fs.readFile(WORK_LOG_PATH, 'utf8');
    return JSON.parse(payload);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function saveWorkLog(log) {
  await ensureDataDir();
  await fs.writeFile(WORK_LOG_PATH, JSON.stringify(log, null, 2));
}

async function appendWorkLogEntry({ type = 'feature', title, summary = '', models = ['google-gemini-cli/gemini-3-flash-preview'] }) {
  if (!title) return;
  const validTypes = ['fix', 'feature', 'chore', 'refactor'];
  const entryType = validTypes.includes(type) ? type : 'feature';
  const log = await loadWorkLog();
  log.unshift({
    id: crypto.randomUUID(),
    type: entryType,
    title: String(title).trim(),
    summary: String(summary || '').trim(),
    models: Array.isArray(models) ? models : [String(models)],
    status: 'complete',
    requestedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  });
  await saveWorkLog(log);
}

app.get('/api/work-log', async (req, res) => {
  const log = await loadWorkLog();
  res.json(log);
});

app.post('/api/work-log', async (req, res) => {
  const { type, title, summary, models, status } = req.body || {};
  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Title is required' });
  }
  const validTypes = ['fix', 'feature', 'chore', 'refactor'];
  const entryType = validTypes.includes(type) ? type : 'feature';
  const entry = {
    id: crypto.randomUUID(),
    type: entryType,
    title: title.trim(),
    summary: (summary || '').trim(),
    models: Array.isArray(models) ? models : (models ? [models] : []),
    status: status || 'complete',
    requestedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
  };
  const log = await loadWorkLog();
  log.unshift(entry);
  await saveWorkLog(log);
  res.status(201).json(entry);
});

app.patch('/api/work-log/:id', async (req, res) => {
  const { id } = req.params;
  const updates = req.body || {};
  const log = await loadWorkLog();
  const entry = log.find(e => e.id === id);
  if (!entry) return res.status(404).json({ error: 'Entry not found' });
  const allowed = ['type', 'title', 'summary', 'models', 'status', 'completedAt'];
  for (const key of allowed) {
    if (updates[key] !== undefined) entry[key] = updates[key];
  }
  await saveWorkLog(log);
  res.json(entry);
});



app.get('/api/crew', async (req, res) => {
  const [crewAgents, crewActivity, contracts] = await Promise.all([loadCrewAgents(), loadCrewActivity(), loadAgentContracts()]);
  const now = Date.now();
  const normalized = crewAgents.map((agent) => {
    const last = agent.lastSeenAt ? Date.parse(agent.lastSeenAt) : 0;
    const recent = last && now - last < 5 * 60 * 1000;
    const base = String(agent.status || 'idle').toLowerCase();
    let computedStatus = base;
    if (base === 'working') {
      computedStatus = recent ? 'working' : 'idle';
    } else if (base === 'active') {
      computedStatus = recent ? 'working' : 'idle';
    } else if (!['idle', 'blocked', 'offline', 'degraded'].includes(base)) {
      computedStatus = recent ? 'working' : 'idle';
    }
    return {
      ...agent,
      computedStatus,
    };
  });
  res.json({ crewAgents: normalized, crewActivity, agentContracts: contracts });
});

app.post('/api/crew/activity', async (req, res) => {
  const { agentId, action, detail, status } = req.body || {};
  if (!agentId || !action) {
    return res.status(400).json({ error: 'agentId and action are required' });
  }
  const [agents, activity] = await Promise.all([loadCrewAgents(), loadCrewActivity()]);
  const nowIso = new Date().toISOString();
  const entry = {
    id: crypto.randomUUID(),
    agentId,
    action: String(action).trim(),
    detail: String(detail || '').trim(),
    timestamp: nowIso,
  };
  activity.unshift(entry);
  if (activity.length > 300) activity.length = 300;
  const idx = agents.findIndex((a) => a.id === agentId);
  if (idx >= 0) {
    agents[idx].lastSeenAt = nowIso;
    agents[idx].status = status || 'working';
  }
  await Promise.all([saveCrewActivity(activity), saveCrewAgents(agents)]);
  await appendWorkLogEntry({
    type: 'feature',
    title: `Crew activity logged: ${agentId}`,
    summary: entry.action,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.status(201).json(entry);
});

app.get('/api/crew-chat', async (req, res) => {
  setNoCacheHeaders(res);
  const [messages, agents, personality, settings, rooms] = await Promise.all([
    loadCrewChatMessages(),
    loadCrewAgents(),
    loadCrewChatPersonality(),
    loadCrewChatSettings(),
    loadCrewChatRooms(),
  ]);
  res.json({
    messages,
    personality: ensurePersonalityRows(personality, agents),
    settings: { ...DEFAULT_CHAT_SETTINGS, ...(settings || {}) },
    rooms,
  });
});



app.post('/api/crew-chat/rooms', async (req, res) => {
  const { name, memberIds } = req.body || {};
  const cleanName = String(name || '').trim().replace(/^#+/, '');
  if (!cleanName) return res.status(400).json({ error: 'name required' });
  const rooms = await loadCrewChatRooms();
  const normalized = cleanName.toLowerCase();
  const existing = rooms.find((room) => String(room.name || '').toLowerCase() === normalized || String(room.label || '').toLowerCase() === `#${normalized}`);
  if (existing) return res.status(409).json({ error: 'room already exists', room: existing });
  const members = ['zak', ...new Set((Array.isArray(memberIds) ? memberIds : []).filter(Boolean).map((id) => String(id).trim().toLowerCase()).filter((id) => id !== 'zak'))];
  const entry = {
    id: `room-${crypto.randomUUID()}`,
    name: normalized,
    label: `#${cleanName}`,
    members,
    createdAt: new Date().toISOString(),
    isDefault: false,
  };
  rooms.unshift(entry);
  await saveCrewChatRooms(rooms);
  res.status(201).json(entry);
});

app.delete('/api/crew-chat/rooms/:id', async (req, res) => {
  const { id } = req.params || {};
  if (!id) return res.status(400).json({ error: 'room id required' });
  const rooms = await loadCrewChatRooms();
  const index = rooms.findIndex((room) => room.id === id || room.name === id);
  if (index < 0) return res.status(404).json({ error: 'room not found' });
  const target = rooms[index];
  const isDefaultRoom = target?.isDefault || target?.id === 'room-bridge' || String(target?.name || '').toLowerCase() === 'bridge';
  if (isDefaultRoom) {
    return res.status(400).json({ error: 'default room cannot be deleted', room: target });
  }
  rooms.splice(index, 1);
  await saveCrewChatRooms(rooms);
  res.json({ ok: true, deleted: target.id });
});

app.post('/api/crew-chat/rooms/:id/purge', async (req, res) => {
  const { id } = req.params;
  const { confirm } = req.body || {};
  if (!confirm) return res.status(400).json({ error: 'Confirmation flag required to purge messages.' });
  const rooms = await loadCrewChatRooms();
  const room = rooms.find((item) => item.id === id);
  if (!room) return res.status(404).json({ error: 'Room not found' });
  const messages = await loadCrewChatMessages();
  const filtered = (messages || []).filter((message) => (message.roomId || 'room-bridge') !== room.id);
  const removed = (messages || []).length - filtered.length;
  const plural = removed === 1 ? '' : 's';
  await saveCrewChatMessages(filtered);
  await appendWorkLogEntry({
    type: 'fix',
    title: `Crew chat room purged: ${room.label || room.name || room.id}`,
    summary: `Removed ${removed} message${plural} from ${room.label || room.name || room.id}`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json({ ok: true, roomId: room.id, removed });
});


app.post('/api/crew-chat/messages', async (req, res) => {
  const { authorId, text, type, source, roomId } = req.body || {};
  if (!authorId || !text) return res.status(400).json({ error: 'authorId and text are required' });
  const result = await appendCrewChatMessage({ authorId, text, type, source: source || 'manual', roomId: roomId || 'room-bridge' });
  if (result.blocked) return res.status(422).json({ error: 'Message blocked by moderation', detail: result.reason });
  await appendWorkLogEntry({
    type: 'feature',
    title: `Crew chat message: ${authorId}`,
    summary: `${normalizeMessageType(type)} message posted`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.status(201).json(result.entry);

  // --- Reactive crew replies: other agents respond to manual messages ---
  if (source === 'manual' || !source) {
    setImmediate(async () => {
      try {
        const [agents, messages, settings, rooms] = await Promise.all([loadCrewAgents(), loadCrewChatMessages(), loadCrewChatSettings(), loadCrewChatRooms()]);
        const activeRoomId = result.entry?.roomId || roomId || 'room-bridge';
        const roomMessages = (messages || []).filter((m) => (m.roomId || 'room-bridge') === activeRoomId);
        const room = (rooms || []).find((r) => r.id === activeRoomId);
        const allowedMembers = new Set((room?.members || ['zak']).map((id) => String(id).toLowerCase()));
        const responders = (agents || []).filter((a) => a.id !== authorId && a.id && a.status !== 'offline' && isSyntheticCrewAgent(a) && allowedMembers.has(String(a.id).toLowerCase()));
        if (responders.length === 0) return;
        const roomResponderCount = responders.length;
        const count = roomResponderCount <= 1
          ? 1
          : roomResponderCount <= 3
            ? Math.min(2, roomResponderCount)
            : Math.min(3, roomResponderCount);
        const shuffled = [...responders].sort(() => Math.random() - 0.5);
        const picked = shuffled.slice(0, count);
        let prior = result.entry || { text, authorId, authorName: authorId };
        const priorText = String(prior?.text || '').toLowerCase();
        const shouldStaySocial = /(family|home|childhood|sibling|brother|sister|parents|mother|father|favorite|music|food|drink|book|movie|dream|fear|joke|pet|story|stories|name|names|weekend|off duty|off-duty)/.test(priorText);

        for (const responder of picked) {
          const target = agents.find((a) => a.id === authorId) || { name: authorId };
          const generated = await generateCrewChatTurn({
            speaker: responder,
            target,
            prior,
            operational: shouldStaySocial ? false : normalizeMessageType(type) === 'operational',
            settings,
            messages: roomMessages,
          });
          const replyText = generated.text || '';
          const dispatchLog = await loadDispatchLog();
          if (!replyText || generated.failed || isNearDuplicate(replyText, roomMessages)) {
            dispatchLog.unshift({
              id: crypto.randomUUID(),
              timestamp: new Date().toISOString(),
              model: generated.selectedModel || 'localllama',
              tier: generated.subtype ? `local-${generated.subtype}` : 'local-reactive',
              taskSummary: `Crew reactive reply failed/requeued [${generated.subtype || 'social'}] ${responder.id} via ${generated.ollamaModel || 'unknown'}`,
              status: 'failed',
              tokensIn: 0,
              tokensOut: 0,
              latencyMs: 0,
            });
            if (dispatchLog.length > 200) dispatchLog.length = 200;
            await saveDispatchLog(dispatchLog);
            continue;
          }
          const posted = await appendCrewChatMessage({
            authorId: responder.id,
            text: replyText,
            type: normalizeMessageType(type),
            source: 'reactive',
            roomId: activeRoomId,
          });
          if (!posted.blocked && posted.entry) {
            roomMessages.unshift(posted.entry);
            messages.unshift(posted.entry);
            prior = posted.entry;
            dispatchLog.unshift({
              id: crypto.randomUUID(),
              timestamp: new Date().toISOString(),
              model: generated.selectedModel || 'localllama',
              tier: generated.subtype ? `local-${generated.subtype}` : 'local-reactive',
              taskSummary: `Crew reactive reply [${generated.subtype || 'social'}] ${responder.id} via ${generated.ollamaModel || 'unknown'}`,
              status: 'complete',
              tokensIn: 0,
              tokensOut: 0,
              latencyMs: 0,
            });
            if (dispatchLog.length > 200) dispatchLog.length = 200;
            await saveDispatchLog(dispatchLog);
          }
        }
      } catch (err) {
        console.error('crew reactive reply failed:', err.message);
      }
    });
  }
});

app.patch('/api/crew-chat/settings', async (req, res) => {
  const updates = req.body || {};
  const current = await loadCrewChatSettings();
  const next = {
    ...current,
    autopilotEnabled: updates.autopilotEnabled !== undefined ? Boolean(updates.autopilotEnabled) : current.autopilotEnabled,
    paused: updates.paused !== undefined ? Boolean(updates.paused) : current.paused,
    stopRequested: updates.stopRequested !== undefined ? Boolean(updates.stopRequested) : current.stopRequested,
    intensity: updates.intensity !== undefined ? Math.max(0, Math.min(100, Number(updates.intensity))) : current.intensity,
    minIntervalSec: updates.minIntervalSec !== undefined ? Math.max(15, Math.min(1800, Number(updates.minIntervalSec))) : current.minIntervalSec,
    maxTurnsPerBurst: updates.maxTurnsPerBurst !== undefined ? Math.max(1, Math.min(8, Number(updates.maxTurnsPerBurst))) : current.maxTurnsPerBurst,
    cooldownSec: updates.cooldownSec !== undefined ? Math.max(15, Math.min(1800, Number(updates.cooldownSec))) : current.cooldownSec,
    socialMessagesPerHourLimit: updates.socialMessagesPerHourLimit !== undefined ? Math.max(1, Math.min(120, Number(updates.socialMessagesPerHourLimit))) : current.socialMessagesPerHourLimit,
    randomInitiationChance: updates.randomInitiationChance !== undefined ? Math.max(0.05, Math.min(0.95, Number(updates.randomInitiationChance))) : current.randomInitiationChance,
    localOnly: true,
    channelPurpose: updates.channelPurpose !== undefined ? String(updates.channelPurpose || 'internal multi-agent banter/chat').trim() : (current.channelPurpose || 'internal multi-agent banter/chat'),
  };
  await saveCrewChatSettings(next);
  await appendWorkLogEntry({
    type: 'feature',
    title: 'Crew chat control updated',
    summary: `autopilot=${next.autopilotEnabled} paused=${next.paused} intensity=${next.intensity}`,
    models: ['google-gemini-cli/gemini-3-flash-preview'],
  });
  res.json(next);
});

app.post('/api/crew-chat/autopilot/tick', async (req, res) => {
  await markCoordinatorIngress('POST /api/crew-chat/autopilot/tick');
  await maybeRunCrewBanterTick();
  const [messages, settings] = await Promise.all([loadCrewChatMessages(), loadCrewChatSettings()]);
  res.json({ ok: true, lastMessage: messages[0] || null, settings });
});


app.get('/api/phil/audit', async (req, res) => {
  const checks = [];
  try {
    const [workLog, uiWorkLog, futureWork, guides] = await Promise.all([
      fs.readFile(path.join(WORKSPACE, 'workLog.md'), 'utf8').catch(() => ''),
      loadWorkLog(),
      loadFutureWork(),
      loadFutureGuides(),
    ]);
    checks.push({ name: 'rootWorkLogExists', pass: workLog.includes('| Timestamp | Type | Description |') });
    checks.push({ name: 'dashboardWorkLogHasEntries', pass: Array.isArray(uiWorkLog) && uiWorkLog.length > 0 });
    checks.push({ name: 'futureItemsHaveStatus', pass: (futureWork || []).every((f) => ['not-started','in-progress','complete'].includes(f.status || 'not-started')) });
    checks.push({ name: 'futureTemplateGuidesPresent', pass: (guides || []).some((g) => g.name === '_TEMPLATE.md') });
    const pass = checks.every((c) => c.pass);
    res.json({ pass, checks, auditedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ pass: false, error: err.message, checks });
  }
});



app.get('/api/orchestration', async (req, res) => {
  const [streams, runs, events] = await Promise.all([loadWorkStreams(), loadAgentRuns(), loadAgentEvents()]);
  res.json({ streams, runs, events });
});

app.post('/api/orchestration/event', async (req, res) => {
  const { streamId, agentId, kind, summary, status } = req.body || {};
  if (!summary) return res.status(400).json({ error: 'summary required' });
  const events = await loadAgentEvents();
  const entry = {
    id: crypto.randomUUID(),
    streamId: streamId || null,
    agentId: agentId || null,
    kind: kind || 'note',
    status: status || 'info',
    summary: String(summary),
    timestamp: new Date().toISOString(),
  };
  events.unshift(entry);
  if (events.length > 500) events.length = 500;
  await saveAgentEvents(events);
  res.status(201).json(entry);
});


app.post('/api/orchestration/stream', async (req, res) => {
  const { futureItemId, title, objective, role = 'coding' } = req.body || {};
  if (!futureItemId || !title) return res.status(400).json({ error: 'futureItemId and title required' });
  const [streams, runs, events, policy] = await Promise.all([loadWorkStreams(), loadAgentRuns(), loadAgentEvents(), loadAgentModelPolicy()]);
  const now = new Date().toISOString();
  const rolePolicy = (policy.roles && (policy.roles[role] || policy.roles.coding)) || {};
  const stream = {
    streamId: crypto.randomUUID(),
    futureItemId,
    title,
    objective: objective || title,
    status: 'in-progress',
    progress: 5,
    ownerAgentId: role,
    createdAt: now,
    updatedAt: now,
  };
  const run = {
    runId: crypto.randomUUID(),
    streamId: stream.streamId,
    role,
    agentId: `${role}-agent`,
    model: rolePolicy.model || 'google-gemini-cli/gemini-3-flash-preview',
    thinking: rolePolicy.thinking || 'low',
    status: 'queued',
    startedAt: now,
    endedAt: null,
    tokensIn: null,
    tokensOut: null,
  };
  const event = {
    eventId: crypto.randomUUID(),
    streamId: stream.streamId,
    runId: run.runId,
    agentId: run.agentId,
    kind: 'status',
    severity: 'info',
    summary: `Created stream ${futureItemId} with ${role} run on ${run.model}`,
    detail: objective || title,
    timestamp: now,
  };
  streams.unshift(stream);
  runs.unshift(run);
  events.unshift(event);
  await Promise.all([saveWorkStreams(streams), saveAgentRuns(runs), saveAgentEvents(events)]);
  res.status(201).json({ stream, run, event, policy: rolePolicy });
});

app.patch('/api/orchestration/run/:runId', async (req, res) => {
  const { runId } = req.params;
  const { status, progress, note, severity = 'info' } = req.body || {};
  const [runs, streams, events] = await Promise.all([loadAgentRuns(), loadWorkStreams(), loadAgentEvents()]);
  const run = runs.find((item) => item.runId === runId || item.id === runId);
  if (!run) return res.status(404).json({ error: 'run not found' });
  const now = new Date().toISOString();
  if (status) run.status = status;
  if (['passed','failed','rejected','canceled','complete'].includes(String(status))) run.endedAt = now;
  const stream = streams.find((item) => item.streamId === run.streamId || item.id === run.streamId);
  if (stream) {
    stream.updatedAt = now;
    if (typeof progress === 'number') stream.progress = progress;
    if (status === 'running' || status === 'queued') stream.status = 'in-progress';
    if (status === 'rejected' || status === 'failed') stream.status = 'rework-required';
    if (status === 'passed' || status === 'complete') {
      if (run.role === 'qc') {
        stream.status = 'done';
        stream.progress = 100;
      } else {
        stream.status = 'awaiting-qc';
        stream.progress = Math.max(stream.progress || 0, 80);
      }
    }
  }
  const event = {
    eventId: crypto.randomUUID(),
    streamId: run.streamId,
    runId: run.runId || run.id,
    agentId: run.agentId || run.role,
    kind: status === 'rejected' ? 'qc' : 'status',
    severity,
    summary: note || `Run ${run.role} -> ${status || run.status}`,
    detail: null,
    timestamp: now,
  };
  events.unshift(event);
  await Promise.all([saveAgentRuns(runs), saveWorkStreams(streams), saveAgentEvents(events)]);
  res.json({ run, stream, event });
});

app.get('/api/orchestration/policy', async (req, res) => {
  res.json(await loadAgentModelPolicy());
});

// PATCH 5: API endpoint to query spawned-worker runs
app.get('/api/orchestration/spawned-workers', async (req, res) => {
  const runs = await loadAgentRuns();
  const spawned = runs.filter(r => r.truthLevel === 'spawned-worker' && r.proofStrength === 'strong');
  res.json({
    count: spawned.length,
    runs: spawned.slice(0, 50), // Limit to latest 50
    summary: {
      totalSpawned: runs.filter(r => r.truthLevel === 'spawned-worker').length,
      fullyProven: spawned.length,
      percentage: Math.round((spawned.length / (runs.length || 1)) * 100),
    },
  });
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/index.html'));
});

app.listen(PORT, HOST, async () => {
  await refreshBuildStamp();
  setupHotReloadWatcher();
  // FW-015 Phase 5: On startup, reconcile stale runs and coordinator tasks.
  // 1. Remove provisional runs (lifecycle:'running', _provisional:true) — orphaned mid-spawn.
  // 2. Mark any non-provisional 'running' runs older than 5 minutes as 'abandoned'.
  // 3. Un-stall coordinator tasks whose stall reason was 'worker-announce-timeout' so
  //    the next coordinator tick can retry them automatically.
  try {
    const runsOnBoot = await loadAgentRuns();
    const nowBoot = Date.now();
    const STALE_RUN_AGE_MS = 5 * 60 * 1000; // 5 minutes
    let changed = false;

    // 1. Remove provisional runs
    const staleProv = runsOnBoot.filter(r => r._provisional === true && r.lifecycle === 'running');
    if (staleProv.length > 0) {
      console.log(`[startup] FW-015: Removing ${staleProv.length} stale provisional run(s):`, staleProv.map(r => r.id).join(', '));
      staleProv.forEach(r => { r._removed = true; });
      changed = true;
    }

    // 2. Mark stale running runs as abandoned
    for (const run of runsOnBoot) {
      if (run._removed) continue;
      if (!['running', 'queued', 'in-progress'].includes(String(run.lifecycle || run.status || '').toLowerCase())) continue;
      const startedAt = run.startedAt ? new Date(run.startedAt).getTime() : 0;
      if (startedAt && (nowBoot - startedAt) > STALE_RUN_AGE_MS) {
        console.log(`[startup] FW-015: Marking stale run ${run.id} (${run.role || 'unknown'}) as abandoned (age ${Math.round((nowBoot - startedAt) / 1000)}s)`);
        run.lifecycle = 'abandoned';
        run.status = 'abandoned';
        run.finishedAt = new Date().toISOString();
        run._abandonedAtBoot = true;
        changed = true;
      }
    }

    if (changed) {
      const cleanedRuns = runsOnBoot.filter(r => !r._removed);
      await saveAgentRuns(cleanedRuns);
    }

    // 3. Un-stall coordinator tasks that were stuck on worker-announce-timeout
    const tasksOnBoot = await loadCoordinatorTasks();
    let tasksChanged = false;
    for (const task of tasksOnBoot) {
      if (task.status === 'stalled' && task.workflow_state?.stopReason === 'worker-announce-timeout') {
        console.log(`[startup] FW-015: Un-stalling coordinator task ${task.task_id} (was worker-announce-timeout)`);
        task.status = 'in-progress';
        task.workflow_state.stopReason = null;
        task.workflow_state.lastMonitoringNote = 'Un-stalled at boot for retry.';
        task.updatedAt = new Date().toISOString();
        tasksChanged = true;
      }
    }
    if (tasksChanged) await saveCoordinatorTasks(tasksOnBoot);
  } catch (err) {
    console.error('[startup] Failed to reconcile stale runs/tasks:', err.message);
  }
  console.log(`Idris dashboard listening on ${HOST}:${PORT}`);
});

