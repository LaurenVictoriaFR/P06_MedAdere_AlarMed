// Tela de alarme: quando chega a hora de uma dose e o app está aberto, a mesma "tela de
// bloqueio" do P09 aparece por cima de qualquer tela, com o sino balançando, um bipe repetido
// e vibração (onde o aparelho deixa) até a pessoa responder, por no máximo 1 minuto.
// Depois disso o som para, mas a tela continua lá.
// Com o app fechado, quem avisa é a notificação do sistema (sw.js).
import { h, botao, botaoTexto } from './componentes.js';
import { icone } from './icones.js';
import { mostrarToast } from './toast.js';
import { diaPorExtenso } from './formato.js';
import { relogio } from '../relogio.js';
import { horaHM } from '../dominio/tempo.js';
import { ESTADOS } from '../dominio/doses.js';
import { tituloItem, linhaDose } from '../dominio/plano.js';

const TOQUE_MAXIMO_MS = 60 * 1000;

// Um alarme por vez; os outros esperam na fila.
let atual = null; // { alarme, painel, pararToque, focoAnterior }
const fila = [];

// O que o alarme mostra para uma dose, e o que "Tomei" e "Não tomei" fazem.
// Só dá para registrar dose pendente; nos outros casos, o alarme só tem "Fechar".
export function alarmeDaDose(d, { api, depois = null }) {
  const aoResponder = d.estado === ESTADOS.PENDENTE
    ? async (status) => {
      try {
        await api.registrarDose(d.id, status);
        mostrarToast(status === ESTADOS.TOMADA ? 'Dose registrada como tomada.' : 'Dose registrada como não tomada.');
      } catch (e) {
        // Ex.: o prazo de 2 h terminou enquanto o alarme estava na tela.
        mostrarToast(e.message, { tipo: 'erro' });
      }
      await depois?.();
    }
    : null;
  return {
    id: d.id,
    hora: d.hora,
    titulo: `Hora de tomar ${tituloItem(d.item)}`,
    detalhe: [linhaDose(d.item), d.item.obs].filter(Boolean).join(' · '),
    foto: d.item.foto,
    aoResponder,
  };
}

// alarme: { id, hora, titulo, detalhe, foto, aoResponder(status) }.
// Sem aoResponder (ex.: lembrete de teste), a tela só tem "Fechar".
export function tocarAlarme(alarme) {
  const repetido = atual?.alarme.id === alarme.id || fila.some((a) => a.id === alarme.id);
  if (repetido) return;
  if (atual) fila.push(alarme);
  else mostrar(alarme);
}

function mostrar(alarme) {
  const podeRegistrar = typeof alarme.aoResponder === 'function';
  const agora = relogio.agora();

  // "Tomei" ou "Não tomei": o som para na hora; a tela fecha depois que o registro termina.
  const responder = (status) => async () => {
    atual?.pararToque();
    await alarme.aoResponder(status);
    fechar();
  };

  const painel = h('div', {
    class: 'alarme bloqueio',
    role: 'alertdialog',
    'aria-modal': 'true',
    'aria-labelledby': 'alarme-titulo',
    'aria-describedby': 'alarme-detalhe',
    onkeydown: teclado,
  },
  h('span', { class: 'alarme-sino', 'aria-hidden': 'true' }, icone('sino', { tamanho: 44 })),
  h('p', { class: 'bloqueio-data' }, diaPorExtenso(agora)),
  h('p', { class: 'bloqueio-hora' }, h('time', {}, horaHM(agora))),
  // O mesmo cartão da notificação do P09, agora com os botões para responder.
  h('div', { class: 'notificacao' },
    h('img', { src: 'assets/img/simbolo.png', alt: '', width: 42, height: 42 }),
    h('span', { class: 'notificacao-textos' },
      h('span', { class: 'notificacao-app' }, alarme.hora ? `AlarMed · ${alarme.hora}` : 'AlarMed'),
      h('span', { id: 'alarme-titulo', class: 'notificacao-titulo' }, alarme.titulo),
      h('span', { id: 'alarme-detalhe' }, alarme.detalhe))),
  alarme.foto && h('img', { class: 'alarme-foto', src: alarme.foto, alt: 'Foto da caixa do remédio', width: 120, height: 120 }),
  h('div', { class: 'alarme-acoes' },
    podeRegistrar && botao({ texto: 'Tomei', icone: 'check', aoClicar: responder(ESTADOS.TOMADA) }),
    podeRegistrar && botao({ texto: 'Não tomei', icone: 'x', variante: 'secundario', aoClicar: responder(ESTADOS.NAO_TOMADA) }),
    botaoTexto({ texto: podeRegistrar ? 'Agora não' : 'Fechar', aoClicar: fechar })));

  // O resto do app fica inerte enquanto o alarme está na tela (nem o leitor de tela nem o Tab chegam lá).
  const focoAnterior = document.activeElement;
  for (const el of document.querySelectorAll('#conteudo, #abas')) {
    if (!el.inert) { el.inert = true; el.dataset.inertePeloAlarme = ''; }
  }
  document.body.append(painel);
  atual = { alarme, painel, pararToque: iniciarToque(), focoAnterior };
  painel.querySelector('button')?.focus();
}

