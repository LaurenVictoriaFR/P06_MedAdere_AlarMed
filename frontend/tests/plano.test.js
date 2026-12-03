import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validarItem, formularioVazio, linhaPosologia, linhaDuracao, textoLembretes,
  planoVazio, comItemAdicionado, comItemRemovido, comItemReinserido, semAlteracao,
  temAlteracaoPendente, podeRevisar, confirmarPlano, compararAlteracao, normalizarItem,
  comItemAtualizado, itemAlterado, formularioAlterado, formularioDoItem,
} from '../js/dominio/plano.js';
import { dosesDoDia, todosOsItens, encontrarDose } from '../js/dominio/doses.js';
import { em, item, planoConfirmado } from './ajuda.js';

const HOJE = '2026-10-17';
const completo = () => ({ ...formularioVazio(), nome: 'Losartana', concentracao: '50 mg', horarios: ['08:00'] });

test('RF002 CA02: item completo é válido', () => {
  assert.equal(validarItem(completo(), HOJE).valido, true);
});

test('RF002 CA02: cada campo obrigatório faltando, isolado', () => {
  const casos = [
    ['nome', { nome: '   ' }],
    ['concentracao', { concentracao: '' }],
    ['horarios', { horarios: [] }],
    ['duracao', { duracao: null }],
  ];
  for (const [campo, mudanca] of casos) {
    const { valido, erros } = validarItem({ ...completo(), ...mudanca }, HOJE);
    assert.equal(valido, false, campo);
    assert.deepEqual(Object.keys(erros), [campo], `só ${campo} deveria falhar`);
  }
});

test('Q03: período "até uma data" exige data válida e não passada', () => {
  assert.ok(validarItem({ ...completo(), duracao: { tipo: 'ate', fim: '' } }, HOJE).erros.duracao);
  assert.ok(validarItem({ ...completo(), duracao: { tipo: 'ate', fim: '2026-10-16' } }, HOJE).erros.duracao);
  assert.ok(validarItem({ ...completo(), duracao: { tipo: 'ate', fim: '2026-02-30' } }, HOJE).erros.duracao);
  assert.equal(validarItem({ ...completo(), duracao: { tipo: 'ate', fim: HOJE } }, HOJE).valido, true);
});

test('horário fora do formato é recusado', () => {
  assert.ok(validarItem({ ...completo(), horarios: ['25:00'] }, HOJE).erros.horarios);
});

test('normalização: horários ordenados sem repetição e foto só se for imagem em base64', () => {
  const i = normalizarItem({ ...completo(), horarios: ['20:00', '08:00', '20:00'], foto: 'javascript:alert(1)' }, 'x');
  assert.deepEqual(i.horarios, ['08:00', '20:00']);
  assert.equal(i.foto, null);
  const comFoto = normalizarItem({ ...completo(), foto: 'data:image/jpeg;base64,AAAA' }, 'y');
  assert.equal(comFoto.foto, 'data:image/jpeg;base64,AAAA');
});

test('textos de posologia seguem o protótipo', () => {
  const i = item({ horarios: ['20:00', '08:00'], qtd: 2 });
  assert.equal(linhaPosologia(i), '2 comprimidos, via oral, às 08:00 e 20:00');
  assert.equal(linhaDuracao(item({ obs: 'Depois do almoço' })), 'Uso contínuo · Depois do almoço');
  assert.equal(textoLembretes([i, item({ horarios: ['12:00'] }, 'i2')]), 'Serão 3 lembretes por dia, às 08:00, 12:00 e 20:00.');
});

test('RN01: cadastro só pode ser revisado com pelo menos um remédio', () => {
  const vazio = planoVazio();
  assert.equal(podeRevisar(vazio), false);
  assert.throws(() => confirmarPlano(vazio, em(HOJE, '09:00')));
  assert.equal(podeRevisar(comItemAdicionado(vazio, item())), true);
});

