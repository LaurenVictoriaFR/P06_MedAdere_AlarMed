// Foto da caixa (RF008) e observação no adaptador da API real, contra um servidor falso que
// segue o contrato do Bloco C (docs/CONTRATO_BLOCO_C.md, PR #25).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { location: { search: '' } };
const api = await import('../js/api/api-http.js');
const P = await import('../js/dominio/plano.js');

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

// Foto "de mentira": o servidor falso não confere o formato, só guarda os bytes.
const BYTES_DA_FOTO = 'foto-de-teste';
const FOTO_DA_TELA = `data:image/jpeg;base64,${Buffer.from(BYTES_DA_FOTO).toString('base64')}`;

const formulario = (campos = {}) => ({
  ...P.formularioVazio(), nome: 'Losartana', concentracao: '50 mg', horarios: ['08:00'], ...campos,
});

// `comPlanoConfirmado`: começa com um plano já confirmado, com um remédio que tem foto.
function servidorFalso({ comPlanoConfirmado = false, recusarFoto = null } = {}) {
  let contador = 0;
  const novoId = (prefixo) => `${prefixo}-${(contador += 1)}`;
  const planos = new Map();
  const fotos = new Map(); // id do item → { bytes, tipo }
  const chamadas = [];
  const enviosDeFoto = [];

  const item = (corpo, extras = {}) => ({
    id: novoId('item'), nomeMedicamento: corpo.nomeMedicamento, dosagem: corpo.dosagem ?? '50 mg · 1 comprimido',
    viaAdministracao: 'oral', frequencia: '1 vez ao dia', duracaoTratamento: corpo.duracaoTratamento ?? 'uso contínuo',
    horarios: (corpo.horarios ?? ['08:00']).map((h) => `${h}:00`), itemOrigemId: null, inicioTratamento: null,
    observacao: corpo.observacao ?? null, temFoto: false, ...extras,
  });

  if (comPlanoConfirmado) {
    const original = item({ nomeMedicamento: 'Losartana' }, { inicioTratamento: '2026-11-20', temFoto: true });
    fotos.set(original.id, { bytes: Buffer.from(BYTES_DA_FOTO), tipo: 'image/jpeg' });
    const v1 = { id: novoId('plano'), dataInicio: '2026-11-20', dataFim: null, confirmadoEm: '2026-11-20T10:00:00Z',
      fusoHorario: 'America/Maceio', situacao: 'CONFIRMADO', planoAnteriorId: null, itens: [original] };
    planos.set(v1.id, v1);
  }

  const responder = (status, corpo) => new Response(corpo === undefined ? null : JSON.stringify(corpo), { status });
  const naoAchou = () => responder(404, { mensagem: 'Não encontrado.', camposInvalidos: {} });
  const porSituacao = (...situacoes) => [...planos.values()].find((p) => situacoes.includes(p.situacao));

  globalThis.fetch = async (url, opcoes = {}) => {
    const metodo = opcoes.method ?? 'GET';
    const { pathname } = new URL(url, 'http://teste');
    chamadas.push(`${metodo} ${pathname}`);
    const [raiz, id, acao, idItem, sub] = pathname.split('/').filter(Boolean);
    const corpo = typeof opcoes.body === 'string' ? JSON.parse(opcoes.body) : opcoes.body;

    if (raiz !== 'planos') return responder(200, []);
    if (metodo === 'GET' && id === 'atual') {
      const p = porSituacao('CONFIRMADO');
      return p ? responder(200, p) : naoAchou();
    }
    if (metodo === 'GET' && id === 'rascunho') {
      const p = porSituacao('EM_EDICAO', 'EM_REVISAO');
      return p ? responder(200, p) : naoAchou();
    }
    if (metodo === 'POST' && !id) {
      const p = { id: novoId('plano'), dataInicio: '2026-11-25', dataFim: null, confirmadoEm: null,
        fusoHorario: 'America/Maceio', situacao: 'EM_EDICAO', planoAnteriorId: null, itens: [] };
      planos.set(p.id, p);
      return responder(200, p);
    }

    const plano = planos.get(id);
    if (!plano) return naoAchou();
    const doItem = plano.itens.find((i) => i.id === idItem);

    // Foto: PUT grava (multipart, campo "arquivo"), GET devolve os bytes.
    if (acao === 'itens' && sub === 'foto') {
      if (!doItem) return naoAchou();
      if (metodo === 'PUT') {
        const arquivo = corpo.get('arquivo');
        const bytes = Buffer.from(await arquivo.arrayBuffer());
        enviosDeFoto.push({ item: doItem.nomeMedicamento, bytes: bytes.toString(), tipo: arquivo.type,
          contentTypeForcado: Boolean(opcoes.headers?.['Content-Type']) });
        if (recusarFoto) return responder(400, { mensagem: recusarFoto, camposInvalidos: {} });
        fotos.set(doItem.id, { bytes, tipo: arquivo.type });
        doItem.temFoto = true;
        return responder(204);
      }
      const foto = fotos.get(doItem.id);
      return foto ? new Response(foto.bytes, { status: 200, headers: { 'Content-Type': foto.tipo } }) : naoAchou();
    }

    if (metodo === 'POST' && acao === 'alteracao') {
      const v2 = { ...structuredClone(plano), id: novoId('plano'), situacao: 'EM_EDICAO', confirmadoEm: null,
        planoAnteriorId: id, itens: [] };
      // A cópia mantém a observação e a foto do original.
      for (const original of plano.itens) {
        const copia = { ...structuredClone(original), id: novoId('copia'), itemOrigemId: original.id };
        if (fotos.has(original.id)) fotos.set(copia.id, fotos.get(original.id));
        v2.itens.push(copia);
      }
      planos.set(v2.id, v2);
      return responder(201, v2);
    }
    if (metodo === 'POST' && acao === 'itens') {
      plano.itens.push(item(corpo));
      return responder(200, plano);
    }
    if (metodo === 'DELETE' && acao === 'itens') {
      plano.itens = plano.itens.filter((i) => i.id !== idItem);
      fotos.delete(idItem); // o servidor apaga a foto junto com o item
      return responder(200, plano);
    }
    return naoAchou();
  };

  return { planos, chamadas, enviosDeFoto };
}

