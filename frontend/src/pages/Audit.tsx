import { api } from '../kit/api';
import { moment, words } from '../kit/format';
import { useLoad, useTitle } from '../kit/hooks';
import type { AuditRow } from '../kit/pages';
import { Loaded } from '../kit/ui';
import { APP } from '../types';
export default function Audit() {
  useTitle('Access log', APP);
  const log = useLoad(() => api.get<AuditRow[]>('/v1/audit'), []);
  return <><header className="stack"><h1>Access log</h1><p>Who opened or changed member information. The latest 200 entries.</p></header><Loaded from={log}>{(rows) => <div className="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><td>{moment(r.at)}</td><td>{r.actorName}</td><td>{words(r.action)}</td></tr>)}</tbody></table></div>}</Loaded></>;
}
