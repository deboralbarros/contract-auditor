import { computeBalance, findExcessiveReversals, Movement, signedCents } from './balance';
import { linkInvoicesToBulletins, Measurement } from './reconciliation';

let id = 0;
const mv = (o: Partial<Movement> & Pick<Movement, 'type' | 'totalCents'>): Movement => ({
  lineId: ++id, docNo: 'D', contractCode: 'C', boletimId: null, issueDate: '2025-01-01', qty: 1, unitCents: o.totalCents, ...o,
});

describe('computeBalance', () => {
  it('stores ESTORNO as positive in the source but subtracts it', () => {
    const r = computeBalance(100000, [mv({ type: 'FATURA', totalCents: 60000 }), mv({ type: 'ESTORNO', totalCents: 10000, issueDate: '2025-02-01' })]);
    expect(r.consumedCents).toBe(50000);
    expect(r.balanceCents).toBe(50000);
    expect(signedCents(mv({ type: 'ESTORNO', totalCents: 7 }))).toBe(-7);
  });

  it('flags the exact line that crosses the ceiling (seed 0106: 350k ceiling)', () => {
    const lines = [
      mv({ lineId: 1, type: 'FATURA', totalCents: 12000000, issueDate: '2026-02-03' }),
      mv({ lineId: 2, type: 'FATURA', totalCents: 10500000, issueDate: '2026-02-03' }),
      mv({ lineId: 3, type: 'FATURA', totalCents: 9000000, issueDate: '2026-04-02' }),
      mv({ lineId: 4, type: 'FATURA', totalCents: 4500000, issueDate: '2026-05-02' }),
    ];
    const r = computeBalance(35000000, lines);
    expect(r.consumedCents).toBe(36000000);
    expect(r.firstBreach).toEqual({ lineId: 4, excessCents: 1000000 });
  });

  it('is order independent and idempotent (safe for parallel recomputation)', () => {
    const lines = [mv({ type: 'FATURA', totalCents: 300, issueDate: '2025-03-01' }), mv({ type: 'ESTORNO', totalCents: 100, issueDate: '2025-04-01' }), mv({ type: 'FATURA', totalCents: 500, issueDate: '2025-01-01' })];
    const a = computeBalance(1000, lines);
    const b = computeBalance(1000, [...lines].reverse());
    expect(a).toEqual(b);
    expect(computeBalance(1000, lines)).toEqual(a);
  });

  it('a reversal can bring a breached contract back under the ceiling', () => {
    const r = computeBalance(1000, [mv({ type: 'FATURA', totalCents: 1200, issueDate: '2025-01-01' }), mv({ type: 'ESTORNO', totalCents: 300, issueDate: '2025-02-01' })]);
    expect(r.firstBreach).not.toBeNull(); // it did breach at some point
    expect(r.balanceCents).toBe(100);
  });

  it('no movements', () => expect(computeBalance(500, [])).toMatchObject({ consumedCents: 0, balanceCents: 500, firstBreach: null }));
});

describe('findExcessiveReversals', () => {
  it('valid partial reversal passes, larger-than-invoice is reported', () => {
    const list = [
      mv({ boletimId: 5001, type: 'FATURA', totalCents: 9600000, qty: 20000 }),
      mv({ boletimId: 5001, type: 'ESTORNO', totalCents: 2400000, qty: 5000 }),
      mv({ boletimId: 5002, type: 'FATURA', totalCents: 4800000, qty: 10000 }),
      mv({ boletimId: 5002, type: 'ESTORNO', totalCents: 6000000, qty: 12500 }),
    ];
    expect(findExcessiveReversals(list)).toEqual([expect.objectContaining({ boletimId: 5002 })]);
  });
});

const bul = (boletimId: number, qty: number, executionDate: string, contractCode = 'C'): Measurement => ({
  boletimId, contractCode, itemCode: 'I', executionDate, approvalDate: '2026-12-01', qty, slaPct: 98,
});

describe('linkInvoicesToBulletins', () => {
  it('explicit reference wins; unknown reference is NONE', () => {
    const links = linkInvoicesToBulletins([bul(1, 10, '2025-01-01')], [mv({ lineId: 100, boletimId: 1, type: 'FATURA', totalCents: 1 }), mv({ lineId: 101, boletimId: 99, type: 'FATURA', totalCents: 1 })]);
    expect(links.map((l) => l.match)).toEqual(['EXPLICIT', 'NONE']);
  });

  it('infers a NULL reference (invoice before bulletin approval) by contract + qty + date (seed 0106)', () => {
    const links = linkInvoicesToBulletins(
      [bul(6004, 300, '2026-04-20', 'C')],
      [mv({ lineId: 20, type: 'FATURA', qty: 300, totalCents: 4500000, issueDate: '2026-05-02' }), mv({ lineId: 21, type: 'FATURA', qty: 100, totalCents: 2500, issueDate: '2026-06-01' })],
    );
    expect(links.find((l) => l.lineId === 20)).toMatchObject({ boletimId: 6004, match: 'INFERRED' });
    expect(links.find((l) => l.lineId === 21)).toMatchObject({ boletimId: null, match: 'NONE' }); // orphan
  });

  it('does not reuse a bulletin already referenced explicitly, and consumes each once', () => {
    const links = linkInvoicesToBulletins(
      [bul(1, 10, '2025-01-01'), bul(2, 10, '2025-01-02')],
      [mv({ lineId: 1, boletimId: 1, type: 'FATURA', qty: 10, totalCents: 1 }), mv({ lineId: 2, type: 'FATURA', qty: 10, totalCents: 1, issueDate: '2025-02-01' }), mv({ lineId: 3, type: 'FATURA', qty: 10, totalCents: 1, issueDate: '2025-02-02' })],
    );
    expect(links.find((l) => l.lineId === 2)?.boletimId).toBe(2);
    expect(links.find((l) => l.lineId === 3)?.match).toBe('NONE');
  });

  it('never matches a bulletin executed after the invoice date, nor another contract, nor an unreferenced ESTORNO', () => {
    const links = linkInvoicesToBulletins(
      [bul(1, 10, '2025-03-01'), bul(2, 10, '2025-01-01', 'OTHER')],
      [mv({ lineId: 1, type: 'FATURA', qty: 10, totalCents: 1, issueDate: '2025-02-01' }), mv({ lineId: 2, type: 'ESTORNO', qty: 10, totalCents: 1, issueDate: '2025-04-01' })],
    );
    expect(links.map((l) => l.match)).toEqual(['NONE', 'NONE']);
  });
});
