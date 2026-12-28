// Ferramenta de quem verifica identidades. O CPF e o nascimento são usados na hora e descartados.
import * as C from './core.js'
import { relayNet, RELAYS } from './net.js'
import { ROBOT } from './config.js'
import { h, $, paint, toast, sheet, btn } from './ui.js'
const KEY = 'correio-elegante-verificador'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } }
let V = load(), net, sk, pk, reqs = new Map(), seals = new Map()
const save = () => localStorage.setItem(KEY, JSON.stringify(V))
function start() {
  sk = C.hexToBytes(V.sk); pk = C.getPublicKey(sk); net = relayNet(V.relays)
  net.subscribe({ kinds: [C.KIND], '#t': [C.VERIFIER_BOX], '#p': [pk] }, ev => { const r = C.fromPerson(ev, sk); if (r && !reqs.has(ev.id)) { reqs.set(ev.id, { ...r, id: ev.id }); draw() } })
  net.subscribe({ kinds: [C.KIND], authors: [pk] }, ev => { const s = C.readSeal(ev, [pk]); if (s && !(seals.get(s.pk)?.at > s.at)) { seals.set(s.pk, s); draw() } })
  draw()
}
let timer; const draw = () => { clearTimeout(timer); timer = setTimeout(home, 60) }
function home() {
  if (document.querySelector('dialog')) return
  const done = new Set(V.done), L = [...reqs.values()].filter(r => !done.has(r.id)).sort((a, b) => b.at - a.at)
  const asks = L.filter(r => r.type === 'pedido' && r.at > Date.now() / 1000 - 7200), rep = L.filter(r => r.type === 'denuncia').sort((a, b) => (b.cat === 'seguranca') - (a.cat === 'seguranca')), many = who => new Set([...reqs.values()].filter(r => r.type === 'denuncia' && r.who === who).map(r => r.pk)).size
  paint(h('main', null, h('h1', null, 'Verificador'), h('p', null, 'Passe este código a quem você vai verificar. A pessoa cola em Meu perfil > Verificação.'),
    h('textarea', { rows: 3, readOnly: true, value: pk, ariaLabel: 'Código do verificador', id: 'codigo' }), btn('Copiar código', () => navigator.clipboard.writeText(pk).then(() => toast('Código copiado'), () => document.getElementById('codigo').select()), 'leve'),
    h('h2', null, 'Pedidos'), asks.length ? asks.map(r => h('div', { className: 'pedido' }, h('strong', { className: 'num' }, r.code), btn('Conferir', () => check(r)))) : h('p', { className: 'quieto' }, 'Nenhum pedido agora. Cada pedido vale por 2 horas.'),
    h('h2', null, 'Denúncias'), rep.length ? rep.map(r => h('div', { className: 'pedido' }, r.cat && h('strong', null, 'Segurança: ver primeiro'), many(r.who) > 1 && h('p', null, `${many(r.who)} pessoas diferentes já denunciaram este perfil.`), h('p', null, r.text || 'Sem descrição'), h('small', null, `Denunciado: ${r.who.slice(0, 8)}. Denunciante: ${r.pk.slice(0, 8)}.`), !seals.get(r.who)?.revoked ? btn('Retirar o selo', () => revoke(r.who, r.id)) : h('p', { className: 'quieto' }, 'Selo já retirado.'), btn('Arquivar', () => { finish(r.id); home() }, 'leve'))) : h('p', { className: 'quieto' }, 'Nenhuma denúncia.'),
    h('p', { className: 'quieto' }, `Selos ativos: ${[...seals.values()].filter(s => !s.revoked).length}. Retirados: ${[...seals.values()].filter(s => s.revoked).length}.`),
    btn('Guardar cópia da chave', backup, 'leve')))
}
const finish = id => { V.done = [...V.done, id].slice(-500); save() }
async function check(r) {
  let p; try { const evs = (await net.query({ kinds: [C.KIND], authors: [r.pk], '#d': [C.APP] })).sort((a, b) => b.created_at - a.created_at); p = evs[0] && C.readProfile(evs[0]) } catch {}
  if (!p) return toast('O perfil desta pessoa não foi encontrado. Peça para ela publicar de novo.')
  const pics = []; try { for (const ev of await net.query(C.photoFilter(r.pk))) { const d = C.readPhoto(ev); if (d && p.photos.includes(C.photoHash(d)) && !pics.includes(d)) pics.push(d) } } catch {}
  const cpf = h('input', { inputMode: 'numeric', autocomplete: 'off' }), birth = h('input', { type: 'date' })
  const steps = ['O número na tela da pessoa é ' + r.code, 'O documento é original: conferi o QR Code no app oficial Vio (CNH) ou no app do emissor', 'O rosto ao vivo é o mesmo do documento; a pessoa virou a cabeça e sorriu quando pedi', pics.length ? 'O rosto ao vivo é o mesmo de todas as fotos abaixo' : 'O perfil está sem foto'].map(t => { const i = h('input', { type: 'checkbox' }); return [i, h('label', { className: 'liga' }, i, t)] })
  const d = sheet(h('h2', null, `${p.name}, ${p.age}`), pics.map((d, i) => h('img', { className: 'foto', src: d, alt: `Foto ${i + 1} do perfil` })), steps.map(s => s[1]),
    h('label', null, 'CPF do documento', cpf), h('label', null, 'Data de nascimento', birth), h('p', { className: 'quieto pequeno' }, 'Não fotografe o documento. O CPF e a data não são guardados nem enviados.'),
    btn('Dar o selo', async e => {
      const c = C.validCPF(cpf.value), a = birth.value ? C.ageOn(birth.value) : NaN
      if (steps.some(s => !s[0].checked)) return toast('Confira e marque todos os itens.')
      if (!c) return toast('Este CPF não é válido.')
      if (!(a >= 18)) return toast('Só é possível verificar maiores de 18 anos.')
      if (a !== p.age) return toast(`A idade do perfil (${p.age}) não bate com o documento (${a}).`)
      const mark = C.cpfMark(sk, c); e.target.disabled = true
      try {
        for (const ev of await net.query({ kinds: [C.KIND], authors: [pk], '#u': [mark] })) { const s = C.readSeal(ev, [pk]); if (s && !(seals.get(s.pk)?.at > s.at)) seals.set(s.pk, s) }
        const old = [...seals.values()].filter(s => s.mark === mark)
        if (old.some(s => s.revoked && s.pk !== r.pk || s.revoked && s.pk === r.pk)) { e.target.disabled = false; return toast('Esta pessoa já teve o selo retirado. Não verifique de novo.') }
        if (old.some(s => s.pk !== r.pk)) { e.target.disabled = false; return toast('Este documento já tem outro perfil verificado.') }
        const ev = C.sealEvent(sk, { pk: r.pk, age: a, photos: pics.map(C.photoHash), mark }); await net.publish(ev); seals.set(r.pk, C.readSeal(ev, [pk]))
        finish(r.id); d.close(); toast('Selo enviado'); setTimeout(home, 50)
      } catch { e.target.disabled = false; toast('O selo não saiu. Confira a internet e tente de novo.') } }),
    btn('Recusar', () => { finish(r.id); d.close(); setTimeout(home, 50) }, 'leve'))
}
async function revoke(who, id) {
  let s = seals.get(who)
  if (!s) { const p = (await net.query({ kinds: [C.KIND], authors: [who], '#d': [C.APP] }).catch(() => [])).map(C.readProfile).filter(Boolean).sort((a, b) => b.at - a.at)[0]; s = { age: 18, at: 0, mark: (p && C.readProof(p, ROBOT.key)?.mark) ?? who } }
  const ev = C.sealEvent(sk, { pk: who, age: s.age, mark: s.mark }, true)
  if (ev.created_at <= s.at) { await new Promise(r => setTimeout(r, 1100)); return revoke(who, id) }
  try { await net.publish(ev); seals.set(who, C.readSeal(ev, [pk])); finish(id); toast('Selo retirado'); home() } catch { toast('Não deu para retirar o selo. Tente de novo.') }
}
function backup() {
  const a = h('input', { type: 'password', autocomplete: 'new-password' }), d = sheet(h('h2', null, 'Guardar cópia da chave'), h('p', null, 'Quem tiver esta chave pode dar selos falsos em seu nome. Use uma senha forte e guarde longe do celular.'), h('label', null, 'Senha (12 letras ou mais)', a),
    btn('Baixar arquivo', () => { if (a.value.length < 12) return toast('Use pelo menos 12 letras.'); const u = URL.createObjectURL(new Blob([C.seal(V, a.value)])); h('a', { href: u, download: 'verificador-copia.json' }).click(); d.close() }), btn('Cancelar', () => d.close(), 'leve'))
}
function restore() {
  const f = h('input', { type: 'file' }), a = h('input', { type: 'password' }), d = sheet(h('h2', null, 'Recuperar chave'), h('label', null, 'Arquivo', f), h('label', null, 'Senha', a),
    btn('Recuperar', async () => { try { V = C.unseal(await f.files[0].text(), a.value); C.getPublicKey(C.hexToBytes(V.sk)); save(); d.close(); start() } catch { V = null; toast('Arquivo ou senha não conferem.') } }), btn('Cancelar', () => d.close(), 'leve'))
}
if (V?.sk) start(); else paint(h('main', null, h('h1', null, 'Verificador'), h('p', null, 'Esta página é para quem confere a identidade das pessoas, pessoalmente ou por vídeo. Você compara o rosto com o documento e assina um selo.'),
  h('p', null, 'Você vai ver dados pessoais. Não fotografe, não anote e não compartilhe.'), btn('Criar minha chave de verificador', () => { V = { sk: C.bytesToHex(C.generateSecretKey()), relays: load()?.relays ?? V?.relays ?? RELAYS, done: [] }; save(); start() }), btn('Recuperar chave', restore, 'leve')))
