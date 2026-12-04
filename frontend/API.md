# Contrato da API integrada

API real por padrão; `?mock=1` escolhe a demonstração local. Sem prefixo de rotas.
PWA e API são servidas pelo mesmo Spring Boot. `api-http.js` envia o cookie de
sessão e converte respostas no formato das telas.

## Sessão e plano

| Método e rota | Função |
| --- | --- |
| POST /contas | Cadastra a conta e o paciente e abre sessão; 201. `nomePaciente` é opcional: em branco, o paciente é quem cria a conta |
| POST /login | Abre sessão; 200 |
| GET /sessao | `{conta, agora, fuso}`; 401 sem sessão |
| POST /logout | Invalida sessão; 204 |
| GET /planos/atual | Plano confirmado do paciente; 404 se inexistente |
| GET /planos/rascunho | Retoma rascunho em revisão/edição; 404 se inexistente |
| POST /planos | Inicia/retoma edição |
| POST /planos/{id}/itens | Adiciona ItemDoPlanoRequest |
| PUT /planos/{id}/itens/{itemId} | Edita o item no lugar (BL-06), com o mesmo corpo do POST |
| DELETE /planos/{id}/itens/{itemId} | Remove item do rascunho |
| POST /planos/{id}/revisar | Entra em revisão |
| POST /planos/{id}/editar | Volta para edição |
| POST /planos/{id}/confirmar | Exige revisão e gera doses |
| DELETE /planos/{id} | Descarta cadastro ainda não confirmado |

A conta (resposta de `POST /contas` e `POST /login`, e `conta` em `GET /sessao`) vem como
`{id, nome, nomePaciente, email}`: `nome` é quem usa o app e `nomePaciente`, quem faz o
tratamento. Os dois são iguais quando a pessoa cuida de si. O relatório do painel (P04)
mostra o `nomePaciente`.

PlanoResponse acrescenta confirmadoEm (Instant), fusoHorario (ZoneId textual).
A duração por item continua em texto validado. O adaptador traduz concentração e
quantidade para dosagem, como `50 mg · 1 comprimido` (até 60 caracteres).
A observação da receita vai no campo `observacao` do item (nas telas, `obs`).

## Alterar plano confirmado (UC-04)

Contrato completo em `docs/CONTRATO_BLOCO_C.md` (Bloco C). Como o front usa:

| Momento na tela | Rota |
| --- | --- |
| Abrir o app | `GET /planos/atual` e `GET /planos/rascunho`. Um rascunho com `planoAnteriorId` igual ao id do plano confirmado é a alteração pendente |
| Primeira mudança no P07 ou no P01 (editar, remover ou adicionar) | `POST /planos/{idConfirmado}/alteracao` abre a versão em edição, com cópia dos itens. Abrir a tela sozinho não cria nada |
| Editar, remover ou adicionar na alteração | `PUT`, `DELETE` e `POST` nos itens da versão em edição (`{idNovo}`) |
| "Editar" um remédio (P07 ou P01) e "Salvar alterações" | `PUT /planos/{idNovo}/itens/{idDaCopia}` (BL-06). A cópia mantém o `itemOrigemId` e o início do tratamento, então o remédio aparece como **Alterado** no P07 e no P02, e não como removido e novo. Sem mudança no formulário, nada é enviado |
| "Desfazer" uma remoção | Se ela foi a única mudança, `DELETE /planos/{idNovo}` cancela a alteração e o plano volta como estava; senão, o remédio volta como item novo |
| Abrir o P02, "Voltar e editar", "Confirmar e salvar" | `revisar`, `editar` e `confirmar` na versão em edição. Na confirmação, o servidor encerra a versão anterior |
| "Descartar alteração" | `DELETE /planos/{idNovo}` (UC-04 A3); o plano confirmado continua valendo |
| Histórico depois de uma alteração | `GET /planos/{id}` seguindo `planoAnteriorId`. Os itens das versões anteriores entram em `encerrados`, com `encerradoEm` igual à confirmação da versão seguinte, para o painel e as doses antigas acharem o remédio |

Na alteração, a cópia de um item aparece nas telas com o id do original
(`itemOrigemId`), para o P07 e o P02 reconhecerem o mesmo remédio dos dois lados; o
id da cópia fica em `idServidor`. Com um servidor que ainda não manda
`planoAnteriorId`, o plano confirmado fica só para leitura.

## Foto da caixa (RF008)

