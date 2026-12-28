// Robô de verificação do Correio Elegante (Cloudflare Workers, arquivo único, sem banco de dados).
// Quem confere documento e rosto é a Didit. O robô só pergunta "aprovou?" e assina um comprovante.
//
// Segredos (Settings > Variables and Secrets): DIDIT_API_KEY, WORKFLOW_ID e SEGREDO (texto longo e aleatório;
// se mudar, todos os comprovantes antigos perdem a validade). Variável: SITE (endereço do app).
const API = 'https://verification.didit.me/v3'
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const sha = async t => crypto.subtle.digest('SHA-256', enc.encode(t))
const HEX = /^[0-9a-f]{64}$/, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, FOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/

async function keys(env) {
  if (!env.SEGREDO || env.SEGREDO.length < 32) throw new Error('SEGREDO ausente ou curto (mínimo de 32 caracteres)')
  const seed = new Uint8Array(await sha('assinatura|' + env.SEGREDO)), der = new Uint8Array([0x30, 0x2e, 2, 1, 0, 0x30, 5, 6, 3, 0x2b, 0x65, 0x70, 4, 0x22, 4, 0x20, ...seed])
  const sk = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, true, ['sign']), { x } = await crypto.subtle.exportKey('jwk', sk)
  return { sk, pub: hex(Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))) }
}
export function cpfOf(v) {
  const c = String(v ?? '').replace(/\D/g, ''); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return ''
  for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += c[i] * (n + 1 - i); if ((t * 10 % 11) % 10 !== +c[n]) return '' }
  return c
}
export function ageOn(birth, d = new Date()) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(birth ?? ''); if (!m) return NaN
  const [y, mo, da] = m.slice(1).map(Number); return d.getUTCFullYear() - y - (d.getUTCMonth() + 1 < mo || (d.getUTCMonth() + 1 === mo && d.getUTCDate() < da) ? 1 : 0)
}
// Mesmo CPF, mesma marca. Sem o SEGREDO, ninguém volta da marca para o CPF.
async function mark(env, doc) {
  const cpf = cpfOf(doc.personal_number) || cpfOf(doc.document_number), id = cpf ? 'cpf|' + cpf : `doc|${doc.issuing_state}|${doc.document_number}`
  const k = await crypto.subtle.importKey('raw', enc.encode('marca|' + env.SEGREDO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(id)))
}
const didit = (env, path, o = {}) => fetch((env.DIDIT_URL ?? API) + path, { ...o, headers: { 'x-api-key': env.DIDIT_API_KEY, ...o.headers }, signal: AbortSignal.timeout(20000) })

async function samePerson(env, ref, photo) {
  const f = new FormData(); f.set('user_image', new Blob([Uint8Array.from(atob(photo.split(',')[1]), c => c.charCodeAt(0))], { type: 'image/jpeg' }), 'foto.jpg'); f.set('ref_image', ref, 'ref.jpg')
  f.set('face_match_score_decline_threshold', '50'); f.set('save_api_request', 'false')
  const r = await didit(env, '/face-match/', { method: 'POST', body: f }); if (!r.ok) throw new Error('comparação de foto: ' + r.status)
  return (await r.json()).face_match?.status === 'Approved'
}
async function result(env, { id, photos }) {
  const r = await didit(env, `/session/${id}/decision/`); if (r.status === 404) return { status: 'Expired' }
  if (!r.ok) throw new Error('consulta: ' + r.status)
  const d = await r.json(); if (d.status !== 'Approved' || photos === undefined) return { status: d.status }
  const doc = d.id_verifications?.[0], live = d.liveness_checks?.[0], face = d.face_matches?.[0], pk = d.vendor_data
  // "Aprovado" só vale se o fluxo realmente conferiu as três coisas.
  if (doc?.status !== 'Approved' || live?.status !== 'Approved' || face?.status !== 'Approved' || !HEX.test(pk ?? '')) return { status: 'Declined' }
  const age = ageOn(doc.date_of_birth); if (!(age >= 18)) return { status: Number.isNaN(age) ? 'Declined' : 'Menor' }
  const ok = []
  if (photos.length) {
    const url = live.reference_image ?? doc.portrait_image, ref = url && await fetch(url); if (!ref?.ok) throw new Error('foto de referência')
    const blob = await ref.blob(); for (const p of photos) if (await samePerson(env, blob, p)) ok.push(hex(await sha(p)))
  }
  const t = JSON.stringify({ v: 1, pk, age, mark: await mark(env, doc), photos: ok, at: Math.floor(Date.now() / 1000) }), { sk } = await keys(env)
  return { status: 'Approved', proof: { t, s: hex(await crypto.subtle.sign('Ed25519', sk, enc.encode(t))) } }
}
async function handle(req, env) {
  const path = new URL(req.url).pathname
  if (req.method === 'GET' && path === '/chave') return { chave: (await keys(env)).pub }
  if (req.method !== 'POST') return null
  if (Number(req.headers.get('content-length') ?? 0) > 5e5) return null
  const b = await req.json().catch(() => ({}))
  if (path === '/iniciar') {
    if (!HEX.test(b.pk ?? '')) return null
    const r = await didit(env, '/session/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workflow_id: env.WORKFLOW_ID, vendor_data: b.pk, callback: env.SITE, language: 'pt-BR', session_expiration_time: 86400 }) })
    if (!r.ok) throw new Error('início: ' + r.status)
    const s = await r.json(); return { id: s.session_id, url: s.url }
  }
  if (!UUID.test(b.id ?? '')) return null
  if (path === '/resultado') { if (b.photos !== undefined && (!Array.isArray(b.photos) || b.photos.length > 6 || b.photos.some(p => typeof p !== 'string' || p.length > 60000 || !FOTO.test(p)))) return null; return result(env, b) }
  if (path === '/apagar') { const r = await didit(env, `/session/${b.id}/delete/`, { method: 'DELETE' }); return { apagado: r.ok || r.status === 404 } }
  return null
}
export default {
  async fetch(req, env) {
    const h = { 'access-control-allow-origin': new URL(env.SITE).origin, 'access-control-allow-headers': 'content-type', 'content-type': 'application/json', 'cache-control': 'no-store' }
    if (req.method === 'OPTIONS') return new Response(null, { headers: h })
    try { const out = await handle(req, env); return new Response(JSON.stringify(out ?? { erro: 'pedido inválido' }), { status: out ? 200 : 400, headers: h }) }
    catch (e) { console.error(e.message); return new Response('{"erro":"falhou"}', { status: 502, headers: h }) }     // nunca registra dados pessoais
  },
}
