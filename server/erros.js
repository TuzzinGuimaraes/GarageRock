// Erro com status HTTP e mensagem pronta para a pessoa usuária.
export class ErroHttp extends Error {
  constructor(status, mensagem, codigo) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

export const recusar = (mensagem, codigo) => new ErroHttp(400, mensagem, codigo);
export const naoAutenticado = () => new ErroHttp(401, 'Entre na sua conta para continuar.', 'sem-sessao');
export const proibido = (mensagem = 'Você não tem permissão para isso.') => new ErroHttp(403, mensagem, 'proibido');
export const naoEncontrado = (mensagem = 'Não encontrado.') => new ErroHttp(404, mensagem, 'nao-encontrado');
export const conflito = (mensagem, codigo) => new ErroHttp(409, mensagem, codigo);

export function exigir(condicao, erro) {
  if (!condicao) throw typeof erro === 'string' ? recusar(erro) : erro;
}
