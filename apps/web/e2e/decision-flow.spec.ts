import { expect, test, type Browser, type Page } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';

/** HS256 JWT signed with the e2e API secret (see playwright.config.ts), for a user id that is not in the database. */
const forgedToken = () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: randomUUID(), email: 'x@e2e.local', name: 'x', role: 'REGIONAL_MANAGER', regional: 'SUL', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${head}.${createHmac('sha256', 'e2e-secret-not-for-production').update(head).digest('base64url')}`;
};

const login = async (page: Page, email: string) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/exceptions$/);
};

const session = async (browser: Browser, email: string) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  return page;
};

/** Opens the (only) exception of a contract from the queue, the way a user would. */
const openFromQueue = async (page: Page, contractCode: string) => {
  await page.goto(`/exceptions?contractCode=${contractCode}`);
  await page.locator('tbody tr').first().getByRole('link').click();
  await expect(page.getByRole('region', { name: 'Linha do tempo contratual' })).toBeVisible();
};

test.describe('decision flow', () => {
  test('auditor rejects with a structured reason; the manager approves; repeating gives a conflict', async ({ browser }) => {
    // ---- Auditor: reject with a structured reason ---------------------------------------------------------
    const auditor = await session(browser, 'auditor.sul@auditor.local');
    await openFromQueue(auditor, 'CT-2024-0101');

    await expect(auditor.getByRole('region', { name: 'Memória de cálculo' })).toBeVisible();
    await expect(auditor.getByRole('region', { name: 'Cláusula contratual literal' })).toBeVisible();
    await expect(auditor.getByRole('button', { name: 'Aprovar exceção' })).toHaveCount(0); // auditors do not approve
    await auditor.getByRole('button', { name: /Rejeitar/ }).click();

    const dialog = auditor.getByRole('dialog', { name: 'Rejeitar exceção' });
    await dialog.getByRole('combobox', { name: 'Motivo' }).click();
    await dialog.getByRole('option', { name: 'Outro (explicar)' }).click();
    await dialog.getByLabel(/Comentário/).fill('curto'); // < 10 chars: not allowed with OTHER
    await expect(dialog.getByRole('button', { name: 'Confirmar rejeição' })).toBeDisabled();
    await dialog.getByLabel(/Comentário/).fill('Preço renegociado por e-mail em 12/2025.');
    await dialog.getByRole('button', { name: 'Confirmar rejeição' }).click();

    await expect(auditor.getByText('Rejeitada', { exact: false }).first()).toBeVisible();
    await expect(auditor.getByText('motivo: Outro (explicar)')).toBeVisible();
    await expect(auditor.getByRole('button', { name: /Rejeitar/ })).toHaveCount(0); // decided: no more actions

    // ---- Two people open the same OPEN exception; the manager decides first ------------------------------------
    const manager = await session(browser, 'gestor.sul@auditor.local');
    await openFromQueue(manager, 'CT-2024-0107');
    const stale = await session(browser, 'gestor.sul@auditor.local');
    await openFromQueue(stale, 'CT-2024-0107'); // loaded while still OPEN, will become stale

    await manager.getByRole('button', { name: 'Aprovar exceção' }).click();
    await expect(manager.getByText('Aprovada por Gestor Sul')).toBeVisible();

    // ---- The stale page tries to decide again: optimistic lock / unique decision answer 409 ---------------------
    await stale.getByRole('button', { name: 'Aprovar exceção' }).click();
    await expect(stale.getByText('Esta exceção já foi decidida ou mudou')).toBeVisible();

    // The same conflict straight at the BFF, as a script would see it.
    const id = new URL(stale.url()).pathname.split('/').pop();
    const again = await stale.request.post(`/api/bff/exceptions/${id}/decision`, { data: { outcome: 'APPROVED', expectedVersion: 0 } });
    expect(again.status()).toBe(409);

    // The decided exception shows up as approved in the queue.
    await manager.goto('/exceptions?contractCode=CT-2024-0107');
    await expect(manager.locator('tbody tr').first()).toContainText('Aprovada');
  });

  test('a corporate auditor can read but sees no decision actions; another regional sees nothing of SUL', async ({ browser }) => {
    const corporate = await session(browser, 'corporativo@auditor.local');
    await openFromQueue(corporate, 'CT-2025-0108');
    await expect(corporate.getByRole('button', { name: /Aprovar exceção|Rejeitar/ })).toHaveCount(0);

    const ne = await session(browser, 'auditor.nordeste@auditor.local');
    await ne.goto('/exceptions');
    await expect(ne.locator('tbody')).not.toContainText('CT-2024-0101');
    const id = new URL(corporate.url()).pathname.split('/').pop();
    // Status is asserted at the BFF (the page streams a loading skeleton first, so its HTTP status is already 200);
    // the page itself must show the same "not found" screen as for a record that does not exist.
    expect((await ne.request.get(`/api/bff/exceptions/${id}`)).status()).toBe(404);
    await ne.goto(`/exceptions/${id}`);
    await expect(ne.getByText('Registro não encontrado')).toBeVisible();
    await ne.goto('/exceptions/00000000-0000-4000-8000-000000000000');
    await expect(ne.getByText('Registro não encontrado')).toBeVisible();
  });

  test('the draft streams in its own column and the page still works when the stream is cut', async ({ browser }) => {
    const page = await session(browser, 'gestor.sul@auditor.local');
    await page.route('**/api/bff/exceptions/*/draft/stream', (route) => route.abort());
    await openFromQueue(page, 'CT-2025-0108');
    await expect(page.getByText('Não foi possível carregar a minuta agora')).toBeVisible();
    // financial columns are unaffected
    await expect(page.getByRole('region', { name: 'Memória de cálculo' })).toContainText('Teto');
    await page.unroute('**/api/bff/exceptions/*/draft/stream');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('button', { name: /Aprovar minuta/ })).toBeVisible({ timeout: 15_000 });
  });

  test('contract page: timeline and Q&A with grounded sources', async ({ browser }) => {
    const page = await session(browser, 'auditor.sul@auditor.local');
    await page.goto('/contracts/CT-2024-0102?at=2025-06-10');
    await expect(page.getByRole('region', { name: 'Linha do tempo contratual' })).toContainText('Suspenso');
    await page.getByRole('textbox', { name: 'Pergunta' }).fill('Houve suspensão da execução?');
    await page.getByRole('button', { name: 'Perguntar' }).click();
    await expect(page.locator('.turn .a')).toBeVisible({ timeout: 15_000 });
    await page.getByText(/cláusula\(s\) consultada\(s\)/).click();
    await expect(page.locator('blockquote.clause').first()).toContainText(/DA SUSPENSÃO/);
  });

  test('a valid token of a user that no longer exists (e.g. database recreated) goes back to login, not to an error', async ({ browser }) => {
    const context = await browser.newContext();
    await context.addCookies([{ name: 'ca_token', value: forgedToken(), url: 'http://localhost:3211' }]);
    const page = await context.newPage();
    await page.goto('/exceptions');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
    const res = await page.request.post('/api/bff/exceptions/00000000-0000-4000-8000-000000000000/decision', { data: { outcome: 'APPROVED' } });
    expect(res.status()).toBe(401);
  });
});

test.describe('Select component', () => {
  test('opens, picks with the mouse and with the keyboard, and Esc closes', async ({ page }) => {
    await login(page, 'gestor.sul@auditor.local');
    const severity = page.getByRole('combobox', { name: 'Severidade' });
    await expect(severity).toHaveText('Todas');
    await expect(page.getByRole('listbox')).toHaveCount(0);

    // mouse
    await severity.click();
    await expect(severity).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('option', { name: 'Alta' }).click();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(severity).toHaveText('Alta');

    // keyboard: open, move, choose; the choice reaches the form on submit
    await severity.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown'); // from the selected "Alta" to the next option
    await page.keyboard.press('Enter');
    await expect(severity).toHaveText('Média');
    await severity.press('End'); // closed: End does nothing; Enter reopens
    await expect(page.getByRole('listbox')).toHaveCount(0);

    // typing a letter jumps to a matching option; Esc closes without changing the value
    await page.keyboard.press('Space');
    await page.keyboard.press('End');
    await page.keyboard.press('t'); // jumps to "Todas"
    await expect(page.getByRole('option', { name: 'Todas' })).toHaveClass(/active/);
    const before = await severity.innerText();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(severity).toHaveText(before);

    // click outside closes
    await severity.click();
    await page.getByRole('heading', { name: 'Fila de exceções' }).click();
    await expect(page.getByRole('listbox')).toHaveCount(0);

    // the chosen filter is submitted with the form
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page).toHaveURL(/severity=MEDIUM/);
  });
});
