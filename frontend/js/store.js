// Estado de interface que precisa sobreviver a um redesenho da tela,
// mas não precisa ir para a API (formulário em edição, aba do login etc.).

import { formularioVazio, formularioDoItem } from './dominio/plano.js';

function inicial() {
  return {
    entrar: {
      modo: 'entrar', email: '', senha: '',
      // Só em "Criar conta" (UC-05)
      nome: '', nomePaciente: '', dataNascimento: '', telefone: '', confirmacaoSenha: '', aceiteTermos: false,
      erros: {}, erroGeral: '',
    },
    // `editando`: id do remédio aberto para edição no P01 (BL-06), ou null para adicionar.
    cadastro: { form: formularioVazio(), erros: {}, horaExtra: '', erroHoraExtra: '', erroFoto: '', editando: null },
    revisao: { conferido: false },
    painel: { diaSelecionado: null, medicamento: null },
  };
}

export const estadoUi = inicial();

export function limparFormularioDoCadastro() {
  estadoUi.cadastro = inicial().cadastro;
}

// Abre a edição de um remédio no P01: o formulário começa com os dados dele.
export function editarNoCadastro(item) {
  estadoUi.cadastro = { ...inicial().cadastro, form: formularioDoItem(item), editando: item.id };
}

// Voltar a editar o plano desfaz o "Conferi" do P02: o que mudou precisa ser conferido de novo (RN01).
export function pedirNovaConferencia() {
  estadoUi.revisao.conferido = false;
}

export function limparEstadoUi() {
  Object.assign(estadoUi, inicial());
}

// F11: sair da conta e limpar o que estava em edição neste aparelho.
export async function sairDaConta(ctx) {
  await ctx.api.sair();
  limparEstadoUi();
  ctx.navegar('/entrar');
}
