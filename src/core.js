// Núcleo: perguntas, filtros, ordenação e protocolo. Não toca na tela nem na rede.
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import * as nip44 from 'nostr-tools/nip44'
import { getPow } from 'nostr-tools/nip13'
import { ed25519 } from '@noble/curves/ed25519.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { scrypt } from '@noble/hashes/scrypt.js'
import { bytesToHex, hexToBytes, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js'
export { generateSecretKey, getPublicKey, bytesToHex, hexToBytes }

export const APP = 'correio-elegante-v1'
export const KIND = 30078            // evento "de aplicativo" do Nostr (NIP-78)
export const POW_BITS = 14           // custo de criar perfil: encarece robôs em massa
export const PER_DAY = 7
export const MAX_TALKS = 5
const DAY = 86400
const now = () => Math.floor(Date.now() / 1000)

export const GENDERS = { m: 'Mulher', h: 'Homem', nb: 'Não binária' }
// Quem começa a conversa. Entre mulher e homem, quem decide é ela. Nos outros pares, os dois por igual.
// Cada mulher escolhe: "eu começo" (padrão) ou "pode me escrever primeiro" (open), e então qualquer um começa.
export const lead = (me, p) => {
  if (me.gender === 'm' && p.gender === 'h') return me.open ? 'ambos' : 'eu'
  if (me.gender === 'h' && p.gender === 'm') return p.open ? 'ambos' : 'outro'
  return 'ambos'
}
export const PROMPTS = {
  domingo: 'Um domingo bom tem',
  horas: 'Falo por horas sobre',
  ganha: 'Me ganha quem',
}
export const QUESTIONS = [
  { id: 'busca', t: 'O que você procura agora?', s: 'O que procura', o: ['Namoro sério', 'Ver no que dá', 'Algo leve', 'Amizade primeiro'] },
  { id: 'relacao', t: 'Que tipo de relação combina com você?', s: 'Tipo de relação', o: ['Monogâmica', 'Aberta', 'A combinar'] },
  { id: 'filhos', t: 'E filhos?', s: 'Filhos', o: ['Quero ter', 'Não quero', 'Já tenho, quero mais', 'Já tenho, não quero mais', 'Ainda não sei'] },
  { id: 'cigarro', t: 'Você fuma?', s: 'Cigarro', o: ['Não', 'De vez em quando', 'Sim'] },
  { id: 'bebida', t: 'Você bebe?', s: 'Bebida', o: ['Não', 'Socialmente', 'Com frequência'] },
  { id: 'ritmo', t: 'Seu fim de semana é mais…', s: 'Fim de semana', o: ['Em casa', 'Meio a meio', 'Na rua'] },
  { id: 'conflito', t: 'Quando dá briga, você…', s: 'Na hora da briga', o: ['Conversa na hora', 'Precisa de um tempo', 'Prefere evitar'] },
  { id: 'tempo', t: 'Quanto tempo junto é bom?', s: 'Tempo junto', o: ['Quase todo dia', 'Algumas vezes na semana', 'Mais no fim de semana'] },
  { id: 'dinheiro', t: 'Com dinheiro, você…', s: 'Dinheiro', o: ['Guarda', 'Equilibra', 'Vive o hoje'] },
  { id: 'bichos', t: 'Bichos em casa?', s: 'Bichos', o: ['Amo', 'Tanto faz', 'Prefiro sem'] },
]
// Banco da entrevista. Situações do dia a dia; nada de saúde, religião ou política, porque a resposta pode ficar pública.
// A ordem e as opções definem as entradas da rede neural: acrescente só no fim e mude MODEL_V.
export const BANK = [
  { id: 'atraso', t: 'O par atrasou 30 minutos e avisou em cima da hora. Você…', s: 'Com atraso', o: ['Nem liga', 'Fala na boa', 'Fica chateado'] },
  { id: 'viagem', t: 'Viagem de quatro dias. Como você vai?', s: 'Viagem', o: ['Tudo planejado', 'Só o básico', 'Decide lá'] },
  { id: 'mensagem', t: 'Mensagens durante o dia:', s: 'Mensagens', o: ['Várias', 'Uma ou outra', 'Só para combinar'] },
  { id: 'diaRuim', t: 'Depois de um dia ruim, o que ajuda mais?', s: 'Dia ruim', o: ['Conversar', 'Colo em silêncio', 'Ficar um pouco só'] },
  { id: 'carinho', t: 'Como você mais demonstra carinho?', s: 'Carinho', o: ['Palavras', 'Toque', 'Fazendo algo pela pessoa', 'Tempo junto'] },
  { id: 'festa', t: 'Festa onde você só conhece uma pessoa:', s: 'Em festa', o: ['Faz amigos', 'Fica com quem conhece', 'Prefere não ir'] },
  { id: 'decisao', t: 'Decisão importante: você vai mais por…', s: 'Decisões', o: ['Razão', 'Intuição', 'Conselho de gente próxima'] },
  { id: 'novo', t: 'No restaurante, você pede…', s: 'No restaurante', o: ['O de sempre', 'Algo novo'] },
  { id: 'humor', t: 'Seu humor é mais…', s: 'Humor', o: ['Bobo', 'Irônico', 'Seco', 'Mais sério'] },
  { id: 'casa', t: 'Louça na pia à noite:', s: 'Casa', o: ['Lava antes de dormir', 'Amanhã resolve'] },
  { id: 'horario', t: 'Você funciona melhor…', s: 'Horário', o: ['De manhã', 'De noite'] },
  { id: 'trabalho', t: 'Trabalho, hoje, na sua vida:', s: 'Trabalho', o: ['É prioridade', 'Divide espaço', 'Paga as contas'] },
  { id: 'familia', t: 'Família no fim de semana:', s: 'Família', o: ['Sempre que dá', 'De vez em quando', 'Raramente'] },
  { id: 'corpo', t: 'Atividade física:', s: 'Atividade física', o: ['Faz parte da rotina', 'Vai e volta', 'Não é comigo'] },
  { id: 'lugar', t: 'Mudaria de cidade por um relacionamento?', s: 'Mudar de cidade', o: ['Mudaria', 'Dependeria', 'Não mudaria'] },
  { id: 'cultura', t: 'Noite livre em casa:', s: 'Noite livre', o: ['Filme ou série', 'Livro', 'Jogo', 'Música'] },
  { id: 'desculpa', t: 'Depois de uma discussão, quem procura primeiro?', s: 'Depois da briga', o: ['Eu, logo', 'Eu, depois de um tempo', 'Espero a pessoa'] },
  { id: 'surpresa', t: 'Surpresa no meio da semana:', s: 'Surpresas', o: ['Adoro', 'Prefiro combinar antes'] },
  { id: 'espaco', t: 'Morando junto, ter um tempo só seu é…', s: 'Tempo só seu', o: ['Essencial', 'Bom às vezes', 'Pouco importante'] },
  { id: 'futuro', t: 'Daqui a cinco anos, você se vê…', s: 'Em cinco anos', o: ['Com raízes num lugar', 'Rodando o mundo', 'Ainda descobrindo'] },
]
export const ALL = [...QUESTIONS, ...BANK]

// ---------- Região (geohash de 4 letras: um quadro de ~39 x 20 km) ----------
const B32 = '0123456789bcdefghjkmnpqrstuvwxyz'
export function geohash(lat, lon, n = 4) {
  let a = [-90, 90], o = [-180, 180], even = true, bit = 0, ch = 0, s = ''
  while (s.length < n) {
    const r = even ? o : a, v = even ? lon : lat, mid = (r[0] + r[1]) / 2
    ch = ch * 2 + (v >= mid ? 1 : 0)
    r[v >= mid ? 0 : 1] = mid
    even = !even
    if (++bit === 5) { s += B32[ch]; bit = ch = 0 }
  }
  return s
}
// 5 x 5 quadros em volta: cerca de 80 km para leste/oeste e 40 km para norte/sul
export function around(lat, lon) {
  const out = new Set()
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++)
    out.add(geohash(Math.max(-89, Math.min(89, lat + y * 180 / 1024)), lon + x * 360 / 1024))
  return [...out]
}