test('observação vai para o servidor e volta para a tela', async () => {
  const s = servidorFalso();
  await api.obterPlano();
  const item = await api.adicionarItem(formulario({ obs: '  Em jejum ' }));
  const rascunho = [...s.planos.values()].find((p) => p.situacao === 'EM_EDICAO');
  assert.equal(rascunho.itens[0].observacao, 'Em jejum');
  assert.equal(item.obs, 'Em jejum');
});

test('foto vai depois do remédio, como arquivo no campo "arquivo" do multipart', async () => {
  const s = servidorFalso();
  await api.obterPlano();
  const item = await api.adicionarItem(formulario({ foto: FOTO_DA_TELA }));

  // Primeiro o remédio, depois a foto dele.
  const ordem = s.chamadas.filter((c) => /^(POST|PUT) /.test(c));
  assert.match(ordem.at(-2), /^POST \/planos\/[^/]+\/itens$/);
  assert.match(ordem.at(-1), new RegExp(`^PUT /planos/[^/]+/itens/${item.idServidor}/foto$`));

  // Os bytes da foto chegam como arquivo JPEG, e o navegador monta o Content-Type do multipart.
  assert.deepEqual(s.enviosDeFoto, [{ item: 'Losartana', bytes: BYTES_DA_FOTO, tipo: 'image/jpeg', contentTypeForcado: false }]);
  assert.match(item.foto, new RegExp(`^/planos/[^/]+/itens/${item.idServidor}/foto\\?v=\\d+$`));
  assert.equal(item.avisoDaFoto, undefined);
});

test('foto recusada pelo servidor não desfaz o remédio e vira aviso', async () => {
  servidorFalso({ recusarFoto: 'Envie a foto em JPEG, PNG ou WebP.' });
  await api.obterPlano();
  const item = await api.adicionarItem(formulario({ foto: FOTO_DA_TELA }));
  assert.equal(item.nome, 'Losartana');
  assert.equal(item.foto, null);
  assert.equal(item.avisoDaFoto, 'Envie a foto em JPEG, PNG ou WebP.');
});

test('na alteração, a cópia mostra a foto do original pelo endereço da versão em edição', async () => {
  const s = servidorFalso({ comPlanoConfirmado: true });
  let plano = await api.obterPlano();
  const original = plano.confirmado.itens[0];
  assert.match(original.foto, new RegExp(`^/planos/[^/]+/itens/${original.idServidor}/foto`));

  // Adicionar um remédio abre a alteração (UC-04); a cópia da Losartana leva a foto junto.
  await api.adicionarItem(formulario({ nome: 'Metformina', concentracao: '850 mg' }));
  plano = await api.obterPlano();
  const copia = plano.rascunho.find((i) => i.nome === 'Losartana');
  const versaoEmEdicao = [...s.planos.values()].find((p) => p.situacao === 'EM_EDICAO');
  assert.equal(copia.id, original.id); // as telas reconhecem o mesmo remédio
  assert.match(copia.foto, new RegExp(`^/planos/${versaoEmEdicao.id}/itens/${copia.idServidor}/foto`));
  assert.equal(s.enviosDeFoto.length, 0); // a foto não precisa ser enviada de novo
});

test('"Desfazer" depois de remover manda a foto de novo', async () => {
  const s = servidorFalso();
  await api.obterPlano();
  const adicionado = await api.adicionarItem(formulario({ foto: FOTO_DA_TELA }));

  // O servidor apaga a foto junto com o item; o adaptador guarda uma cópia antes.
  const { item } = await api.removerItem(adicionado.id);
  assert.ok(item.fotoGuardada);
  const devolvido = await api.reinserirItem(item);

  assert.equal(s.enviosDeFoto.length, 2);
  assert.equal(s.enviosDeFoto[1].bytes, BYTES_DA_FOTO);
  assert.ok(devolvido.foto);
});
