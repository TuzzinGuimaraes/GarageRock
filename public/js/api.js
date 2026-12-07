// Cliente da API JSON. Erros chegam como ErroApi com status e código do servidor.
export class ErroApi extends Error {
  constructor(status, mensagem, codigo) { super(mensagem); this.status = status; this.codigo = codigo; }
}

async function pedir(metodo, caminho, corpo) {
  const opcoes = { method: metodo, headers: {}, credentials: 'same-origin' };
  if (metodo !== 'GET') {
    opcoes.headers['content-type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo ?? {});
  }
  let r;
  try { r = await fetch(caminho, opcoes); } catch { throw new ErroApi(0, 'Sem conexão. Verifique a internet e tente de novo.'); }
  const dados = (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
  if (!r.ok) throw new ErroApi(r.status, dados?.erro || 'Não foi possível concluir.', dados?.codigo);
  return dados;
}

export const api = {
  get: c => pedir('GET', c),
  post: (c, b) => pedir('POST', c, b),
  put: (c, b) => pedir('PUT', c, b),
  patch: (c, b) => pedir('PATCH', c, b),
  del: (c, b) => pedir('DELETE', c, b)
};

let catalogo;
export async function obterCatalogo() {
  catalogo ??= api.get('/api/catalogo');
  return catalogo;
}

// Estado da sessão compartilhado pelas telas.
export const sessao = { usuario: null, restrita: false };
export async function atualizarSessao() {
  const s = await api.get('/api/sessao');
  sessao.usuario = s.usuario;
  sessao.restrita = s.restrita;
  return sessao;
}