Rotas do Bloco C (PR #25). A foto só muda com o plano em edição; num plano
confirmado, ela entra pela alteração e passa pela revisão.

| Momento na tela | Rota |
| --- | --- |
| "Adicionar à lista" com foto (P01) | `POST /planos/{id}/itens` e, com o id do item novo, `PUT /planos/{id}/itens/{itemId}/foto` (multipart, campo `arquivo`). A tela já reduziu a foto para JPEG de até 640 px (`ui/foto.js`), bem abaixo do limite de 2 MB |
| Foto recusada pelo servidor | O remédio continua na lista, sem foto, e o aviso diz o motivo |
| Mostrar a foto (P01, P02, P03, P07) | `GET /planos/{id}/itens/{itemId}/foto` direto num `<img>`; o cookie da sessão vai junto. O servidor manda sem cache, e o `?v=` no fim da URL muda a cada foto enviada |
| Alteração (UC-04) | A cópia do item mantém a foto e a observação do original; a URL usa a versão em edição e o id da cópia |
| "Desfazer" uma remoção | O servidor apaga a foto junto com o item, então o adaptador baixa a foto antes de remover e manda de novo ao reinserir |
| "Salvar alterações" com outra foto ou sem foto (BL-06) | Depois do `PUT` do item, `PUT .../foto` com a foto nova ou `DELETE /planos/{id}/itens/{itemId}/foto` na cópia em edição. Sem mexer na foto, nenhuma das duas. A foto do plano confirmado não muda |

O item traz `temFoto` (boolean) e `observacao` (texto ou null). Como o servidor não diz
se a foto da cópia é outra, o adaptador lembra a troca enquanto a página está aberta.

## Doses e registros

| Método e rota | Resposta |
| --- | --- |
| GET /doses?de=AAAA-MM-DD&ate=AAAA-MM-DD | Lista de DoseResponse do paciente |
| GET /registros?de=AAAA-MM-DD&ate=AAAA-MM-DD | Mapa idDose → RegistroResponse, somente declarações do usuário; doses sem confirmação não criam registro |
| PUT /registros/{idDose} | Recebe `{status:"tomada"}` ou `{status:"nao_tomada"}`; devolve registro |
| DELETE /registros/{idDose} | Desfaz somente dentro da janela; 204 |

idDose: `<UUID do item>@<AAAA-MM-DD>T<HH:MM>`. Codificar com encodeURIComponent.
DoseResponse: id, itemId, data, hora, t, fimJanela, estado, automatica e registro.
RegistroResponse: status, em (Instant UTC), automatica.
Sem intervalo: ontem a hoje. Máximo 10 anos de histórico e 31 dias futuros;
só doses já geradas são devolvidas (janela padrão de hoje + 7 dias).
A tela P03 usa estados e prazos devolvidos pelo servidor. A geração é persistida
no banco; o cálculo JavaScript permanece para o mock e o painel existente.

As regras temporais são aplicadas pelo servidor. Alterar ?agora ou o relógio do
aparelho não permite registrar uma dose fora da janela. Regras detalhadas em
`../docs/BLOCO_D.md`.

## Web Push

| Método e rota | Resposta |
| --- | --- |
| GET /push/chave | `{chavePublica, configurado}`; nunca retorna chave privada |
| POST /push/inscricoes | PushSubscription JSON `{endpoint, keys:{p256dh,auth}}`; retorna `{id}`, 201 |
| DELETE /push/inscricoes/{id} | Desativa inscrição da própria conta; 204 |
| DELETE /push/inscricoes | Recebe `{endpoint}` e desativa aquele aparelho da própria conta |
| GET /push/situacao | `{configurado, inscricoesAtivas:[UUID], falhasRecentes}` da própria conta |
| POST /push/teste | `{solicitacoesAceitas, aparelhos}`; envia aviso de teste aos aparelhos ativos da conta |

Todas as rotas de inscrição/situação/teste exigem sessão. A inscrição é
idempotente pelo endpoint. Um endpoint expirado exige uma nova inscrição do
navegador. Logout na PWA desativa e remove a inscrição deste aparelho antes de
invalidar a sessão. Outros aparelhos continuam inscritos.

Payload: titulo, corpo, hash da rota P03, doseId, expiraEm. O agendador usa o TTL
restante da janela. O SW usa doseId como tag e descarta payload vencido.
O retorno 2xx significa aceitação pelo provedor, não comprovação de recebimento.

## Erros

Formato `{mensagem, camposInvalidos}`. 400: formato/status inválido; 401: sessão
inexistente; 404: recurso inexistente ou de outro paciente; 409: regra de negócio
ou conflito concorrente. Falhas de rede são mostradas no cliente como erro de
conexão, sem fallback para sucesso simulado.

## Sem confirmação (correção da MOD-05)

`DoseResponse.estado` também pode ser `sem_confirmacao`. Nesse estado, `automatica` é `true` e `registro` é `null`. Apenas `tomada` e `nao_tomada` são aceitos como declaração.

A migração V2026.11.23.1 converte as antigas doses `NAO_TOMADA` automáticas; declarações são preservadas.
