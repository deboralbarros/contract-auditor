/** Shown while the queue loads (server render of the list). */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando a fila de exceções">
      <div className="skeleton" style={{ width: 220, height: 22 }} />
      <div className="skeleton" style={{ width: 420, marginBottom: 20 }} />
      <div className="card">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="skeleton-row">
            <div className="skeleton" style={{ width: 54 }} />
            <div style={{ flex: 1 }}>
              <div className="skeleton" style={{ width: '45%' }} />
              <div className="skeleton" style={{ width: '70%' }} />
            </div>
            <div className="skeleton" style={{ width: 90 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
