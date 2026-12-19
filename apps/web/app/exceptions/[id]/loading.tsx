/** Workspace skeleton: same shape as the real page (header, timeline, three columns) so nothing jumps. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando a exceção">
      <div className="skeleton" style={{ width: 120 }} />
      <div className="skeleton" style={{ width: '50%', height: 24, marginTop: 14 }} />
      <div className="skeleton" style={{ width: '70%' }} />
      <div className="card" style={{ marginTop: 16, height: 130 }}>
        <div className="skeleton" style={{ width: 200 }} />
        <div className="skeleton" style={{ width: '100%', height: 16, marginTop: 18 }} />
        <div className="skeleton" style={{ width: '40%', height: 16, marginLeft: '35%' }} />
      </div>
      <div className="cols">
        {[0, 1, 2].map((i) => (
          <div className="panel" key={i} style={{ minHeight: 260 }}>
            <div className="skeleton" style={{ width: 150 }} />
            {Array.from({ length: 6 }).map((_, k) => <div key={k} className="skeleton" style={{ width: `${95 - k * 9}%` }} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
