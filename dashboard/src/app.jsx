import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { FiHome, FiMap, FiUsers, FiRadio, FiFileText, FiUser, FiEdit3, FiDatabase, FiGitBranch, FiActivity, FiSettings, FiWifi, FiBookOpen, FiLayers, FiMessageCircle } from 'react-icons/fi';

const SECTIONS = [
  { key: 'summary', label: 'Overview', icon: FiHome },
  { key: 'future', label: 'Future Work', icon: FiMap },
  { key: 'crew', label: 'Crew', icon: FiUsers },
  { key: 'crewchat', label: 'Crew Chat', icon: FiMessageCircle },
  { key: 'dispatch', label: 'Dispatch', icon: FiRadio },
  { key: 'worklog', label: 'Work Log', icon: FiFileText },
  { key: 'identity', label: 'Identity', icon: FiUser },
  { key: 'user', label: 'Crew Notes', icon: FiEdit3 },
  { key: 'memory', label: 'Memory', icon: FiDatabase },
  { key: 'git', label: 'Git Status', icon: FiGitBranch },
  { key: 'gateway', label: 'Gateway', icon: FiActivity },
  { key: 'dev', label: 'Dev Cycle', icon: FiSettings },
  { key: 'coordinator', label: 'Coordinator', icon: FiLayers },
  { key: 'docs', label: 'Documentation', icon: FiBookOpen },
];

const STAGE_LABELS = {
  lead: 'Lead Builder',
  reviewer: 'Reviewer',
  ux: 'UX Validator',
  qa: 'QA',
};
const STAGE_NEXT = { lead: 'reviewer', reviewer: 'ux', ux: 'qa', qa: null };
const STAGE_PREV = { lead: null, reviewer: 'lead', ux: 'reviewer', qa: 'ux' };
const RETURN_LIMIT = { reviewer: 2, ux: 2, qa: 2 };

function StatusBadge({ state }) {
  if (!state) return <span className="status-badge" style={{ borderColor: '#475569', color: '#94a3b8' }}>unknown</span>;
  const lower = state.toLowerCase();
  let color = '#38bdf8';
  if (lower.includes('running') || lower.includes('active')) color = '#34d399';
  else if (lower.includes('starting')) color = '#facc15';
  return <span className="status-badge" style={{ borderColor: color, color }}>{state}</span>;
}

function Panel({ title, children }) {
  return (
    <section className="panel">
      <div className="panel-title"><h3>{title}</h3></div>
      <div className="panel-content">{children}</div>
    </section>
  );
}