// ---------- Perfil público ----------
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
export const PHOTO_MAX = 60000, MAX_PHOTOS = 6      // os mensageiros costumam recusar eventos acima de 64 KB
export const isPhoto = v => typeof v === 'string' && v.length <= PHOTO_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)

// Tudo que vem da rede é tratado como não confiável.
export function cleanProfile(p) {
  if (!p || typeof p !== 'object') return null
  const age = Number(p.age), g = p.gender
  const seek = Array.isArray(p.seek) ? p.seek.filter(x => Object.hasOwn(GENDERS, x)) : []
  const range = Array.isArray(p.range) ? p.range.map(Number) : []
  if (!str(p.name, 30) || !Number.isInteger(age) || age < 18 || age > 110) return null
  if (typeof g !== 'string' || !Object.hasOwn(GENDERS, g) || !seek.length || range.length !== 2 || range.some(n => !Number.isFinite(n))) return null
  const answers = {}, prompts = {}
  for (const q of ALL) { const a = p.answers?.[q.id]; if (Number.isInteger(a) && q.o[a]) answers[q.id] = a }
  for (const k in PROMPTS) { const t = str(p.prompts?.[k], 160); if (t) prompts[k] = t }
  return { name: str(p.name, 30), age, gender: g, seek: [...new Set(seek)], range: [Math.max(18, range[0]), Math.max(18, range[1])],
    open: g === 'm' && p.open === true, city: str(p.city, 40), answers, prompts,
    photos: Array.isArray(p.photos) ? [...new Set(p.photos.filter(x => /^[0-9a-f]{64}$/.test(x)))].slice(0, MAX_PHOTOS) : [],
    ...(typeof p.proof?.t === 'string' && p.proof.t.length < 1000 && /^[0-9a-f]{128}$/.test(p.proof.s) ? { proof: { t: p.proof.t, s: p.proof.s } } : {}) }
}
// Cada foto é um evento separado. O perfil leva só o resumo criptográfico delas, então ninguém troca uma foto sem o perfil notar.
export const photoTag = i => APP + '-foto-' + i
export function photoEvent(sk, i, data) {
  const t = now(); return finalizeEvent({ kind: KIND, created_at: t, content: data, tags: [['d', photoTag(i)], ['expiration', String(t + 30 * DAY)]] }, sk)
}
export const photoFilter = pk => ({ kinds: [KIND], authors: [pk], '#d': [...Array(MAX_PHOTOS)].map((_, i) => photoTag(i)) })
export const readPhoto = ev => (isPhoto(ev.content) && verifyEvent(ev) ? ev.content : '')

