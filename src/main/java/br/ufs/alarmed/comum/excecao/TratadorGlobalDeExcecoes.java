package br.ufs.alarmed.comum.excecao;

import java.util.HashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

// Pega os erros que os controllers lançam e devolve uma resposta HTTP padronizada,
// em vez de cada controller ter que tratar isso na mao.
@RestControllerAdvice
public class TratadorGlobalDeExcecoes {

    // corpo que nao da pra ler (TD-06, BL-15): diz qual campo veio no formato errado, no mesmo
    // padrao da validacao (ex.: "horarios[0]"). JSON quebrado, sem campo identificavel, vira "corpo".
    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    public ResponseEntity<ErroResposta> tratarCorpoIlegivel(
            org.springframework.http.converter.HttpMessageNotReadableException ex) {
        Map<String, String> camposInvalidos = new HashMap<>();
        if (ex.getCause() instanceof tools.jackson.databind.DatabindException erro && !erro.getPath().isEmpty()) {
            camposInvalidos.put(caminhoDoCampo(erro.getPath()), "Valor em formato inválido.");
        } else {
            camposInvalidos.put("corpo", "O corpo da requisição não é um JSON válido.");
        }
        return ResponseEntity.badRequest().body(ErroResposta.de("Dados inválidos.", camposInvalidos));
    }

    // parametro da rota com tipo errado (ex.: id que nao e UUID) -> 400 com o nome do parametro
    @ExceptionHandler(org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErroResposta> tratarParametro(
            org.springframework.web.method.annotation.MethodArgumentTypeMismatchException ex) {
        return ResponseEntity.badRequest()
                .body(ErroResposta.de("Dados inválidos.", Map.of(ex.getName(), "Valor em formato inválido.")));
    }

    // monta "horarios[0]" ou "item.dosagem" a partir do caminho que o Jackson informa
    private static String caminhoDoCampo(java.util.List<tools.jackson.core.JacksonException.Reference> caminho) {
        StringBuilder campo = new StringBuilder();
        for (tools.jackson.core.JacksonException.Reference parte : caminho) {
            if (parte.getPropertyName() != null) {
                if (!campo.isEmpty()) {
                    campo.append('.');
                }
                campo.append(parte.getPropertyName());
            } else if (parte.getIndex() >= 0) {
                campo.append('[').append(parte.getIndex()).append(']');
            }
        }
        return campo.isEmpty() ? "corpo" : campo.toString();
    }

    @ExceptionHandler({org.springframework.dao.DataIntegrityViolationException.class,
            org.springframework.dao.PessimisticLockingFailureException.class,
            org.springframework.dao.OptimisticLockingFailureException.class})
    public ResponseEntity<ErroResposta> tratarConflito(Exception ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ErroResposta.de("Os dados mudaram durante a operação. Atualize e tente novamente."));
    }

    // dado que a validacao do corpo nao cobre (ex.: arquivo da foto) -> 400
    @ExceptionHandler(DadosInvalidosException.class)
    public ResponseEntity<ErroResposta> tratarDadosInvalidos(DadosInvalidosException ex) {
        return ResponseEntity.badRequest().body(ErroResposta.de(ex.getMessage()));
    }

    // foto da caixa (RF008): faltou o arquivo, nao veio multipart ou passou do limite do upload -> 400
    @ExceptionHandler({org.springframework.web.multipart.MultipartException.class,
            org.springframework.web.multipart.support.MissingServletRequestPartException.class})
    public ResponseEntity<ErroResposta> tratarArquivo(Exception ex) {
        return ResponseEntity.badRequest()
                .body(ErroResposta.de("Envie a foto em JPEG, PNG ou WebP, com até 2 MB, no campo \"arquivo\"."));
    }

    // regra de negocio quebrada -> 409
    @ExceptionHandler(RegraNegocioException.class)
    public ResponseEntity<ErroResposta> tratarRegraNegocio(RegraNegocioException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ErroResposta.de(ex.getMessage()));
    }

    // recurso nao encontrado -> 404
    @ExceptionHandler(RecursoNaoEncontradoException.class)
    public ResponseEntity<ErroResposta> tratarRecursoNaoEncontrado(RecursoNaoEncontradoException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ErroResposta.de(ex.getMessage()));
    }

    // sem paciente identificado -> 401
    @ExceptionHandler(NaoAutenticadoException.class)
    public ResponseEntity<ErroResposta> tratarNaoAutenticado(NaoAutenticadoException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ErroResposta.de(ex.getMessage()));
    }

    // dados invalidos no corpo da requisicao -> 400, com o nome do campo que esta errado
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErroResposta> tratarValidacao(MethodArgumentNotValidException ex) {
        Map<String, String> camposInvalidos = new HashMap<>();
        for (FieldError erro : ex.getBindingResult().getFieldErrors()) {
            camposInvalidos.put(erro.getField(), erro.getDefaultMessage());
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ErroResposta.de("Dados inválidos.", camposInvalidos));
    }
}