test('RN01: alteração fica pendente e não muda as doses de hoje até ser confirmada', () => {
  const plano = planoConfirmado([item()], em(HOJE, '07:00'));
  const alterado = comItemAdicionado(plano, item({ nome: 'Metformina', concentracao: '850 mg', horarios: ['12:00'] }, 'i2'));
  assert.equal(temAlteracaoPendente(alterado), true);
  assert.equal(dosesDoDia(todosOsItens(alterado), HOJE).length, 1, 'o rascunho não gera doses');

  const confirmado = confirmarPlano(alterado, em(HOJE, '09:00'));
  assert.equal(temAlteracaoPendente(confirmado), false);
  assert.equal(dosesDoDia(todosOsItens(confirmado), HOJE).length, 2);
});

test('RN01: remover e reinserir o mesmo item desfaz a pendência', () => {
  const plano = planoConfirmado([item(), item({ nome: 'B' }, 'i2')], em(HOJE, '07:00'));
  const semI1 = comItemRemovido(plano, 'i1');
  assert.equal(temAlteracaoPendente(semI1), true);
  assert.deepEqual(compararAlteracao(semI1).removidos.map((i) => i.id), ['i1']);
  const devolvido = comItemReinserido(semI1, plano.confirmado.itens[0], 0);
  assert.equal(temAlteracaoPendente(devolvido), false);
  assert.equal(devolvido.rascunho, null);
});

test('descartar alteração volta ao plano confirmado', () => {
  const plano = planoConfirmado([item()], em(HOJE, '07:00'));
  const alterado = comItemRemovido(plano, 'i1');
  assert.equal(semAlteracao(alterado).rascunho, null);
});

test('item que sai do plano fica no histórico com a data de saída', () => {
  const plano = planoConfirmado([item()], em('2026-10-01', '07:00'));
  const semItem = confirmarPlano(comItemRemovido(plano, 'i1'), em(HOJE, '09:00'));
  assert.equal(semItem.confirmado.itens.length, 0);
  assert.equal(semItem.encerrados.length, 1);
  assert.equal(dosesDoDia(todosOsItens(semItem), '2026-10-10').length, 1, 'dias anteriores continuam com a dose');
  assert.equal(dosesDoDia(todosOsItens(semItem), '2026-10-18').length, 0, 'depois da saída não há dose');
});

test('item mantido na alteração conserva a vigência original', () => {
  const plano = planoConfirmado([item()], em('2026-10-01', '07:00'));
  const alterado = confirmarPlano(comItemAdicionado(plano, item({ nome: 'B' }, 'i2')), em(HOJE, '09:00'));
  const i1 = alterado.confirmado.itens.find((i) => i.id === 'i1');
  assert.equal(i1.inicio, '2026-10-01');
});

// ---------- Editar um remédio no lugar (BL-06) ----------

test('BL-06: editar um remédio do plano confirmado deixa a alteração pendente, com ele marcado como alterado', () => {
  const plano = planoConfirmado([item(), item({ nome: 'B' }, 'i2')], em(HOJE, '07:00'));
  const editado = comItemAtualizado(plano, item({ horarios: ['09:00'] }, 'i1'));
  assert.equal(temAlteracaoPendente(editado), true);
  assert.equal(podeRevisar(editado), true);
  const { itens, removidos } = compararAlteracao(editado);
  assert.deepEqual(itens.map((x) => [x.item.id, x.novo, x.alterado]), [['i1', false, true], ['i2', false, false]]);
  assert.deepEqual(removidos, [], 'editar não é remover e adicionar');
  assert.deepEqual(editado.confirmado.itens[0].horarios, ['08:00'], 'o plano confirmado não muda até a revisão');
});

test('BL-06: editar de volta para os dados confirmados desfaz a pendência', () => {
  const plano = planoConfirmado([item()], em(HOJE, '07:00'));
  const editado = comItemAtualizado(plano, item({ horarios: ['09:00'] }, 'i1'));
  const devolvido = comItemAtualizado(editado, item({}, 'i1'));
  assert.equal(temAlteracaoPendente(devolvido), false);
  assert.equal(devolvido.rascunho, null);
});