export function profileTemplate(profile, geo, pubkey) {
  const t = now()
  return { pubkey, kind: KIND, created_at: t, content: JSON.stringify(cleanProfile(profile)),
    tags: [['d', APP], ['t', APP], ['g', geo], ['expiration', String(t + 30 * DAY)]] }
}
// Prova de trabalho em fatias, para não travar a tela do celular.
export async function mine(tpl, bits, onTick) {
  const ev = { ...tpl, tags: [...tpl.tags, ['nonce', '0', String(bits)]] }
  const tag = ev.tags.at(-1)
  for (let n = 1; ; n++) {
    tag[1] = String(n)
    const id = bytesToHex(sha256(utf8ToBytes(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))))
    if (getPow(id) >= bits) return ev
    if (n % 400 === 0) { onTick?.(n); await new Promise(r => setTimeout(r)) }
  }
}
export const sign = (tpl, sk) => finalizeEvent(tpl, sk)

// Perfil recolhido (pausado ou apagado): vale mais do que uma cópia antiga em outro mensageiro.
export const blankEvent = (sk, geo) => finalizeEvent({ kind: KIND, created_at: now(), content: '', tags: [['d', APP], ['t', APP], ['g', geo]] }, sk)
export const isBlank = ev => ev.kind === KIND && ev.content === '' && ev.tags.some(t => t[0] === 'd' && t[1] === APP) && verifyEvent(ev)
export function readProfile(ev) {
  try {
    if (ev.kind !== KIND || !verifyEvent(ev) || getPow(ev.id) < POW_BITS) return null
    if (!ev.tags.some(t => t[0] === 'd' && t[1] === APP)) return null
    if (ev.created_at < now() - 30 * DAY || ev.created_at > now() + 600) return null
    const p = cleanProfile(JSON.parse(ev.content))
    return p && { ...p, pk: ev.pubkey, at: ev.created_at }
  } catch { return null }
}

