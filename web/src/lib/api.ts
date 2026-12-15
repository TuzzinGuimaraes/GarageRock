// Cliente HTTP tipado e chaves centralizadas do TanStack Query.
export class ErroApi extends Error {
  status: number;
  codigo?: string;

  constructor(status: number, mensagem: string, codigo?: string) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

async function pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const opcoes: RequestInit = { method: metodo, headers: {}, credentials: 'same-origin' };
  if (metodo !== 'GET') {
    (opcoes.headers as Record<string, string>)['content-type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo ?? {});
  }
  let r: Response;
  try {
    r = await fetch(caminho, opcoes);
  } catch {
    throw new ErroApi(0, 'Sem conexão. Verifique a internet e tente de novo.');
  }
  const dados = (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
  if (!r.ok) throw new ErroApi(r.status, dados?.erro || 'Não foi possível concluir.', dados?.codigo);
  return dados as T;
}

export const api = {
  get: <T>(c: string) => pedir<T>('GET', c),
  post: <T = { ok: boolean }>(c: string, b?: unknown) => pedir<T>('POST', c, b),
  put: <T = { ok: boolean }>(c: string, b?: unknown) => pedir<T>('PUT', c, b),
  patch: <T = { ok: boolean }>(c: string, b?: unknown) => pedir<T>('PATCH', c, b),
  del: <T = { ok: boolean }>(c: string, b?: unknown) => pedir<T>('DELETE', c, b)
};

export const qk = {
  sessao: ['sessao'] as const,
  contagens: ['contagens'] as const,
  anuncios: (instrumento: string, estilo: string, regiao: string) => ['anuncios', instrumento, estilo, regiao] as const,
  anuncio: (id: string | number) => ['anuncio', String(id)] as const,
  meusAnuncios: ['meus-anuncios'] as const,
  vinculos: ['vinculos'] as const,
  interessados: (id: string | number) => ['interessados', String(id)] as const,
  avisos: ['avisos'] as const,
  conversas: ['conversas'] as const,
  conversa: (id: string | number) => ['conversa', String(id)] as const,
  meuPerfil: ['perfil', 'meu'] as const,
  perfil: (id: string | number) => ['perfil', String(id)] as const,
  bloqueios: ['bloqueios'] as const,
  pushAtivo: ['push-ativo'] as const,
  outrasSessoes: ['outras-sessoes'] as const,
  adminDenuncias: (estado: string) => ['admin-denuncias', estado] as const,
  convite: (token: string) => ['convite', token] as const,
  conviteBanda: (token: string) => ['convite-banda', token] as const,
  ensaios: ['ensaios'] as const,
  enquetes: ['ensaios-enquetes'] as const,
  estouDisponivel: ['estou-disponivel'] as const,
  disponiveis: (bandaId: string | number, vagaId: string | number) => ['disponiveis', String(bandaId), String(vagaId)] as const,
  minhasEscolasSalas: ['minhas-escolas-salas'] as const,
  adminEscolas: ['admin-escolas'] as const,
  escolaMinhas: ['escola-minhas'] as const,
  escolaVisaoGeral: (id: number) => ['escola', id, 'visao-geral'] as const,
  escolaReservas: (id: number, status: string) => ['escola', id, 'reservas', status] as const,
  escolaAgenda: (id: number, semana: string) => ['escola', id, 'agenda', semana] as const,
  escolaSalas: (id: number) => ['escola', id, 'salas'] as const,
  escolaAlunos: (id: number) => ['escola', id, 'alunos'] as const,
  escolaGestores: (id: number) => ['escola', id, 'gestores'] as const
};

export function erroDe(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'Não foi possível concluir. Tente de novo.';
}
