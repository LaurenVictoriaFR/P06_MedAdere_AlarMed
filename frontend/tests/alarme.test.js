// Regra do alarme com o app aberto: quais doses tocam (js/dominio/alarme.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dosesParaTocar, MINUTOS_TOCANDO } from '../js/dominio/alarme.js';
import { ESTADOS } from '../js/dominio/doses.js';

const agora = new Date(2026, 11, 4, 8, 5);
const dose = (id, minutosAtras, estado = ESTADOS.PENDENTE) => ({ id, estado, t: new Date(agora - minutosAtras * 60000) });
const ids = (doses) => doses.map((d) => d.id);

test('toca a dose pendente que acabou de chegar ao horário', () => {
  assert.deepEqual(ids(dosesParaTocar([dose('d1', 0), dose('d2', 5)], agora, new Set())), ['d1', 'd2']);
});

test('dose que já tocou neste aparelho não toca de novo', () => {
  assert.deepEqual(ids(dosesParaTocar([dose('d1', 5)], agora, new Set(['d1']))), []);
});

test(`depois de ${MINUTOS_TOCANDO} minutos a dose não toca mais (fica só destacada em Doses de hoje)`, () => {
  const doses = [dose('quase', MINUTOS_TOCANDO - 0.5), dose('passou', MINUTOS_TOCANDO), dose('bem-depois', 90)];
  assert.deepEqual(ids(dosesParaTocar(doses, agora, new Set())), ['quase']);
});

test('dose que ainda não chegou ao horário ou que já tem desfecho não toca', () => {
  const doses = [
    dose('futura', -10, ESTADOS.PROGRAMADA),
    dose('tomada', 3, ESTADOS.TOMADA),
    dose('nao-tomada', 3, ESTADOS.NAO_TOMADA),
    dose('sem-confirmacao', 3, ESTADOS.SEM_CONFIRMACAO),
  ];
  assert.deepEqual(ids(dosesParaTocar(doses, agora, new Set())), []);
});