// ---------- Quem aparece, e em que ordem ----------
export const suits = (me, p) =>
  me.seek.includes(p.gender) && p.seek.includes(me.gender) &&
  p.age >= me.range[0] && p.age <= me.range[1] && me.age >= p.range[0] && me.age <= p.range[1]

// wants: { idPergunta: { ok: [índices aceitos], must: bool } }. Fica só no celular.
export function compare(wants, p) {
  const met = [], unmet = [], unknown = []
  let blocked = false
  for (const q of QUESTIONS) {
    const w = wants[q.id]
    if (!w?.ok?.length) continue
    const a = p.answers[q.id]
    if (a === undefined) { unknown.push(q.id); if (w.must) blocked = true }
    else if (w.ok.includes(a)) met.push(q.id)
    else { unmet.push(q.id); if (w.must) blocked = true }
  }
  const total = met.length + unmet.length + unknown.length
  return { met, unmet, unknown, total, blocked, rate: total ? met.length / total : 0.5 }
}
const daily = (pk, day) => parseInt(bytesToHex(sha256(utf8ToBytes(pk + day))).slice(0, 8), 16)

// Melhores do dia + 1 surpresa. Popularidade não entra na conta, de propósito.
export function eligible(me, wants, people, skip, day) {
  return people.filter(p => !skip.has(p.pk) && suits(me, p)).map(p => ({ p, c: compare(wants, p), r: daily(p.pk, day) })).filter(x => !x.c.blocked)
}
export function pickToday(me, wants, people, skip, day, n = PER_DAY) {
  const ok = people.filter(p => !skip.has(p.pk) && suits(me, p))
    .map(p => ({ p, c: compare(wants, p), r: daily(p.pk, day) })).filter(x => !x.c.blocked)
  ok.sort((a, b) => b.c.rate - a.c.rate || a.r - b.r)
  if (ok.length <= n) return ok.map(x => x.p)
  const best = ok.slice(0, n - 1), rest = ok.slice(n - 1).sort((a, b) => a.r - b.r)
  return [...best, rest[0]].map(x => x.p)
}

// ---------- Bilhetes: só o par consegue calcular o endereço ----------
const label = (ck, s) => bytesToHex(hmac(sha256, ck, utf8ToBytes(APP + '|' + s)))
export const pairKey = (sk, otherPk) => nip44.getConversationKey(sk, otherPk)
export const likeTag = (ck, fromPk) => label(ck, 'bilhete|' + fromPk)
export const chatTag = ck => label(ck, 'conversa')

