// Erros HTTP tipados + helper de validação Zod na fronteira da API.
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';

export class ErroHttp extends Error {
  status: ContentfulStatusCode;
  codigo?: string;
  retryAfterSeg?: number;

  constructor(status: ContentfulStatusCode, mensagem: string, codigo?: string, retryAfterSeg?: number) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.retryAfterSeg = retryAfterSeg;
  }
}

export const recusar = (mensagem: string, codigo?: string) => new ErroHttp(400, mensagem, codigo);
export const naoAutenticado = () => new ErroHttp(401, 'Entre na sua conta para continuar.', 'sem-sessao');
export const proibido = (mensagem = 'Você não tem permissão para isso.') => new ErroHttp(403, mensagem, 'proibido');
export const naoEncontrado = (mensagem = 'Não encontrado.') => new ErroHttp(404, mensagem, 'nao-encontrado');
export const conflito = (mensagem: string, codigo?: string) => new ErroHttp(409, mensagem, codigo);

export function exigir(condicao: unknown, erro: string | ErroHttp): asserts condicao {
  if (!condicao) throw typeof erro === 'string' ? recusar(erro) : erro;
}

export function validar<T extends z.ZodTypeAny>(schema: T, entrada: unknown): z.infer<T> {
  const r = schema.safeParse(entrada);
  if (!r.success) {
    throw recusar(r.error.issues[0]?.message || 'Dados inválidos.');
  }
  return r.data;
}

export function validarId(valor: unknown, rotulo = 'Identificador'): number {
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n <= 0) throw recusar(`${rotulo} inválido.`);
  return n;
}