function fechar() {
  if (!atual) return;
  atual.pararToque();
  atual.painel.remove();
  for (const el of document.querySelectorAll('[data-inerte-pelo-alarme]')) {
    el.inert = false;
    delete el.dataset.inertePeloAlarme;
  }
  const { focoAnterior } = atual;
  atual = null;
  // Próximo alarme da fila, ou o foco volta para onde a pessoa estava.
  if (fila.length) mostrar(fila.shift());
  else if (focoAnterior?.isConnected) focoAnterior.focus({ preventScroll: true });
}

// Esc fecha ("Agora não"); Tab circula só entre os botões do alarme.
function teclado(evento) {
  if (evento.key === 'Escape') {
    evento.preventDefault();
    fechar();
    return;
  }
  if (evento.key !== 'Tab' || !atual) return;
  const botoes = [...atual.painel.querySelectorAll('button')];
  const primeiro = botoes[0];
  const ultimo = botoes.at(-1);
  if (evento.shiftKey && document.activeElement === primeiro) {
    evento.preventDefault();
    ultimo.focus();
  } else if (!evento.shiftKey && document.activeElement === ultimo) {
    evento.preventDefault();
    primeiro.focus();
  }
}

// O navegador só libera som e vibração depois que a pessoa mexeu na página (tocou, clicou ou
// digitou). Antes disso, o alarme fica só na tela; o som começa no primeiro toque de 2 s depois.
const somLiberado = () => navigator.userActivation?.hasBeenActive ?? true;

// Bipe gerado na hora (Web Audio), sem arquivo de som. Devolve a função que para o toque.
function iniciarToque() {
  const Contexto = window.AudioContext ?? window.webkitAudioContext;
  let audio = null;
  const criarAudio = () => {
    try { audio = Contexto ? new Contexto() : null; } catch { audio = null; }
  };

  const bipe = (quando, frequencia) => {
    const oscilador = audio.createOscillator();
    const volume = audio.createGain();
    oscilador.type = 'sine';
    oscilador.frequency.value = frequencia;
    // Sobe e desce o volume rápido, para o bipe não estalar.
    volume.gain.setValueAtTime(0.0001, quando);
    volume.gain.exponentialRampToValueAtTime(0.3, quando + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, quando + 0.22);
    oscilador.connect(volume).connect(audio.destination);
    oscilador.start(quando);
    oscilador.stop(quando + 0.25);
  };

  const tocarUmaVez = () => {
    if (!somLiberado()) return;
    if (!audio) criarAudio();
    if (audio && audio.state !== 'closed') {
      audio.resume().catch(() => {});
      const inicio = audio.currentTime + 0.05;
      bipe(inicio, 880);
      bipe(inicio + 0.3, 660);
      bipe(inicio + 0.6, 880);
    }
    navigator.vibrate?.([400, 200, 400]);
  };

  tocarUmaVez();
  const repetir = setInterval(tocarUmaVez, 2000);
  const limite = setTimeout(parar, TOQUE_MAXIMO_MS);
  let parado = false;

  function parar() {
    if (parado) return;
    parado = true;
    clearInterval(repetir);
    clearTimeout(limite);
    navigator.vibrate?.(0);
    audio?.close().catch(() => {});
  }
  return parar;
}
