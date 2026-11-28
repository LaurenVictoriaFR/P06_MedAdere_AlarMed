package br.ufs.alarmed.plano.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import br.ufs.alarmed.conta.controller.ContaController;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

// TD-06 / BL-15: corpo que nao da pra ler volta 400 no padrao ErroResposta,
// com camposInvalidos dizendo qual campo veio errado (como na validacao do item).
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class CorpoIlegivelIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private UUID paciente;
    private UUID plano;

    @BeforeEach
    void preparar() throws Exception {
        String corpo = """
                {"nome": "Pessoa Teste", "email": "%s", "senha": "remedio2026",
                 "confirmacaoSenha": "remedio2026", "dataNascimento": "1956-05-14", "aceiteTermos": true}
                """.formatted("paciente-" + UUID.randomUUID() + "@teste.com");
        String conta = mockMvc.perform(post("/contas").contentType(MediaType.APPLICATION_JSON).content(corpo))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        paciente = UUID.fromString(objectMapper.readTree(conta).get("id").asText());
        String criado = mockMvc.perform(comSessao(post("/planos")))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        plano = UUID.fromString(objectMapper.readTree(criado).get("id").asText());
    }

    @Test
    void horarioEmFormatoErradoApontaOCampoDaLista() throws Exception {
        enviarItem("""
                {"nomeMedicamento": "Losartana", "dosagem": "50 mg", "frequencia": "diaria",
                 "duracaoTratamento": "uso continuo", "horarios": ["08:00", "8h"]}
                """)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value("Dados inválidos."))
                .andExpect(jsonPath("$.camposInvalidos['horarios[1]']").value("Valor em formato inválido."));
    }

    @Test
    void campoComTipoErradoApontaOCampo() throws Exception {
        enviarItem("""
                {"nomeMedicamento": "Losartana", "dosagem": "50 mg", "frequencia": "diaria",
                 "duracaoTratamento": "uso continuo", "horarios": "08:00"}
                """)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.camposInvalidos.horarios").value("Valor em formato inválido."));
    }

    @Test
    void jsonQuebradoApontaOCorpo() throws Exception {
        enviarItem("{\"nomeMedicamento\": \"Losartana\", ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value("Dados inválidos."))
                .andExpect(jsonPath("$.camposInvalidos.corpo").value("O corpo da requisição não é um JSON válido."));
    }

    @Test
    void idDaRotaQueNaoEUuidApontaOParametro() throws Exception {
        mockMvc.perform(comSessao(get("/planos/{id}", "nao-e-um-id")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.camposInvalidos.planoId").value("Valor em formato inválido."));
    }

    private org.springframework.test.web.servlet.ResultActions enviarItem(String json) throws Exception {
        return mockMvc.perform(comSessao(post("/planos/{id}/itens", plano))
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private MockHttpServletRequestBuilder comSessao(MockHttpServletRequestBuilder requisicao) {
        return requisicao.sessionAttr(ContaController.CHAVE_SESSAO, paciente);
    }
}
