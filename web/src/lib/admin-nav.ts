// Fonte única das seções de /admin e atalhos do submenu Administração (usada por Layout e AdminPage sem quebrar lazy-loading).
export type SecaoAdmin = 'visao' | 'escolas' | 'contas' | 'saude' | 'moderacao';
export type AbaGestaoId = `admin-${SecaoAdmin}` | 'escola';

export const SECOES_ADMIN: readonly { id: SecaoAdmin; rotulo: string; to: string }[] = [
  { id: 'visao', rotulo: 'Visão geral', to: '/admin' },
  { id: 'escolas', rotulo: 'Escolas', to: '/admin?aba=escolas' },
  { id: 'contas', rotulo: 'Contas', to: '/admin?aba=contas' },
  { id: 'saude', rotulo: 'Saúde', to: '/admin?aba=saude' },
  { id: 'moderacao', rotulo: 'Moderação', to: '/admin?aba=moderacao' }
];

export const SUBMENU_ADMIN: readonly {
  id: AbaGestaoId;
  rotulo: string;
  detalhe: string;
  to: string;
}[] = [
  { id: 'admin-visao', rotulo: 'Visão geral', detalhe: 'Métricas', to: '/admin' },
  { id: 'admin-escolas', rotulo: 'Escolas', detalhe: 'Cadastro', to: '/admin?aba=escolas' },
  { id: 'escola', rotulo: 'Painel das escolas', detalhe: 'Multi-escola', to: '/escola' },
  { id: 'admin-contas', rotulo: 'Contas', detalhe: 'Suporte', to: '/admin?aba=contas' },
  { id: 'admin-saude', rotulo: 'Saúde', detalhe: 'Erros', to: '/admin?aba=saude' }
];

export function lerSecaoAdmin(raw: string | null): SecaoAdmin {
  if (raw === 'escolas' || raw === 'contas' || raw === 'saude' || raw === 'moderacao') return raw;
  return 'visao';
}
