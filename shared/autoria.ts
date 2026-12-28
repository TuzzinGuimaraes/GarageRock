// Informações de autoria, recursos do app e link do portfólio do Garage Rock.

export const URL_PORTFOLIO = 'https://artport-theta.vercel.app/';

export const AUTORIA = {
  autor: 'Artur Guimarães',
  convite: 'Está gostando do Garage Rock?',
  descricao:
    'Desenvolvido por Artur Guimarães. Conheça outros projetos, minha trajetória e meu currículo completo.',
  sobreProjeto:
    'Mural e agenda para bandas presenciais: encontre músicos por instrumento e região, organize ensaios, presenças e repertório em um só lugar.',
  cta: 'Ver portfólio'
} as const;

export const NOTA_RODAPE = 'Garage Rock · Formação de bandas presenciais e gestão de ensaios.';

export interface RecursoRodape {
  readonly nome: string;
  readonly para: string;
  readonly paraMenor?: string;
  readonly uso: string;
  readonly soAdulto: boolean;
}

// O Garage Rock não consome APIs externas de catálogo; a 2ª coluna reúne atalhos reais do próprio app.
export const RECURSOS_APP: readonly RecursoRodape[] = [
  { nome: 'Mural de vagas', para: '/mural', uso: 'Bandas buscando músicos por região', soAdulto: true },
  { nome: 'Agenda de ensaios', para: '/ensaios', uso: 'Presenças, pauta e lembretes', soAdulto: false },
  {
    nome: 'Montar grupo',
    para: '/publicar',
    paraMenor: '/publicar?modo=fechada',
    uso: 'Organize seu grupo ou abra vagas',
    soAdulto: false
  },
  { nome: 'Instalar no celular', para: '/instalar', uso: 'App na tela inicial (Android e iPhone)', soAdulto: false }
] as const;