function MemoryList({ files, current, onSelect }) {
  return (
    <ul className="memory-list">
      {files.map(entry => (
        <li key={entry.file}>
          <button
            type="button"
            className={`memory-button ${entry.file === current ? 'active' : ''}`}
            onClick={() => onSelect(entry.file)}
          >
            <div>
              {entry.file}
              <small>{(entry.preview || '…').split('\n')[0]}</small>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

function DevTaskForm({ onSubmit, submitting }) {
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSubmit({ title: title.trim(), description: desc.trim() });
    setTitle('');
    setDesc('');
  };
  return (
    <form className="dev-form" onSubmit={handleSubmit}>
      <div className="form-row">
        <label>Title
          <input type="text" placeholder="Mission-critical feature" value={title} onChange={e => setTitle(e.target.value)} required />
        </label>
        <label>Description
          <input type="text" placeholder="What the builder should start with" value={desc} onChange={e => setDesc(e.target.value)} />
        </label>
        <button type="submit" className="ghost" disabled={submitting}>{submitting ? 'Queueing…' : 'Create task'}</button>
      </div>
    </form>
  );
}

function DevTaskCard({ task, onAdvance, onReturn }) {
  const remaining = (RETURN_LIMIT[task.stage] || 0) - (task.returnCounts?.[task.stage] ?? 0);
  const canReturn = STAGE_PREV[task.stage] && remaining > 0;
  const history = task.history || [];
  return (
    <article className="task-card">
      <header>
        <div>
          <p className="eyebrow">{STAGE_LABELS[task.stage] ?? 'Unknown'}</p>
          <h4>{task.title}</h4>
          <p className="muted">Builder: <strong>{task.stageAgent}</strong></p>
        </div>
        <div className="task-actions">
          {STAGE_NEXT[task.stage] && <button className="ghost" type="button" onClick={() => onAdvance(task.id)}>Advance</button>}
          {canReturn && <button className="ghost ghost-return" type="button" onClick={() => onReturn(task.id)}>Return</button>}
        </div>
      </header>
      <p>{task.description || 'No description provided.'}</p>
      <div className="task-meta">
        <span>Created {formatChicagoDateTime(task.createdAt)}</span>
        {canReturn && <span>Returns left: {remaining}</span>}
      </div>
      <div className="history">
        <p className="eyebrow">History</p>
        <ul>
          {history.slice(0, 3).map((entry, i) => (
            <li key={i}>
              <strong>{entry.type}</strong> {entry.from ? `(${entry.from} → ${entry.to})` : ''}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function DispatchEntry({ entry }) {
  return (
    <article className="task-card">
      <header>
        <div>
          <span className="status-badge">{entry.tier}</span>
          <span className="status-badge" style={{ marginLeft: '0.5rem' }}>{entry.model}</span>
          <h4 style={{ marginTop: '0.35rem' }}>{entry.taskSummary || 'No summary'}</h4>
        </div>
        <small className="muted">{formatChicagoDateTime(entry.timestamp)}</small>
      </header>
      <div className="task-meta">
        <span>Tokens: {entry.tokensIn} in / {entry.tokensOut} out</span>
        <span>Latency: {entry.latencyMs}ms</span>
      </div>
    </article>
  );
}

function WorkLogEntry({ entry }) {
  return (
    <article className="task-card">
      <header>
        <div>
          <span className={`status-badge log-type-${String(entry.type || '').toLowerCase()}`}>{entry.type}</span>
          <h4 style={{ marginTop: '0.35rem' }}>{entry.title}</h4>
        </div>
        <small className="muted">{formatChicagoDateTime(entry.completedAt)}</small>
      </header>
      {entry.summary && <p>{entry.summary}</p>}
      <div className="task-meta">
        <span>Models: {(entry.models || []).join(', ') || 'unknown'}</span>
        <span>Status: {entry.status}</span>
      </div>
    </article>
  );
}

function FutureListNav({ items, selectedId, onSelect, sortConfig, onSort }) {
  const arrowFor = (key) => {
    if (!sortConfig || sortConfig.key !== key) return '↕';
    return sortConfig.direction === 'asc' ? '↑' : '↓';
  };

  const SortTh = ({ label, sortKey }) => (
    <th>
      <button
        type="button"
        className="future-sort-btn"
        onClick={() => onSort?.(sortKey)}
        title={`Sort by ${label}`}
      >
        {label} <span className="future-sort-arrow">{arrowFor(sortKey)}</span>
      </button>
    </th>
  );

  return (
    <div className="future-nav-table-wrap">
      <table className="future-nav-table">
        <thead>
          <tr>
            <SortTh label="ID" sortKey="itemId" />
            <SortTh label="Status" sortKey="statusLabel" />
            <SortTh label="Title" sortKey="label" />
            <SortTh label="Created" sortKey="createdAt" />
            <SortTh label="Updated" sortKey="updatedAt" />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              className={selectedId === item.id ? 'active' : ''}
              onClick={() => onSelect(item.id)}
            >
              <td className="mono">{item.itemId || item.id}</td>
              <td>{item.statusLabel || 'not-started'}</td>
              <td>{item.label}</td>
              <td>{item.createdLabel}</td>
              <td>{item.updatedLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


function renderMarkdownBlock(raw) {
  const lines = String(raw || '').split('\n');
  return lines.map((line, idx) => {
    const t = line.trim();
    if (!t) return <div key={idx} className="md-spacer" />;
    if (t.startsWith('### ')) return <h6 key={idx} className="md-h3">{t.slice(4)}</h6>;
    if (t.startsWith('## ')) return <h5 key={idx} className="md-h2">{t.slice(3)}</h5>;
    if (t.startsWith('# ')) return <h4 key={idx} className="md-h1">{t.slice(2)}</h4>;
    if (t.startsWith('- [ ] ') || t.startsWith('* [ ] ')) return <div key={idx} className="md-check">☐ {t.slice(6)}</div>;
    if (t.startsWith('- [x] ') || t.startsWith('- [X] ') || t.startsWith('* [x] ') || t.startsWith('* [X] ')) return <div key={idx} className="md-check done">☑ {t.slice(6)}</div>;
    if (t.startsWith('- ')) return <div key={idx} className="md-bullet">• {t.slice(2)}</div>;
    if (/^\d+\.\s+/.test(t)) return <div key={idx} className="md-num">{t}</div>;
    return <p key={idx} className="md-p">{line}</p>;
  });
}

function parseSectionsFromContent(content) {
  const lines = String(content || '').split('\n');
  const sections = [];
  let current = { header: 'Overview', body: '' };
  for (const line of lines) {
    if (line.startsWith('## ')) {
      sections.push({ ...current });
      current = { header: line.slice(3).trim(), body: '' };
      continue;
    }
    if (line.startsWith('# ')) {
      sections.push({ ...current });
      current = { header: line.slice(2).trim(), body: '' };
      continue;
    }
    current.body += (current.body ? '\n' : '') + line;
  }
  sections.push({ ...current });

  const filtered = sections.filter((s) => {
    const body = String(s.body || '').trim();
    const header = String(s.header || '').trim();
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

function formatChicagoDateTime(value) {
  if (!value) return 'n/a';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'n/a';
  return date
    .toLocaleString('en-US', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(' AM', ' a.m.')
    .replace(' PM', ' p.m.');
}

function extractGuideNameFromNotes(notes) {
  return (String(notes || '').match(/Guide:\s*([^\n]+\.md)/i)?.[1] || '').trim() || null;
}

function extractNoteTimestamp(notes, label) {
  const match = String(notes || '').match(new RegExp(`^${label}:\\s*(.+)$`, 'mi'));
  if (!match) return null;
  const parsed = new Date(match[1].trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function extractGuideTimestamp(content, label) {
  const match = String(content || '').match(new RegExp(`^${label}:\\s*(.+)$`, 'mi'));
  if (!match) return null;
  const parsed = new Date(match[1].trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function deriveStatusFromGuideContent(content, fallback = 'not-started') {
  const text = String(content || '');
  const all = text.match(/^[\-*] \[(?: |x|X)\]\s+/gm) || [];
  const done = text.match(/^[\-*] \[[xX]\]\s+/gm) || [];
  if (all.length === 0) return fallback;
  if (done.length === 0) return 'not-started';
  if (done.length >= all.length) return 'complete';
  return 'in-progress';
}

function FutureDetail({ item, onUpdateStatus, linkedGuide }) {
  if (!item) return <p className="muted">No future work selected.</p>;
  if (item.type === 'idea') {
    const e = item.entry;
    const rawMarkdown = linkedGuide?.content || '';
    return (
      <div className="future-detail">
        <h4>{e.itemId || item.itemId} · {e.title}</h4>
        <p className="muted">Requested {formatChicagoDateTime(e.requestedAt)} · Owner: {e.owner || 'Unassigned'}</p>
        <div style={{ marginBottom: '0.7rem' }}>
          <label className="muted" style={{ marginRight: '0.5rem' }}>Status</label>
          <select
            value={e.status || 'not-started'}
            onChange={(ev) => onUpdateStatus?.(e.itemId || item.itemId, ev.target.value)}
            style={{ background: '#0d1117', color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.3rem 0.45rem' }}
          >
            <option value="not-started">not started</option>
            <option value="in-progress">in progress</option>
            <option value="complete">complete</option>
          </select>
        </div>
        {linkedGuide ? (
          <pre>{rawMarkdown}</pre>
        ) : (
          <p className="muted">No linked markdown guide found for this future work item.</p>
        )}
      </div>
    );
  }
  return <p className="muted">No detail available.</p>;
}


function CoordinatorTaskForm({ onSubmit, submitting }) {
  const [objective, setObjective] = useState('');
  const [mode, setMode] = useState('');
  const [strictness, setStrictness] = useState('standard');
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!objective.trim()) return;
    await onSubmit({ objective: objective.trim(), mode: mode || undefined, strictness });
    setObjective('');
    setMode('');
  };
  return (
    <form className="dev-form" onSubmit={handleSubmit}>
      <div className="form-row">
        <label>Objective
          <input type="text" placeholder="What should the coordinator execute?" value={objective} onChange={(e) => setObjective(e.target.value)} required />
        </label>
        <label>Mode
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="">auto-detect</option>
            <option value="research">research</option>
            <option value="build">build</option>
            <option value="hybrid">hybrid</option>
            <option value="research->build">research-to-build</option>
          </select>
        </label>
        <label>Reviewer strictness
          <select value={strictness} onChange={(e) => setStrictness(e.target.value)}>
            <option value="relaxed">relaxed</option>
            <option value="standard">standard</option>
            <option value="strict">strict</option>
          </select>
        </label>
        <button type="submit" className="ghost" disabled={submitting}>{submitting ? 'Creating…' : 'Create coordinator task'}</button>
      </div>
    </form>
  );
}

function CoordinatorTaskCard({ task, onRun, onStop }) {
  const stage = task.workflow?.[task.workflow_state?.stageIndex || 0] || 'n/a';
  const artifacts = task.artifacts || [];
  const latest = artifacts[0] || null;
  const stageHistory = task.workflow_state?.stageOutputs || [];
  return (
    <article className="task-card">
      <header>
        <div>
          <span className="status-badge">{task.mode}</span>
          <h4 style={{ marginTop: '0.35rem' }}>{task.objective}</h4>
        </div>
        <small className="muted">{formatChicagoDateTime(task.updatedAt || task.createdAt)}</small>
      </header>
      <div className="mini-card" style={{ marginBottom: '0.55rem' }}>
        <h4>Canonical Live State</h4>
        <p>
          {task.liveness?.state || 'unknown'} · Idris coordinating · {stage}
          {latest?.truthLevel === 'spawned-worker' && (
            <span className="status-badge" style={{ marginLeft: '0.5rem', borderColor: '#34d399', color: '#34d399' }}>
              Worker: {latest.workerSessionId ? latest.workerSessionId.split(':').pop() : 'active'}
            </span>
          )}
        </p>
      </div>
      <p className="muted"><strong>ID:</strong> {task.task_id}</p>
      <p className="muted"><strong>Status:</strong> {task.status}</p>
      <p className="muted"><strong>Liveness:</strong> {task.liveness?.state || 'unknown'}</p>
      <p className="muted"><strong>Last progress:</strong> {task.liveness?.lastProgressAt ? formatChicagoDateTime(task.liveness.lastProgressAt) : 'n/a'}</p>
      <p className="muted"><strong>Reason:</strong> {task.liveness?.reason || 'n/a'}</p>
      <p className="muted"><strong>Runtime confirmed:</strong> {task.liveness?.runtimeConfirmed ? 'yes' : 'no'}</p>
      <p className="muted"><strong>Current role:</strong> {stage}</p>
      <p className="muted"><strong>Next step:</strong> {task.next_step}</p>
      <p className="muted"><strong>Loops:</strong> {task.workflow_state?.loops || 0} / {task.guardrails?.maxIterations || 0} · <strong>Strictness:</strong> {task.strictness || 'standard'}</p>
      <div className="history">
        <p className="eyebrow">Workflow</p>
        <ul>
          {(task.workflow || []).map((step, idx) => <li key={idx}>{idx + 1}. {step}</li>)}
        </ul>
      </div>
      <div className="history">
        <p className="eyebrow">Latest Artifact (Truth: {latest?.truthLevel || 'simulated'})</p>
        {latest ? (
          <ul>
            <li><strong>{latest.role}</strong> · {latest.model || 'n/a'} · {formatChicagoDateTime(latest.ranAt)}</li>
            <li className="muted">Confidence: {latest.confidence ?? latest.output?.confidence ?? 'n/a'}</li>
            <li className="muted">Next: {latest.next_step_recommendation || latest.output?.recommended_next_step || 'n/a'}</li>
            <li className="muted">Truth Source: {latest.runtimeTruthSource || 'coordinator-loop'} ({latest.proofStrength || 'weak'})</li>
            {latest.workerSessionId && <li className="muted">Session: {latest.workerSessionId}</li>}
            {latest.workerRunId && <li className="muted">Run ID: {latest.workerRunId}</li>}
            {latest.transcriptPath && <li className="muted">Transcript: <code>{latest.transcriptPath.split('/').pop()}</code></li>}
          </ul>
        ) : <p className="muted">No artifacts yet.</p>}
      </div>
      <div className="history">
        <p className="eyebrow">Task History</p>
        <ul>
          {stageHistory.length === 0 && <li className="muted">No stage history yet.</li>}
          {stageHistory.map((entry, idx) => (
            <li key={`${entry.artifactId || entry.at}-${idx}`}>
              <strong>{entry.role}</strong> · {formatChicagoDateTime(entry.at)}
              <br />
              <small className="muted">
                Confidence {entry.confidence ?? 'n/a'} · {entry.next_step_recommendation || 'No next-step note'}
                {entry.truthLevel === 'spawned-worker' && ` · Worker: ${entry.workerSessionId?.split(':').pop() || 'active'}`}
              </small>
            </li>
          ))}
        </ul>
      </div>
      <div className="history">
        <p className="eyebrow">Traceability</p>
        <ul>
          <li><strong>Invocation ID:</strong> {task.latestInvocation?.invocationId || 'n/a'}</li>
          <li><strong>Provider / Model:</strong> {(task.latestInvocation?.provider || 'n/a')} / {(task.latestInvocation?.model || 'n/a')}</li>
          <li><strong>Invocation Status:</strong> {task.latestInvocation?.status || 'n/a'}</li>
          <li><strong>Proof Strength:</strong> {task.latestInvocation?.proofStrength || 'weak'}</li>
          <li><strong>Truth Level:</strong> {task.latestInvocation?.truthLevel || 'n/a'}</li>
          <li><strong>Started:</strong> {task.latestInvocation?.requestStartedAt ? formatChicagoDateTime(task.latestInvocation.requestStartedAt) : 'n/a'}</li>
          <li><strong>Completed:</strong> {task.latestInvocation?.completedAt ? formatChicagoDateTime(task.latestInvocation.completedAt) : 'n/a'}</li>
          <li><strong>Finish Reason:</strong> {task.latestInvocation?.finishReason || 'n/a'}</li>
          <li><strong>Worker Session:</strong> {task.latestInvocation?.workerSessionId || 'n/a'}</li>
        </ul>
      </div>
      <div className="history">
        <p className="eyebrow">Monitoring</p>
        <ul>
          <li><strong>State:</strong> {task.liveness?.state || 'unknown'}</li>
          <li><strong>Reason:</strong> {task.liveness?.reason || 'n/a'}</li>
          <li><strong>Last progress:</strong> {task.liveness?.lastProgressAt ? formatChicagoDateTime(task.liveness.lastProgressAt) : 'n/a'}</li>
          <li><strong>Runtime confirmed:</strong> {task.liveness?.runtimeConfirmed ? 'yes' : 'no'}</li>
          <li><strong>Retries:</strong> {task.workflow_state?.retryCount || 0}</li>
          <li><strong>Escalation:</strong> {task.workflow_state?.escalationState || 'none'}</li>
          <li><strong>Worker truth:</strong> {task.artifacts?.[0]?.truthLevel || 'coordinator-loop'}</li>
          <li><strong>Runtime truth source:</strong> {task.artifacts?.[0]?.runtimeTruthSource || 'coordinator-loop'}</li>
          <li><strong>Announce status:</strong> {task.artifacts?.[0]?.announceStatus || task.workflow_state?.lastAnnounceStatus || 'n/a'}</li>
          <li><strong>Worker run:</strong> {task.artifacts?.[0]?.workerRunId || 'n/a'}</li>
          <li><strong>Worker session:</strong> {task.artifacts?.[0]?.workerSessionId || task.workflow_state?.workerSessionId || 'n/a'}</li>
        </ul>
      </div>
      <div className="history">
        <p className="eyebrow">Current Story</p>
        <p className="muted">Idris is coordinating <strong>{task.task_id}</strong> through the <strong>{stage}</strong> stage. Latest direction: {task.next_step}</p>
      </div>
      <p className="muted"><strong>Artifacts:</strong> {artifacts.length} · <strong>Durable promotions:</strong> {(task.memory?.durable_memory_promotions || []).length}</p>
      <p className="muted"><strong>Done criteria:</strong> {task.done_criteria}</p>
    </article>
  );
}

function AgentStatusStrip({ agents, live }) {
  const fallback = [
    { id: 'idris', name: 'Idris', status: 'idle' },
  ];
  let rows = (agents && agents.length ? agents : fallback).map((a) => {
    const status = String(a.computedStatus || a.status || 'idle').toLowerCase();
    const avatar = a.id === 'idris' ? '/images/idris_grimresolve.png' : (a.avatar || null);
    return { ...a, status, avatar };
  });

  if (live?.status === 'active') {
    rows = rows.map((agent) => {
      if (String(agent.id) === 'idris') {
        return {
          ...agent,
          status: 'working',
          lastAction: 'Coordinating active task',
          lastDetail: `${live.activeTaskId || 'task'} · ${live.activeStage || 'stage'}`,
        };
      }
      const role = String(agent.subagentRole || '').toLowerCase();
      if (role && role === String(live.activeStage || '').toLowerCase()) {
        const confirmed = live.runtimeConfirmed && live.truthLevel === 'spawned-worker';
        return {
          ...agent,
          status: 'working',
          lastAction: confirmed ? 'Active worker (confirmed)' : 'Active specialist',
          lastDetail: `${live.activeTaskId || 'task'} · ${live.activeStage}${confirmed ? ' · spawned-worker' : ''}`,
        };
      }
      return agent;
    });
  }

  return (
    <div className="agent-strip" role="status" aria-label="Agent runtime status">
      {rows.map((agent) => (
        <div key={agent.id || agent.name} className={`agent-chip ${agent.status}`} title={`${agent.name || agent.id} · ${agent.status}\n${agent.lastAction || ''}${agent.lastDetail ? ` — ${agent.lastDetail}` : ''}${agent.lastAt ? `\n${formatChicagoDateTime(agent.lastAt)}` : ''}`}>
          {agent.avatar ? (
            <img src={agent.avatar} alt={`${agent.name} avatar`} className="agent-chip-avatar" />
          ) : (
            <div className="agent-chip-avatar placeholder">{String(agent.name || '?').slice(0, 1)}</div>
          )}
          <div className="agent-chip-meta">
            <strong>{agent.name || agent.id}</strong>
            <span>{agent.status}</span>
          </div>
          <span className={`agent-dot ${agent.status}`} />
        </div>
      ))}
    </div>
  );
}

function DocumentationPage({ content }) {
  const lines = String(content || '').split('\n');
  const slugify = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');

  const headings = useMemo(() => {
    const out = [];
    lines.forEach((line, idx) => {
      const m = line.match(/^(#{1,3})\s+(.+)$/);
      if (!m) return;
      const level = m[1].length;
      const text = m[2].trim();
      out.push({ id: `${slugify(text)}-${idx}`, level, text });
    });
    return out;
  }, [content]);

  return (
    <div className="docs-layout">
      <div className="docs-main">
        {lines.map((line, idx) => {
          const h = line.match(/^(#{1,3})\s+(.+)$/);
          if (h) {
            const level = h[1].length;
            const text = h[2].trim();
            const id = `${slugify(text)}-${idx}`;
            if (level === 1) return <h3 key={idx} id={id}>{text}</h3>;
            if (level === 2) return <h4 key={idx} id={id}>{text}</h4>;
            return <h5 key={idx} id={id}>{text}</h5>;
          }
          if (!line.trim()) return <div key={idx} className="md-spacer" />;
          if (line.trim().startsWith('- ')) return <div key={idx} className="md-bullet">• {line.trim().slice(2)}</div>;
          return <p key={idx} className="md-p">{line}</p>;
        })}
      </div>
      <aside className="docs-toc">
        <p className="eyebrow">Table of Contents</p>
        <ul>
          {headings.map((h) => (
            <li key={h.id} className={`lvl-${h.level}`}>
              <a href={`#${h.id}`}>{h.text}</a>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function CrewAgentCard({ agent, logs }) {
  const related = (logs || []).filter((l) => l.agentId === agent.id).slice(0, 4);
  const portrait = agent.avatar || (agent.id === 'idris' ? '/images/idris_profile.png' : null);
  return (
    <article className="task-card crew-agent-card">
      <div className="crew-agent-layout">
        <div className="crew-agent-photo-col">
          {portrait && <img src={portrait} alt={`${agent.name} portrait`} className="crew-portrait-xl" />}
        </div>
        <div className="crew-agent-info-col">
          <header className="crew-agent-header">
            <div>
              <h4>{agent.name}</h4>
              <p className="muted">{agent.role}</p>
            </div>
            <span
              className="status-badge"
              style={{
                borderColor:
                  agent.computedStatus === 'working'
                    ? '#34d399'
                    : agent.computedStatus === 'blocked'
                      ? '#f59e0b'
                      : agent.computedStatus === 'degraded'
                        ? '#ef4444'
                        : '#94a3b8',
                color:
                  agent.computedStatus === 'working'
                    ? '#34d399'
                    : agent.computedStatus === 'blocked'
                      ? '#f59e0b'
                      : agent.computedStatus === 'degraded'
                        ? '#ef4444'
                        : '#94a3b8',
              }}
            >
              {agent.computedStatus || agent.status || 'idle'}
            </span>
          </header>
          <ul className="crew-responsibility-list">
            {(agent.responsibilities || []).map((r, idx) => <li key={idx} className="muted">• {r}</li>)}
          </ul>
          <div className="history crew-history">
            <p className="eyebrow">Recent Actions</p>
            <ul>
              {related.length === 0 && <li className="muted">No recent actions.</li>}
              {related.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.action}</strong>
                  <br />
                  <small className="muted">{formatChicagoDateTime(entry.timestamp)} · {entry.detail}</small>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </article>
  );
}

function CrewChatPanel({ data, onPostMessage, onPatchSettings, onCreateRoom, onDeleteRoom, onPurgeRoom, posting }) {
  const [draft, setDraft] = useState('');
  const [msgType, setMsgType] = useState('operational');
  const rooms = data?.crewChat?.rooms || [];
  const [roomId, setRoomId] = useState(() => rooms[0]?.id || 'room-bridge');
  const [newRoomName, setNewRoomName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState(['idris']);
  const [purgingRoomHistory, setPurgingRoomHistory] = useState(false);
  const [purgeNotice, setPurgeNotice] = useState('');
  const activeRoom = rooms.find((r) => r.id === roomId) || rooms[0] || null;
  const safeRoomId = activeRoom?.id || 'room-bridge';
  const activeRoomMembers = ['zak', ...((activeRoom?.members || []).filter((id) => id !== 'zak'))];
  const messages = (data?.crewChat?.messages || []).filter((m) => (m.roomId || 'room-bridge') === safeRoomId);
  const settings = data?.crewChat?.settings || {};
  const personality = data?.crewChat?.personality || [];
  const agents = data?.crewAgents || [];
  const [personalityPaneOpen, setPersonalityPaneOpen] = useState(true);
  const listRef = useRef(null);
  const handleDeleteRoom = useCallback(async (room) => {
    if (!room || !onDeleteRoom) return;
    const label = room.label || `#${room.name || room.id}`;
    if (!window.confirm(`Delete ${label}? This removes the room permanently.`)) return;
    try {
      await onDeleteRoom(room.id);
      setRoomId('room-bridge');
    } catch (err) {
      window.alert(String(err?.message || err || 'Unable to delete room.'));
    }
  }, [onDeleteRoom]);

  const handlePurgeRoomHistory = useCallback(async () => {
    if (!onPurgeRoom || !activeRoom || typeof window === 'undefined') return;
    const label = activeRoom.label || `#${activeRoom.name || activeRoom.id}`;
    if (!window.confirm(`Purge all messages from ${label}? This removes only the room history and cannot be undone.`)) return;
    setPurgingRoomHistory(true);
    setPurgeNotice('');
    try {
      const result = await onPurgeRoom(activeRoom.id);
      const removedCount = result?.removed ?? 0;
      setPurgeNotice(`Purged ${removedCount} message${removedCount === 1 ? '' : 's'} from ${label}.`);
    } catch (err) {
      setPurgeNotice(`Purge failed: ${err?.message || err || 'unknown error'}`);
    } finally {
      setPurgingRoomHistory(false);
    }
  }, [activeRoom, onPurgeRoom]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    setPurgeNotice('');
  }, [safeRoomId]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const enforce = () => {
      if (window.innerWidth <= 900) {
        setPersonalityPaneOpen(false);
      }
    };
    enforce();
    window.addEventListener('resize', enforce);
    return () => window.removeEventListener('resize', enforce);
  }, []);

  useEffect(() => {
    if (!rooms.length) return;
    if (!rooms.find((r) => r.id === roomId)) setRoomId(rooms[0].id);
  }, [rooms, roomId]);

  const toggleMember = (id) => setSelectedMembers((curr) => curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]);

  return (
    <div className="crew-chat-layout">
      <div className="task-card">
        <div className="form-row" style={{ alignItems: 'end' }}>
          <label>Autopilot
            <input type="checkbox" checked={!!settings.autopilotEnabled} onChange={(e) => onPatchSettings({ autopilotEnabled: e.target.checked, stopRequested: false })} />
          </label>
          <label>Pause
            <input type="checkbox" checked={!!settings.paused} onChange={(e) => onPatchSettings({ paused: e.target.checked })} />
          </label>
          <label>Local only
            <input type="checkbox" checked={true} disabled />
          </label>
          <label>Intensity ({settings.intensity ?? 35})
            <input type="range" min="0" max="100" value={settings.intensity ?? 35} onChange={(e) => onPatchSettings({ intensity: Number(e.target.value) })} />
          </label>
          <button type="button" className="ghost ghost-return" onClick={() => onPatchSettings({ stopRequested: true, autopilotEnabled: false, paused: true })}>Stop generation</button>
        </div>
        <div className="form-row">
          <label style={{ flex: 1 }}>Channel purpose
            <input value={settings.channelPurpose || 'internal multi-agent banter/chat'} onChange={(e) => onPatchSettings({ channelPurpose: e.target.value })} placeholder="internal multi-agent banter/chat" />
          </label>
        </div>
      </div>

      <div className="crew-chat-toggle">
        <button
          type="button"
          className="ghost"
          onClick={() => setPersonalityPaneOpen((prev) => !prev)}
          aria-pressed={personalityPaneOpen}
        >
          {personalityPaneOpen ? 'Hide personality memory pane' : 'Show personality memory pane'}
        </button>
      </div>

      {rooms.length > 0 && (
        <div className="room-selector-mobile">
          <label>
            Room
            <select value={safeRoomId} onChange={(e) => setRoomId(e.target.value)}>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.label || `#${room.name || room.id}`}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className={`crew-chat-columns ${personalityPaneOpen ? '' : 'personality-collapsed'}`}>
        <aside className="task-card crew-chat-rail">
          <p className="eyebrow">Channels</p>
          <div className="task-stack" style={{ gap: '0.4rem' }}>
            {rooms.map((room) => (
              <button key={room.id} type="button" className="ghost" onClick={() => setRoomId(room.id)} style={{ borderColor: room.id === safeRoomId ? 'var(--accent)' : undefined }}>
                {room.label}
              </button>
            ))}
          </div>
          <form className="task-stack" style={{ marginTop: '0.8rem', gap: '0.5rem' }} onSubmit={async (e) => {
            e.preventDefault();
            if (!newRoomName.trim()) return;
            const created = await onCreateRoom?.({ name: newRoomName.trim(), memberIds: ['zak', ...selectedMembers.filter((id, idx, arr) => id !== 'zak' && arr.indexOf(id) === idx)] });
            setNewRoomName('');
            if (created?.id) setRoomId(created.id);
          }}>
            <p className="eyebrow">Create Room</p>
            <input value={newRoomName} onChange={(e) => setNewRoomName(e.target.value)} placeholder="engineering" />
            <div className="task-stack" style={{ gap: '0.25rem' }}>
              <p className="muted">Zak is always included automatically.</p>
              {agents.filter((a) => a.id && a.id !== 'zak').map((agent) => (
                <label key={agent.id} className="muted" style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                  <input type="checkbox" checked={selectedMembers.includes(agent.id)} onChange={() => toggleMember(agent.id)} />
                  <span>{agent.name || agent.id}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="ghost">Create room</button>
          </form>
        </aside>

        <div className="task-card crew-chat-stream">
          <div className="mini-card" style={{ marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <div>
                <strong>{activeRoom?.label || '#bridge'}</strong>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {activeRoomMembers.map((memberId) => {
                    const agent = memberId === 'zak' ? { name: 'Zak' } : agents.find((a) => a.id === memberId);
                    return <span key={memberId} className="status-badge">{agent?.name || memberId}</span>;
                  })}
                </div>
              </div>
              {onPurgeRoom && (
                <button
                  type="button"
                  className="ghost"
                  style={{ borderColor: '#f87171', color: '#f87171' }}
                  onClick={handlePurgeRoomHistory}
                  disabled={purgingRoomHistory}
                >
                  {purgingRoomHistory ? 'Purging…' : 'Purge room history'}
                </button>
              )}
              {activeRoom && !activeRoom.isDefault && activeRoom.id !== 'room-bridge' && (
                <button
                  type="button"
                  className="ghost"
                  style={{ borderColor: '#ef4444', color: '#ef4444' }}
                  onClick={() => handleDeleteRoom(activeRoom)}
                >
                  Delete channel
                </button>
              )}
            </div>
            {purgeNotice && <p className="muted" style={{ marginTop: '0.35rem' }}>{purgeNotice}</p>}
          </div>
          <p className="eyebrow">Live Crew Feed</p>
          <div className="crew-message-list" ref={listRef}>
            {messages.length === 0 ? <p className="muted">No messages in this room yet.</p> : messages.slice().reverse().map((m) => (
              <article key={m.id} className={`crew-msg ${m.type}`}>
                {m.avatar ? <img src={m.avatar} className="chat-avatar" alt={`${m.authorName} avatar`} /> : <div className="chat-avatar placeholder">{String(m.authorName || '?').slice(0, 1)}</div>}
                <div className="crew-msg-body">
                  <div className="crew-msg-meta"><strong>{m.authorName}</strong> <span className="status-badge">{m.authorRole}</span> <span className={`status-badge msg-kind-${m.type}`}>{m.type}</span> <small className="muted">{formatChicagoDateTime(m.timestamp)}</small></div>
                  <p>{m.text}</p>
                </div>
              </article>
            ))}
          </div>
          <form className="form-row chat-composer" onSubmit={(e) => { e.preventDefault(); if (!draft.trim()) return; onPostMessage({ authorId: 'zak', text: draft.trim(), type: msgType, roomId: safeRoomId }); setDraft(''); }}>
            <label>Speaker
              <input value="Zak Whichard (Captain)" disabled />
            </label>
            <label>Type
              <select value={msgType} onChange={(e) => setMsgType(e.target.value)}><option value="operational">operational</option><option value="social">social</option></select>
            </label>
            <label style={{ flex: 1 }}>Message
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Enter crew message" />
            </label>
            <button type="submit" className="ghost" disabled={posting}>{posting ? 'Sending…' : 'Send'}</button>
          </form>
        </div>

        {personalityPaneOpen && (
          <div className="task-card crew-personality-pane">
            <p className="eyebrow">Personality Memory</p>
            {(personality || []).map((p) => (
              <div key={p.agentId} className="personality-card">
                <strong>{p.displayName}</strong>
                <p className="muted">{p.role}</p>
                <p className="muted">{p.evolvingSummary}</p>
                <small className="muted">social {p.socialCount} · operational {p.operationalCount} · updated {formatChicagoDateTime(p.updatedAt)}</small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SectionContent({ section, data, selectedMemory, onSelectMemory, onAdvanceTask, onReturnTask, onCreateTask, onCreateCoordinatorTask, onRunCoordinatorTask, submitting, futureItems, selectedFutureId, onSelectFuture, onUpdateFutureStatus, futureSort, onFutureSort, onPostCrewMessage, onCreateCrewRoom, onDeleteCrewRoom, onPurgeRoom, onPatchCrewChatSettings, postingCrewMessage }) {
  if (!data) return <div className="placeholder">Loading…</div>;

  switch (section) {
    case 'summary':
      return (
        <div className="summary-grid">
          <div className="mini-card"><h4>Future Ideas</h4><p>{(data.futureWork || []).length}</p></div>
          <div className="mini-card"><h4>Guides</h4><p>{(data.futureGuides || []).length}</p></div>
          <div className="mini-card"><h4>Work Log</h4><p>{(data.workLog || []).length}</p></div>
          <div className="mini-card"><h4>Dispatches</h4><p>{(data.dispatchLog || []).length}</p></div>
          <div className="mini-card"><h4>Crew Agents</h4><p>{(data.crewAgents || []).length}</p></div>
          <div className="mini-card"><h4>Active Agents</h4><p>{(data.crewAgents || []).filter(a => (a.computedStatus || a.status) === 'working').length}</p></div>
          <div className="mini-card"><h4>Streams</h4><p>{(data.orchestration?.streams || []).length}</p></div>
          <div className="mini-card"><h4>Agent Runs</h4><p>{(data.orchestration?.runs || []).length}</p></div>
        </div>
      );
    case 'future': {
      const selected = futureItems.find((i) => i.id === selectedFutureId) || futureItems[0];
      const linkedGuideName = selected?.type === 'idea'
        ? extractGuideNameFromNotes(selected?.entry?.notes)
        : null;
      const linkedGuideRaw = linkedGuideName
        ? (data.futureGuides || []).find((g) => g.name === linkedGuideName)
        : null;
      const linkedGuide = linkedGuideRaw
        ? { ...linkedGuideRaw, sections: linkedGuideRaw.sections || parseSectionsFromContent(linkedGuideRaw.content || '') }
        : null;
      return (
        <div className="future-layout">
          <div className="future-pane-left">
            <FutureListNav items={futureItems} selectedId={selected?.id} onSelect={onSelectFuture} sortConfig={futureSort} onSort={onFutureSort} />
          </div>
          <div className="future-pane-right">
            <FutureDetail item={selected} onUpdateStatus={onUpdateFutureStatus} linkedGuide={linkedGuide} />
          </div>
        </div>
      );
    }

    case 'crew': {
      const agents = data.crewAgents || [];
      const logs = data.crewActivity || [];
      return (
        <div className="task-stack">
          {agents.length === 0 && <p className="muted">No crew agents configured.</p>}
          {agents.map((agent) => <CrewAgentCard key={agent.id} agent={agent} logs={logs} />)}
        </div>
      );
    }
    case 'crewchat':
      return <CrewChatPanel
        data={data}
        onPostMessage={onPostCrewMessage}
        onCreateRoom={onCreateCrewRoom}
        onDeleteRoom={onDeleteCrewRoom}
        onPurgeRoom={onPurgeRoom}
        onPatchSettings={onPatchCrewChatSettings}
        posting={postingCrewMessage}
      />;
    case 'dispatch':
      return <div className="task-stack">{(data.dispatchLog || []).map((entry) => <DispatchEntry key={entry.id} entry={entry} />)}</div>;
    case 'worklog':
      return <div className="task-stack worklog-stack">{(data.workLog || []).map((entry) => <WorkLogEntry key={entry.id} entry={entry} />)}</div>;
    case 'identity': return <pre>{data.identity}</pre>;
    case 'user': return <pre>{data.user}</pre>;
    case 'memory': {
      const active = data.memoryFiles.find(e => e.file === selectedMemory) || data.memoryFiles[0];
      return (
        <div className="memory-section">
          <MemoryList files={data.memoryFiles} current={active?.file} onSelect={onSelectMemory} />
          <div className="memory-details"><h4>{active?.file}</h4><pre>{active?.preview || ''}</pre></div>
        </div>
      );
    }
    case 'git': return <pre>{data.gitStatus}</pre>;
    case 'gateway': return <pre>{JSON.stringify(data.gateway, null, 2)}</pre>;
    case 'dev':
      return (
        <div className="dev-grid">
          <DevTaskForm onSubmit={onCreateTask} submitting={submitting} />
          <div className="task-stack">{(data.devTasks || []).map(task => <DevTaskCard key={task.id} task={task} onAdvance={onAdvanceTask} onReturn={onReturnTask} />)}</div>
        </div>
      );
    case 'coordinator':
      return (
        <div className="dev-grid">
          <CoordinatorTaskForm onSubmit={onCreateCoordinatorTask} submitting={submitting} />
          <div className="summary-grid" style={{ marginBottom: '0.75rem' }}>
            <div className="mini-card"><h4>Streams</h4><p>{(data.orchestration?.streams || []).length}</p></div>
            <div className="mini-card"><h4>Runs</h4><p>{(data.orchestration?.runs || []).length}</p></div>
            <div className="mini-card"><h4>Events</h4><p>{(data.orchestration?.events || []).length}</p></div>
          </div>
          <div className="task-stack">
            {(data.coordinatorTasks || []).map((task) => (
              <CoordinatorTaskCard key={task.id} task={task} onRun={onRunCoordinatorTask} />
            ))}
          </div>
        </div>
      );
    case 'docs':
      return <DocumentationPage content={data.documentation} />;
    default:
      return <p className="muted">Select a section.</p>;
  }
}


function UsageToolbar({ usage, dashboardService, openclawStatus, open, onToggle, density, onToggleDensity }) {
  const fmt = (iso) => iso ? formatChicagoDateTime(iso) : 'n/a';
  const pct = (value) => value === null || value === undefined ? 'n/a' : `${value}%`;
  const card = (label, data) => (
    <div className="usage-card">
      <h4>{label}</h4>
      {data?.error ? (
        <p className="muted">{data.error}</p>
      ) : (
        <>
          {data?.plan && <p className="muted">{data.plan}</p>}
          <p className="muted">5h remaining: {pct(data?.fiveHourLeftPercent)}</p>
          <p className="muted">5h reset: {data?.fiveHourResetText || fmt(data?.fiveHourResetAt)}</p>
          <p className="muted">7d remaining: {pct(data?.weeklyLeftPercent)}</p>
          <p className="muted">7d reset: {data?.weeklyResetText || fmt(data?.weeklyResetAt)}</p>
        </>
      )}
    </div>
  );
  const note = usage?.note || 'Usage hidden until loaded.';
  return (
    <div className="usage-toolbar">
      <div className="usage-bar">
        <button type="button" className="usage-toggle" onClick={onToggle}>
          Usage {open ? '▲' : '▼'}
        </button>
        <button type="button" className="usage-toggle" onClick={onToggleDensity}>
          Density: {density === 'compact' ? 'Compact' : 'Comfort'}
        </button>
        <span className="usage-note">{note}</span>
        <span className={String(dashboardService?.activeState || '').toLowerCase() === 'active' ? 'service-pill ok' : 'service-pill bad'} title={`Dashboard service ${dashboardService?.activeState || 'unknown'}/${dashboardService?.subState || 'unknown'}`}>
          DASH
        </span>
      </div>
      {open && (
        <div className="usage-grid">
          {card('OpenAI / Codex', usage?.openai || { error: 'Usage not loaded yet.' })}
          {card('Anthropic / Claude', usage?.anthropic || { error: 'Usage not loaded yet.' })}
        </div>
      )}
    </div>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [active, setActive] = useState(() => localStorage.getItem('idris-active-section') || 'summary');
  const [selectedMemory, setSelectedMemory] = useState(null);
  const [selectedFutureId, setSelectedFutureId] = useState(null);
  const [futureSort, setFutureSort] = useState({ key: 'createdAt', direction: 'desc' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const handleUsageToggle = useCallback(() => setUsageOpen((prev) => !prev), []);
  const [theme, setTheme] = useState(() => localStorage.getItem('idris-theme') || 'dark');
  const [density, setDensity] = useState(() => localStorage.getItem('idris-density') || 'compact');
  const [buildStamp, setBuildStamp] = useState(null);
  const [postingCrewMessage, setPostingCrewMessage] = useState(false);

  const refresh = useCallback(async ({ includeUsage = false, refreshUsage = false } = {}) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (includeUsage) params.set('includeUsage', '1');
      if (refreshUsage) params.set('refreshUsage', '1');
      const url = `/api/dashboard${params.toString() ? `?${params.toString()}` : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      const payload = await res.json();
      setData(payload);
      if (!selectedMemory && payload.memoryFiles?.length) setSelectedMemory(payload.memoryFiles[0].file);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [selectedMemory]);

  useEffect(() => { refresh({ includeUsage: false }); }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => {
      refresh();
    }, 5000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (!usageOpen) return;
    refresh({ includeUsage: true });
  }, [usageOpen, refresh]);

  useEffect(() => {
    let cancelled = false;
    const checkBuild = async () => {
      try {
        const res = await fetch('/api/build-meta');
        const meta = await res.json();
        const next = Number(meta?.buildStamp || 0);
        if (!next) return;
        if (!cancelled && buildStamp === null) {
          setBuildStamp(next);
          return;
        }
        if (!cancelled && buildStamp !== null && next > buildStamp) {
          window.location.reload();
        }
      } catch {
        // ignore transient polling errors
      }
    };
    checkBuild();
    const id = setInterval(checkBuild, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [buildStamp]);

  useEffect(() => {
    document.body.classList.toggle('theme-light', theme === 'light');
    localStorage.setItem('idris-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('idris-active-section', active);
  }, [active]);

  useEffect(() => {
    localStorage.setItem('idris-density', density);
  }, [density]);


  const handleCreateTask = useCallback(async (payload) => {
    setSubmitting(true);
    try {
      await fetch('/api/dev-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const handleCreateCoordinatorTask = useCallback(async (payload) => {
    setSubmitting(true);
    try {
      await fetch('/api/coordinator/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }, [refresh]);

  const handleRunCoordinatorTask = useCallback(async (id) => {
    await fetch(`/api/coordinator/tasks/${id}/run`, { method: 'POST' });
    await refresh();
  }, [refresh]);

  const handleStopCoordinatorTask = useCallback(async (id) => {
    await fetch(`/api/coordinator/tasks/${id}/stop`, { method: 'POST' });
    await refresh();
  }, [refresh]);

  const handleUpdateFutureStatus = useCallback(async (itemId, status) => {
    await fetch(`/api/future-work/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    await fetch('/api/crew/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'phil', action: 'Future item status updated', detail: `${itemId} -> ${status}` }),
    });
    await refresh();
  }, [refresh]);

  const handlePostCrewMessage = useCallback(async (payload) => {
    setPostingCrewMessage(true);
    try {
      await fetch('/api/crew-chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      await refresh();
    } finally {
      setPostingCrewMessage(false);
    }
  }, [refresh]);

  const handleCreateCrewRoom = useCallback(async (payload) => {
    const response = await fetch('/api/crew-chat/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error || 'Failed to create room');
    await refresh();
    return result;
  }, [refresh]);

  const handleDeleteCrewRoom = useCallback(async (roomId) => {
    const response = await fetch(`/api/crew-chat/rooms/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error || 'Failed to delete room');
    await refresh();
    return result;
  }, [refresh]);

  const handlePurgeCrewRoom = useCallback(async (roomId) => {
    if (!roomId) throw new Error('Room id required');
    const response = await fetch(`/api/crew-chat/rooms/${encodeURIComponent(roomId)}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error || 'Failed to purge room');
    await refresh();
    return result;
  }, [refresh]);


  const handlePatchCrewChatSettings = useCallback(async (payload) => {
    await fetch('/api/crew-chat/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await refresh();
  }, [refresh]);

  const futureItems = useMemo(() => {
    const guidesRaw = data?.futureGuides || [];
    const guideByName = new Map(guidesRaw.map((g) => [g.name, g]));

    return (data?.futureWork || []).map((entry) => {
      const guideName = extractGuideNameFromNotes(entry.notes);
      const linkedGuide = guideName ? guideByName.get(guideName) : null;
      const derivedStatus = linkedGuide
        ? deriveStatusFromGuideContent(linkedGuide.content || '', entry.status || 'not-started')
        : (entry.status || 'not-started');
      const createdAt = linkedGuide ? extractGuideTimestamp(linkedGuide.content || '', 'Created') : null;
      const updatedAt = linkedGuide ? extractGuideTimestamp(linkedGuide.content || '', 'Last Updated') : null;
      return {
        id: `idea-${entry.id}`,
        type: 'idea',
        itemId: entry.itemId || entry.id,
        statusLabel: derivedStatus,
        label: entry.title,
        createdAt,
        updatedAt,
        createdLabel: formatChicagoDateTime(createdAt),
        updatedLabel: formatChicagoDateTime(updatedAt),
        entry: {
          ...entry,
          status: derivedStatus,
        },
      };
    });
  }, [data]);

  const sortedFutureItems = useMemo(() => {
    const rows = [...futureItems];
    const dir = futureSort?.direction === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const key = futureSort?.key || 'createdAt';
      if (key === 'createdAt' || key === 'updatedAt') {
        const av = new Date(a?.[key] || 0).getTime();
        const bv = new Date(b?.[key] || 0).getTime();
        return (av - bv) * dir;
      }
      const av = String(a?.[key] || '').toLowerCase();
      const bv = String(b?.[key] || '').toLowerCase();
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
    return rows;
  }, [futureItems, futureSort]);

  const handleFutureSort = useCallback((key) => {
    setFutureSort((prev) => {
      if (prev?.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: (key === 'createdAt' || key === 'updatedAt') ? 'desc' : 'asc' };
    });
  }, []);

  useEffect(() => {
    if (!selectedFutureId && sortedFutureItems.length) setSelectedFutureId(sortedFutureItems[0].id);
  }, [sortedFutureItems, selectedFutureId]);

  const memCount = data?.memoryFiles?.length ?? 0;
  const gitLine = data?.gitStatus?.split('\n')[0] ?? '—';
  const gatewayState = data?.gateway?.service?.runtime?.state || 'unknown';
  const lastUpdated = data?.timestamp ? formatChicagoDateTime(data.timestamp) : '—';
  const backupAt = data?.backup?.at ? formatChicagoDateTime(data.backup.at) : 'unknown';
  const backupWhat = data?.backup?.subject || 'unknown';

  return (
    <>
    <div className={`layout ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${mobileSidebarOpen ? 'mobile-sidebar-open' : ''} ${density === 'compact' ? 'density-compact' : 'density-comfort'}`}>
      <button className="mobile-sidebar-fab" type="button" onClick={() => setMobileSidebarOpen(v => !v)} title={mobileSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}>
        {mobileSidebarOpen ? '✕' : '☰'}
      </button>
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-controls">
            <button className="sidebar-collapse-btn" type="button" onClick={() => setSidebarCollapsed(v => !v)} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
              {sidebarCollapsed ? '»' : '«'}
            </button>
          </div>
          <div className="sidebar-avatar-wrapper">
            <div className="sidebar-avatar"><img src="/images/wireframe-ship.svg" alt="Animated wireframe spacecraft" /></div>
            <div className="systems-row" title={(String(data?.gateway?.service?.runtime?.state || '').toLowerCase() === 'active' && data?.gateway?.rpc?.ok) ? 'Gateway online' : 'Gateway offline'}>
              <span className="muted">Systems:</span>
              <span className={(String(data?.gateway?.service?.runtime?.state || '').toLowerCase() === 'active' && data?.gateway?.rpc?.ok) ? 'systems-icon online' : 'systems-icon offline'}>
                <FiWifi size={16} />
              </span>
            </div>
          </div>
        </div>

        <div className="nav">
          {SECTIONS.map(s => (
            <button key={s.key} type="button" className={`nav-item ${active === s.key ? 'active' : ''}`} onClick={() => { setActive(s.key); if (window.innerWidth <= 900) setMobileSidebarOpen(false); }} title={s.label}>
              <span className="nav-icon" aria-hidden="true"><s.icon size={16} /></span>
              <span className="nav-label">{s.label}</span>
              <span className="nav-hover-label">{s.label}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-footer">
          <div className="theme-toggle">
            <button
              type="button"
              className="theme-btn active"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <img
                src={theme === 'dark' ? '/images/theme-sun.svg' : '/images/theme-moon.svg'}
                alt={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              />
            </button>
          </div>
        </div>
      </aside>

      <main className="content">
        <UsageToolbar usage={data?.usage} dashboardService={data?.backup?.dashboardService} openclawStatus={data?.gateway} open={usageOpen} onToggle={handleUsageToggle} density={density} onToggleDensity={() => setDensity(d => d === 'compact' ? 'comfort' : 'compact')} />
        {error && <div className="alert">{error}</div>}

        <Panel title={SECTIONS.find(s => s.key === active)?.label || 'Details'}>
          <SectionContent
            section={active}
            data={data}
            selectedMemory={selectedMemory}
            onSelectMemory={setSelectedMemory}
            onAdvanceTask={(id) => fetch(`/api/dev-tasks/${id}/advance`, { method: 'POST' }).then(refresh)}
            onReturnTask={(id) => fetch(`/api/dev-tasks/${id}/return`, { method: 'POST' }).then(refresh)}
            onCreateTask={handleCreateTask}
            onCreateCoordinatorTask={handleCreateCoordinatorTask}
            onRunCoordinatorTask={handleRunCoordinatorTask}
            onStopCoordinatorTask={handleStopCoordinatorTask}
            submitting={submitting}
            futureItems={sortedFutureItems}
            selectedFutureId={selectedFutureId}
            onSelectFuture={setSelectedFutureId}
            onUpdateFutureStatus={handleUpdateFutureStatus}
            futureSort={futureSort}
            onFutureSort={handleFutureSort}
            onPostCrewMessage={handlePostCrewMessage}
            onCreateCrewRoom={handleCreateCrewRoom}
            onDeleteCrewRoom={handleDeleteCrewRoom}
            onPurgeRoom={handlePurgeCrewRoom}
            onPatchCrewChatSettings={handlePatchCrewChatSettings}
            postingCrewMessage={postingCrewMessage}
          />
        </Panel>
      </main>
    </div>
    <AgentStatusStrip agents={data?.crewAgents} live={data?.liveOrchestration} />
    <footer className="app-footer">{data?.liveOrchestration?.status === 'active' ? `Active task ${data.liveOrchestration.activeTaskId || 'n/a'} · Coordinator ${data.liveOrchestration.coordinatorLabel || 'Idris'} · Specialist ${data.liveOrchestration.activeSpecialistLabel || data.liveOrchestration.activeStage || 'n/a'} · ${data.liveOrchestration.monitoringState || 'active'} · Truth: ${data.liveOrchestration.truthLevel || 'n/a'} (${data.liveOrchestration.proofStrength || 'weak'}) · ` : ''}Last updated {lastUpdated} · Last backup {backupAt} · {backupWhat}</footer>
    </>
  );
}

createRoot(document.getElementById('app')).render(<App />);