export function likeEvent(sk, otherPk) {
  const ck = pairKey(sk, otherPk), me = getPublicKey(sk), t = now()
  return finalizeEvent({ kind: KIND, created_at: t, content: nip44.encrypt(JSON.stringify({ f: me }), ck),
    tags: [['d', likeTag(ck, me)], ['expiration', String(t + 60 * DAY)]] }, generateSecretKey())
}
export function readLike(ev, ck, fromPk) {
  try { return verifyEvent(ev) && JSON.parse(nip44.decrypt(ev.content, ck)).f === fromPk } catch { return false }
}
// msg: { k: 'texto'|'foto'|'fim'|'olhar'|'par'|'encontro', x: string }
export function chatEvent(sk, otherPk, msg) {
  const ck = pairKey(sk, otherPk), t = now()
  return finalizeEvent({ kind: KIND, created_at: t, content: nip44.encrypt(JSON.stringify({ f: getPublicKey(sk), at: Date.now(), ...msg }), ck),
    tags: [['d', bytesToHex(randomBytes(16))], ['t', chatTag(ck)], ['expiration', String(t + 60 * DAY)]] }, generateSecretKey())
}
export function readChat(ev, ck, a, b) {
  try {
    if (!verifyEvent(ev)) return null
    const m = JSON.parse(nip44.decrypt(ev.content, ck))
    if ((m.f !== a && m.f !== b) || !['texto', 'foto', 'fim', 'olhar', 'par', 'encontro', 'convite', 'resposta'].includes(m.k) || !Number.isFinite(m.at)) return null
    if (m.k === 'foto' && !isPhoto(m.x)) return null
    return { id: ev.id, f: m.f, k: m.k, at: Math.min(m.at, Date.now()), x: m.k === 'foto' ? m.x : str(m.x, 1000) }
  } catch { return null }
}

// ---------- Cópia de segurança com senha ----------
const derive = (pw, salt) => scrypt(utf8ToBytes(pw.normalize('NFKC')), salt, { N: 2 ** 15, r: 8, p: 1, dkLen: 32 })
export function seal(obj, pw) {
  const salt = randomBytes(16)
  return JSON.stringify({ app: APP, salt: bytesToHex(salt), box: nip44.encrypt(JSON.stringify(obj), derive(pw, salt)) })
}
export function unseal(text, pw) {
  const f = JSON.parse(text)
  if (f.app !== APP) throw new Error('arquivo')
  return JSON.parse(nip44.decrypt(f.box, derive(pw, hexToBytes(f.salt))))
}

