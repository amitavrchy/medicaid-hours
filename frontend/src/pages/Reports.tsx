import { api } from '../kit/api';
import { useLoad, useTitle } from '../kit/hooks';
import { Loaded, Notice } from '../kit/ui';
import { OUTCOMES, STATUS } from '../labels';
import { APP, StatusCode } from '../types';

interface Report { members: number; byStatus: Partial<Record<StatusCode, number>>; byLanguage: Record<string, number>; outcomes: Record<string, number>; keptCoverageRate: number | null; submitted: number; messages: Record<string, number> }
/** One measure, one color. The number sits beside each bar, so nothing depends on reading its length. */
function Bars({ rows }: { rows: (readonly [string, number])[] }) { const max = Math.max(1, ...rows.map(([, n]) => n)); return <div className="bars">{rows.map(([l, n]) => [<span key={l}>{l}</span>, <span key={`${l}b`}><i title={`${l}: ${n}`} style={{ display: 'block', width: `${(n / max) * 100}%` }} /></span>, <b key={`${l}n`}>{n}</b>])}</div>; }
export default function Reports() {
  useTitle('Results', APP);
  const r = useLoad(() => api.get<Report>('/v1/reports/outcomes'), []);
  return <><h1>Results</h1><Loaded from={r}>{(d) => <>{d.keptCoverageRate !== null ? <p style={{ fontSize: '1.35rem' }}><b>{d.keptCoverageRate}%</b> of members with a known result kept their coverage.</p> : <Notice tone="info">Record how each case ended on the member's page, and the share who kept coverage shows up here.</Notice>}
    <section className="stack"><h2>{d.members} members by status</h2><Bars rows={(Object.keys(STATUS) as StatusCode[]).map((k) => [STATUS[k][1], d.byStatus[k] ?? 0] as const)} /></section>
    {Object.keys(d.outcomes).length > 0 && <section className="stack"><h2>How cases ended</h2><Bars rows={OUTCOMES.map(([k, l]) => [l, d.outcomes[k] ?? 0] as const)} /></section>}
    <dl className="facts"><div><dt>Proof sent to the state</dt><dd>{d.submitted}</dd></div><div><dt>Prefer Spanish</dt><dd>{d.byLanguage.es ?? 0}</dd></div><div><dt>Texts sent</dt><dd>{d.messages.sent ?? 0}</dd></div>{(d.messages.simulated ?? 0) > 0 && <div><dt>Texts in test mode (not sent)</dt><dd>{d.messages.simulated}</dd></div>}</dl></>}</Loaded></>;
}
