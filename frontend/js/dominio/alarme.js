// Regra do alarme com o app aberto (sem DOM, testada em tests/alarme.test.js).
// Quando chega o horário de uma dose, ela "toca": a tela de alarme aparece por cima de tudo,
// com som e vibração, até a pessoa responder. Com o app fechado, quem avisa é a notificação.
import { ESTADOS } from './doses.js';

// Se o app só for aberto depois disso, a dose não toca mais: ela aparece destacada em "Doses de hoje".
export const MINUTOS_TOCANDO = 15;

// Doses que devem tocar agora: pendentes, cujo horário chegou há menos de 15 minutos,
// e que ainda não tocaram neste aparelho.
export function dosesParaTocar(doses, agora, jaTocaram) {
  return doses.filter((d) => {
    const desdeOHorario = agora - d.t;
    return d.estado === ESTADOS.PENDENTE
      && desdeOHorario >= 0
      && desdeOHorario < MINUTOS_TOCANDO * 60 * 1000
      && !jaTocaram.has(d.id);
  });
}
