// A data do voucher não libera a operação nem a separação da loja.
// Habilitar a operação somente com o banco e a equipe preparados.
export function operacaoDisponivel() {
  return process.env.OPERACAO_PEDIDOS === "1";
}

export function separacaoHabilitada() {
  return operacaoDisponivel() && process.env.SEPARACAO_ANTECIPADA === "1";
}