// ---------- Verificação de identidade ----------
// Um verificador confere rosto + documento e assina um selo. O documento e o CPF nunca entram na rede.
export const SEAL = APP + '-selo|'
export const VERIFIER_BOX = APP + '-verificador'
export const photoHash = p => (p ? bytesToHex(sha256(utf8ToBytes(p))) : '')
const YEAR = 365.25 * DAY
export function validCPF(s) {
  const c = s.replace(/\D/g, ''); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return ''
  for (const n of [9, 10]) { let t = 0; for (let i = 0; i < n; i++) t += c[i] * (n + 1 - i); if ((t * 10 % 11) % 10 !== +c[n]) return '' }
  return c
}
export function ageOn(birth, d = new Date()) { const [y, m, dd] = birth.split('-').map(Number); return d.getFullYear() - y - (d.getMonth() + 1 < m || (d.getMonth() + 1 === m && d.getDate() < dd) ? 1 : 0) }
// Marca única por CPF, calculada com o segredo do verificador: impede segunda conta sem revelar o CPF.
export const cpfMark = (vsk, cpf) => bytesToHex(hmac(sha256, hmac(sha256, vsk, utf8ToBytes('cpf')), utf8ToBytes(cpf)))
export function sealEvent(vsk, { pk, age, photos = [], mark }, revoked = false) {
  const t = now()
  return finalizeEvent({ kind: KIND, created_at: t, content: JSON.stringify({ pk, age, photos, revoked }),
    tags: [['d', SEAL + pk], ['u', mark], ['expiration', String(Math.floor(t + YEAR))]] }, vsk)
}
export function readSeal(ev, verifiers) {
  try {
    if (!verifiers.includes(ev.pubkey) || !verifyEvent(ev) || ev.created_at < now() - YEAR || ev.created_at > now() + 600) return null
    const c = JSON.parse(ev.content); if (!ev.tags.some(t => t[0] === 'd' && t[1] === SEAL + c.pk)) return null
    return { pk: c.pk, age: c.age, photos: Array.isArray(c.photos) ? c.photos : [], revoked: !!c.revoked, at: ev.created_at, by: ev.pubkey, mark: ev.tags.find(t => t[0] === 'u')?.[1] }
  } catch { return null }
}
// Comprovante do robô: viaja dentro do perfil e qualquer celular confere a assinatura sozinho.
export function readProof(p, key) {
  try {
    if (!p.proof || !key || !ed25519.verify(hexToBytes(p.proof.s), utf8ToBytes(p.proof.t), hexToBytes(key))) return null
    const a = JSON.parse(p.proof.t); return a.v === 1 && a.pk === p.pk && a.age >= 18 && a.at > now() - YEAR && a.at < now() + 600 ? a : null
  } catch { return null }
}
// Devolve o perfil se há comprovante ou selo válido. Foto não conferida é retirada; idade que não bate, reprova.
export function withSeal(p, seals, key) {
  const a = readProof(p, key); if (seals.some(s => s.revoked && (s.pk === p.pk || (a && s.mark === a.mark)))) return null
  const by = new Map(); for (const s of seals) if (s.pk === p.pk && !(by.get(s.by)?.at >= s.at)) by.set(s.by, s)
  const s = [...(a ? [{ ...a, by: 'robo' }] : []), ...by.values()].find(s => s.age >= 18 && p.age >= s.age && p.age <= s.age + 1 + Math.floor((now() - s.at) / YEAR)); if (!s) return null
  return { ...p, by: s.by, mark: s.mark, sealAt: s.at, photos: p.photos.filter(x => s.photos.includes(x)) }
}
// Uma pessoa, um perfil: com o mesmo documento, fica só a verificação mais recente.
export function oneEach(list) { const m = new Map(); for (const p of list) if (!(m.get(p.mark)?.sealAt >= p.sealAt)) m.set(p.mark, p); return [...m.values()] }
// Recado cifrado para o verificador: pedido de verificação ou denúncia. Nunca leva imagem de documento.
export function toVerifier(sk, vpk, obj) {
  const t = now(), eph = generateSecretKey(), inner = finalizeEvent({ kind: KIND, created_at: t, content: JSON.stringify(obj), tags: [['p', vpk]] }, sk)
  return finalizeEvent({ kind: KIND, created_at: t, content: nip44.encrypt(JSON.stringify(inner), nip44.getConversationKey(eph, vpk)),
    tags: [['d', bytesToHex(randomBytes(16))], ['t', VERIFIER_BOX], ['p', vpk], ['expiration', String(t + (obj.type === 'pedido' ? 2 * 3600 : 60 * DAY))]] }, eph)
}
export function fromPerson(ev, vsk) {
  try {
    const i = JSON.parse(nip44.decrypt(ev.content, nip44.getConversationKey(vsk, ev.pubkey)))
    if (!verifyEvent(i) || !i.tags.some(t => t[0] === 'p' && t[1] === getPublicKey(vsk))) return null
    const o = JSON.parse(i.content); if (!['pedido', 'denuncia'].includes(o.type)) return null
    return { type: o.type, code: str(o.code, 6), who: str(o.who, 64), text: str(o.text, 1000), cat: o.cat === 'seguranca' ? 'seguranca' : '', pk: i.pubkey, at: i.created_at }
  } catch { return null }
}

// ---------- Modelo coletivo ----------
const MODEL_TAG = APP + '-modelo-m1'
export const modelFilter = { kinds: [KIND], '#t': [MODEL_TAG], limit: 200 }
export async function modelEvent(packed) {
  const sk = generateSecretKey(), t = now()
  return finalizeEvent(await mine({ pubkey: getPublicKey(sk), kind: KIND, created_at: t, content: JSON.stringify(packed), tags: [['d', bytesToHex(randomBytes(16))], ['t', MODEL_TAG], ['expiration', String(t + 21 * DAY)]] }, POW_BITS), sk)
}
export function readModel(ev) { try { return verifyEvent(ev) && getPow(ev.id) >= POW_BITS && ev.created_at > now() - 21 * DAY && ev.content.length < 30000 ? JSON.parse(ev.content) : null } catch { return null } }