test('BL-06: no primeiro cadastro, editar troca o remédio no mesmo lugar da lista', () => {
  const plano = comItemAdicionado(comItemAdicionado(planoVazio(), item()), item({ nome: 'B' }, 'i2'));
  const editado = comItemAtualizado(plano, item({ nome: 'Losartana Potássica' }, 'i1'));
  assert.deepEqual(editado.rascunho.map((i) => i.nome), ['Losartana Potássica', 'B']);
  assert.deepEqual(compararAlteracao(editado).itens.map((x) => x.alterado), [false, false], 'sem plano confirmado, nada é "alterado"');
  assert.throws(() => comItemAtualizado(plano, item({}, 'x9')), /item_inexistente/);
});

test('BL-06: confirmar a edição guarda a versão antiga no histórico e mantém o início do tratamento', () => {
  const plano = planoConfirmado([item({ duracao: { tipo: 'dias', dias: 30 } })], em('2026-10-01', '07:00'));
  const editado = comItemAtualizado(plano, item({ horarios: ['09:00'], duracao: { tipo: 'dias', dias: 40 } }, 'i1'));
  const confirmado = confirmarPlano(editado, em(HOJE, '08:30'));

  const [novo] = confirmado.confirmado.itens;
  assert.equal(novo.id, 'i1');
  assert.deepEqual(novo.horarios, ['09:00']);
  assert.equal(novo.inicio, '2026-10-01', 'a duração conta do início original, como no servidor');
  assert.equal(novo.fim, '2026-11-09');
  assert.deepEqual(confirmado.encerrados.map((i) => [i.id, i.horarios.join()]), [['i1', '08:00']]);

  // Até a confirmação vale o horário antigo; depois dela, o novo.
  const horas = (data) => dosesDoDia(todosOsItens(confirmado), data).map((d) => d.hora);
  assert.deepEqual(horas('2026-10-10'), ['08:00']);
  assert.deepEqual(horas(HOJE), ['08:00', '09:00']);
  assert.deepEqual(horas('2026-10-18'), ['09:00']);
  // A dose das 08:00 de hoje ainda acha a versão dela, mesmo com as duas versões com o mesmo id.
  assert.deepEqual(encontrarDose(todosOsItens(confirmado), `i1@${HOJE}T08:00`).item.horarios, ['08:00']);
});

test('BL-06: foto que aparece, some ou é trocada conta como alteração', () => {
  const comFoto = item({ foto: 'data:image/jpeg;base64,AAAA' });
  assert.equal(itemAlterado(comFoto, { ...comFoto }), false);
  assert.equal(itemAlterado(comFoto, { ...comFoto, foto: null }), true);
  assert.equal(itemAlterado(item(), comFoto), true);
  assert.equal(itemAlterado(comFoto, { ...comFoto, fotoTrocada: true }), true);
  assert.equal(itemAlterado(comFoto, { ...comFoto, obs: 'Em jejum' }), true);
});

test('BL-06: formulário da edição sem mudança não conta como alteração', () => {
  const i = item({ horarios: ['20:00', '08:00'], obs: 'Em jejum' });
  const f = formularioDoItem(i);
  assert.equal(formularioAlterado(i, f), false);
  assert.equal(formularioAlterado(i, { ...f, nome: ' Losartana ', horarios: ['20:00', '08:00', '20:00'] }), false,
    'espaços, ordem e horário repetido não contam');
  assert.equal(formularioAlterado(i, { ...f, qtd: 2 }), true);
  assert.equal(formularioAlterado(i, { ...f, duracao: { tipo: 'ate', fim: '2026-12-31' } }), true);
  assert.equal(formularioAlterado(i, { ...f, foto: 'data:image/jpeg;base64,BBBB' }), true);
});
