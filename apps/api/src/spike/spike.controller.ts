import { Controller, Get, MessageEvent, Sse } from '@nestjs/common';
import { Observable, concat, defer, map, of, timer, take } from 'rxjs';

/** Temporary spike: proves SSE reaches the browser in real time through the Next proxy. */
@Controller('spike')
export class SpikeController {
  @Sse('stream')
  stream(): Observable<MessageEvent> {
    const chunks = ['Prezados,', ' identificamos divergência', ' de preço unitário', ' na competência', ' 10/2025,', ' conforme memória de cálculo.'];
    return concat(
      of({ data: { type: 'start', at: Date.now() } }),
      timer(0, 1000).pipe(take(chunks.length), map((i) => ({ data: { type: 'chunk', text: chunks[i], at: Date.now() } }))),
      defer(() => of({ data: { type: 'done', at: Date.now() } })),
    );
  }
}
