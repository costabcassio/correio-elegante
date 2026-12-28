// Robô de verificação contra uma Didit de mentira que segue os campos da documentação (V3), e o app inteiro por cima.
import http from 'node:http'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { chromium } from 'playwright'
import robo, { cpfOf, ageOn } from '../robo/worker.js'; import * as C from '../src/core.js'; import { relay } from './relay.mjs'
const ses = new Map(), apagadas = []; let calls = 0
const didit = http.createServer(async (q, r) => {
  const body = []; for await (const c of q) body.push(c); const buf = Buffer.concat(body), J = (o, s = 200) => r.writeHead(s, { 'content-type': 'application/json' }).end(JSON.stringify(o))
  if (q.url === '/ref.jpg') return r.writeHead(200, { 'content-type': 'image/jpeg' }).end(Buffer.from('ref'))
  if (q.url.startsWith('/tela/')) return r.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Didit de teste</h1>')
  if (q.headers['x-api-key'] !== 'chave') return J({}, 401)
  if (q.method === 'POST' && q.url === '/v3/session/') { const b = JSON.parse(buf), id = crypto.randomUUID(); assert.equal(b.workflow_id, 'wf'); ses.set(id, { status: 'Not Started', vendor_data: b.vendor_data }); return J({ session_id: id, url: 'http://127.0.0.1:7100/tela/' + id }, 201) }
  if (q.url === '/v3/face-match/') { calls++; const t = buf.toString('latin1'); assert.ok(t.includes('name="ref_image"') && t.includes('name="user_image"')); return J({ face_match: calls % 3 === 0 ? { status: 'Declined', score: 9 } : { status: 'Approved', score: 88 } }) }
  const id = /session\/([^/]+)\//.exec(q.url)?.[1]; if (!ses.has(id)) return J({}, 404)
  if (q.method === 'DELETE') { ses.delete(id); apagadas.push(id); return J({ session_id: id }) }
  J(ses.get(id))
}).listen(7100, '127.0.0.1')
const pass = (s, nasc, cpf) => Object.assign(s, { status: 'Approved', id_verifications: [{ status: 'Approved', document_type: 'Identity Card', document_number: 'X1', personal_number: cpf, date_of_birth: nasc, issuing_state: 'BRA' }], liveness_checks: [{ status: 'Approved', reference_image: 'http://127.0.0.1:7100/ref.jpg' }], face_matches: [{ status: 'Approved', score: 95 }] })
const env = { DIDIT_API_KEY: 'chave', WORKFLOW_ID: 'wf', SEGREDO: 's'.repeat(40), SITE: 'http://127.0.0.1:8089/', DIDIT_URL: 'http://127.0.0.1:7100/v3' }
const srv = http.createServer(async (q, r) => { const b = []; for await (const c of q) b.push(c); const x = await robo.fetch(new Request('http://robo' + q.url, { method: q.method, headers: q.headers, body: b.length ? Buffer.concat(b) : undefined }), env); r.writeHead(x.status, Object.fromEntries(x.headers)).end(await x.text()) }).listen(7101, '127.0.0.1')
const post = (p, b) => fetch('http://127.0.0.1:7101' + p, { method: 'POST', body: JSON.stringify(b) }).then(r => r.json())
const key = (await (await fetch('http://127.0.0.1:7101/chave')).json()).chave, K = () => { const sk = C.generateSecretKey(); return { sk, pk: C.getPublicKey(sk) } }
const ano = new Date().getFullYear(), foto = 'data:image/jpeg;base64,QUFB', CPF = '529.982.247-25'
// ---- robô sozinho
assert.equal(cpfOf(CPF), '52998224725'); assert.equal(ageOn('2008-12-29', new Date('2026-12-28')), 17); assert.equal(ageOn('lixo'), NaN)
const a = K(), run = async (who, nasc, cpf, photos = []) => { const s = await post('/iniciar', { pk: who.pk }); assert.equal((await post('/resultado', { id: s.id })).status, 'Not Started'); pass(ses.get(s.id), nasc, cpf); return [await post('/resultado', { id: s.id, photos }), s.id] }
const [ra, ida] = await run(a, `${ano - 30}-01-01`, CPF, [foto]), base = { name: 'A', age: 30, gender: 'm', seek: ['h'], range: [18, 60], city: '', answers: {}, prompts: {}, photos: [C.photoHash(foto), 'b'.repeat(64)] }
const pa = { ...C.cleanProfile({ ...base, proof: ra.proof }), pk: a.pk }, va = C.withSeal(pa, [], key)
assert.deepEqual(va.photos, [C.photoHash(foto)]); assert.equal(va.by, 'robo')
assert.ok(!JSON.stringify(ra).includes('52998224725') && !JSON.stringify(ra).includes(`${ano - 30}-01-01`))
assert.equal(C.withSeal({ ...pa, pk: K().pk }, [], key), null)                                               // comprovante de outra pessoa
assert.equal(C.withSeal({ ...pa, proof: { ...pa.proof, t: pa.proof.t.replace('"age":30', '"age":31') } }, [], key), null)   // adulterado
assert.equal(C.withSeal({ ...pa, age: 25 }, [], key), null); assert.equal(C.withSeal(pa, [], 'a'.repeat(64)), null)
const b = K(), [rb] = await run(b, `${ano - 30}-01-01`, CPF), pb = { ...C.cleanProfile({ ...base, photos: [], proof: rb.proof }), pk: b.pk }, vb = { ...C.withSeal(pb, [], key), sealAt: va.sealAt + 5 }
assert.equal(va.mark, vb.mark); assert.deepEqual(C.oneEach([va, vb]).map(p => p.pk), [b.pk])                 // mesmo CPF: fica o mais novo
const mod = K(), out = C.readSeal(C.sealEvent(mod.sk, { pk: a.pk, age: 18, mark: va.mark }, true), [mod.pk]); assert.equal(C.withSeal(pb, [out], key), null)   // banido não volta com conta nova
assert.deepEqual((await run(K(), `${ano - 16}-01-01`, CPF))[0], { status: 'Menor' })
{ const s = await post('/iniciar', { pk: a.pk }); pass(ses.get(s.id), '1990-01-01', CPF).liveness_checks = []; assert.equal((await post('/resultado', { id: s.id, photos: [] })).status, 'Declined') }   // fluxo sem prova de vida não vale
assert.ok((await post('/iniciar', { pk: 'x' })).erro); assert.ok((await post('/resultado', { id: '../x' })).erro); assert.ok((await post('/resultado', { id: ida, photos: ['http://x'] })).erro); assert.equal((await post('/apagar', { id: ida })).apagado, true)
// ---- app inteiro
calls = 0; const r1 = relay(7003), T = { html: 'text/html', png: 'image/png', js: 'text/javascript', webmanifest: 'application/json' }
const web = http.createServer((q, s) => { const f = 'docs' + (q.url === '/' ? '/index.html' : q.url.split('?')[0]); s.writeHead(200, { 'content-type': T[f.split('.').pop()] }).end(readFileSync(f)) }).listen(8089, '127.0.0.1')
const br = await chromium.launch({ executablePath: process.env.CHROME }), errs = [], B = (p, t) => p.getByRole('button', { name: t, exact: true })
async function novo(nome, sou, quero) {
  const p = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()))
  await p.addInitScript(k => { const s = 'correio-elegante'; if (!localStorage[s]) localStorage[s] = JSON.stringify({ relays: ['ws://127.0.0.1:7003'], robot: { url: 'http://127.0.0.1:7101', key: k } }) }, key)
  await p.goto('http://127.0.0.1:8089/'); await B(p, 'Criar meu perfil').click(); await p.getByLabel('Como quer ser chamado').fill(nome); await p.getByLabel('Idade', { exact: true }).selectOption('29'); await B(p, sou).first().click(); await B(p, quero).last().click(); await p.getByLabel('Cidade mais próxima').selectOption({ label: 'Rio de Janeiro' }); await B(p, 'Continuar').click()
  for (let i = 0; i < 5; i++) await B(p, 'Continuar').click()
  await p.getByLabel('Um domingo bom tem…').fill('sol'); await p.locator('input[type=file]').setInputFiles(['docs/icone-192.png', 'test/foto2.jpg', 'test/foto3.jpg']); await p.getByText('Pôr em 1º').nth(1).waitFor(); await B(p, 'Continuar').click(); await p.getByRole('checkbox').check(); await B(p, 'Publicar perfil').click(); await B(p, 'Parar por aqui').click(); await B(p, 'Verificar minha identidade').click()
  await B(p, 'Continuar').click(); await p.getByText('Marque a autorização').waitFor(); await p.getByRole('checkbox').check(); if (nome === 'Ana') await p.screenshot({ path: '/tmp/32-robo.png' }); await B(p, 'Continuar').click(); await p.getByText('Abrir a verificação').waitFor(); await p.waitForTimeout(300); if (nome === 'Ana') await p.screenshot({ path: '/tmp/33-fora.png' })
  return [p, [...ses.keys()].at(-1)]
}
const [x, sx] = await novo('Ana', 'Mulher', 'Homem'); pass(ses.get(sx), `${ano - 34}-01-01`, CPF); await x.getByText('1 foto não foi aprovada').waitFor(); await x.waitForTimeout(500); assert.ok(apagadas.includes(sx))
assert.equal(await x.evaluate(() => JSON.parse(localStorage['correio-elegante']).me.age), 34)                // a idade passa a ser a do documento
const [y, sy] = await novo('Zé', 'Homem', 'Mulher'); assert.equal(await y.getByText('Ana, 34').count(), 0); pass(ses.get(sy), `${ano - 40}-01-01`, '111.444.777-35'); await y.getByRole('heading', { name: 'Ana, 34' }).waitFor(); await y.locator('.galeria img').nth(1).waitFor(); assert.equal(await y.locator('.galeria img').count(), 2)
const [m, sm] = await novo('Bia', 'Mulher', 'Homem'); pass(ses.get(sm), `${ano - 15}-06-01`, '123.456.789-09'); await m.getByText('Só para maiores de 18 anos').waitFor(); await m.waitForTimeout(300); assert.equal(await m.evaluate(() => localStorage['correio-elegante'] ?? null), null); assert.ok(![...r1.db.values()].some(e => e.content.includes('"Bia"')))
const raw = JSON.stringify([...r1.db.values()]); for (const s of ['52998224725', '11144477735', `${ano - 34}-01-01`]) assert.ok(!raw.includes(s))
assert.ok([...r1.db.values()].every(e => JSON.stringify(e).length < 65536), 'evento grande demais'); console.log('ROBÔ OK. Maior evento:', Math.max(...[...r1.db.values()].map(e => JSON.stringify(e).length)), 'Erros:', errs)
process.exit(0)
