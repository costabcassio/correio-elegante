import test from 'node:test'; import assert from 'node:assert/strict'
import * as C from '../src/core.js'
const base = { name: 'Ana', age: 30, gender: 'm', seek: ['h'], range: [25, 40], city: 'X', answers: { cigarro: 0 }, prompts: { domingo: 'sol' }, photos: [] }
const him = { ...base, name: 'Zé', gender: 'h', seek: ['m'] }
const K = () => { const sk = C.generateSecretKey(); return { sk, pk: C.getPublicKey(sk) } }
test('geohash confere com o valor de referência', () => { assert.equal(C.geohash(57.64911, 10.40744, 6), 'u4pruy'); assert.equal(C.around(-22.91, -43.2).length, 25) })
test('perfil: ida e volta, e recusa menor, robô sem custo e adulteração', async () => {
  const a = K(), ev = C.sign(await C.mine(C.profileTemplate(base, '75cm', a.pk), C.POW_BITS), a.sk)
  assert.equal(C.readProfile(ev).name, 'Ana')
  assert.equal(C.readProfile(JSON.parse(JSON.stringify(ev).replace('Ana', 'Eva'))), null)
  assert.equal(C.cleanProfile({ ...base, age: 17 }), null)
  assert.equal(C.cleanProfile({ ...base, gender: 'constructor' }), null)
  assert.deepEqual(C.cleanProfile({ ...base, photos: ['https://espiao/x.jpg', 'a'.repeat(64), 'a'.repeat(64)] }).photos, ['a'.repeat(64)])
  assert.equal(C.isPhoto('https://espiao/x.jpg'), false)
})
test('filtro é dos dois lados', () => {
  assert.ok(C.suits(base, him)); assert.ok(!C.suits(base, { ...him, seek: ['h'] })); assert.ok(!C.suits(base, { ...him, range: [35, 50] }))
})
test('indispensável elimina; o resto só ordena; no máximo 7', () => {
  const ppl = [...Array(20)].map((_, i) => ({ ...him, pk: 'p' + i, answers: { cigarro: i % 2 ? 2 : 0 } }))
  const must = C.pickToday(base, { cigarro: { ok: [0], must: true } }, ppl, new Set(), 'd')
  assert.equal(must.length, 7); assert.ok(must.every(p => p.answers.cigarro === 0))
  assert.equal(C.pickToday(base, { cigarro: { ok: [0], must: false } }, ppl.slice(0, 5), new Set(['p0']), 'd').length, 4)
})
test('bilhete e conversa: o par lê, terceiros não, e o remetente não aparece', () => {
  const a = K(), b = K(), x = K(), ck = C.pairKey(a.sk, b.pk)
  assert.deepEqual(ck, C.pairKey(b.sk, a.pk))
  const l = C.likeEvent(a.sk, b.pk)
  assert.ok(C.readLike(l, C.pairKey(b.sk, a.pk), a.pk)); assert.ok(!C.readLike(l, C.pairKey(x.sk, a.pk), a.pk))
  const m = C.chatEvent(a.sk, b.pk, { k: 'texto', x: 'oi' })
  assert.equal(C.readChat(m, ck, a.pk, b.pk).x, 'oi'); assert.equal(C.readChat(m, C.pairKey(x.sk, a.pk), a.pk, x.pk), null)
  for (const e of [l, m]) { const s = JSON.stringify(e); assert.ok(!s.includes(a.pk) && !s.includes(b.pk)) }
})
test('cópia de segurança só abre com a senha', () => {
  const s = C.seal({ a: 1 }, 'senha-comprida'); assert.deepEqual(C.unseal(s, 'senha-comprida'), { a: 1 }); assert.throws(() => C.unseal(s, 'outra-senha'))
})

test('selo: exige verificador aceito, idade que bate e foto igual; retirada vale', () => {
  const v = K(), falso = K(), a = K(), foto = 'data:image/jpeg;base64,AAAA', F = C.photoHash(foto), p = { ...base, pk: a.pk, photos: [F] }
  const mk = (k, x = {}, r) => C.readSeal(C.sealEvent(k.sk, { pk: a.pk, age: 30, photos: [F], mark: 'm', ...x }, r), [v.pk])
  assert.equal(mk(falso), null)
  assert.equal(C.withSeal(p, [mk(v)]).photos[0], F); assert.equal(C.withSeal(p, []), null)
  assert.deepEqual(C.withSeal({ ...p, photos: ['b'.repeat(64), F] }, [mk(v)]).photos, [F])
  assert.equal(C.withSeal({ ...p, age: 25 }, [mk(v)]), null); assert.equal(C.withSeal({ ...p, pk: v.pk }, [mk(v)]), null)
  assert.equal(C.withSeal(p, [{ ...mk(v, {}, true), at: mk(v).at + 1 }]), null)
})
test('CPF, idade e marca única', () => {
  assert.ok(C.validCPF('529.982.247-25')); assert.ok(!C.validCPF('529.982.247-24')); assert.ok(!C.validCPF('111.111.111-11'))
  assert.equal(C.ageOn('2008-12-25', new Date(2026, 11, 24)), 17); assert.equal(C.ageOn('2008-12-24', new Date(2026, 11, 24)), 18)
  const v = K(), w = K(); assert.equal(C.cpfMark(v.sk, '1'), C.cpfMark(v.sk, '1')); assert.notEqual(C.cpfMark(v.sk, '1'), C.cpfMark(w.sk, '1'))
})
test('recado ao verificador: só ele lê, e a identidade é provada', () => {
  const a = K(), v = K(), x = K(), e = C.toVerifier(a.sk, v.pk, { type: 'pedido', code: '123456' })
  assert.equal(C.fromPerson(e, v.sk).pk, a.pk); assert.equal(C.fromPerson(e, x.sk), null); assert.ok(!JSON.stringify(e).includes(a.pk))
})

test('quem começa: ela decide; nos outros pares, qualquer um', () => {
  const m = { gender: 'm' }, mo = { gender: 'm', open: true }, h = { gender: 'h' }
  assert.deepEqual([C.lead(m, h), C.lead(h, m), C.lead(mo, h), C.lead(h, mo), C.lead(m, m), C.lead(h, h)], ['eu', 'outro', 'ambos', 'ambos', 'ambos', 'ambos'])
  assert.equal(C.cleanProfile({ ...base, open: true }).open, true); assert.equal(C.cleanProfile(base).open, false); assert.equal(C.cleanProfile({ ...him, open: true }).open, false)
})
