'use client';
import { useState } from 'react';

export default function Spike() {
  const [lines, setLines] = useState<string[]>([]);
  async function run() {
    setLines([]);
    const t0 = performance.now();
    const res = await fetch('/api/spike');
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      setLines((l) => [...l, `+${Math.round(performance.now() - t0)}ms ${dec.decode(value).trim()}`]);
    }
  }
  return (
    <main>
      <button onClick={run}>Iniciar stream</button>
      <pre>{lines.join('\n')}</pre>
    </main>
  );
}
