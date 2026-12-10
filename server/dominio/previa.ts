// Prévia de link (ticket 14): o que o WhatsApp pode mostrar de uma Banda. Só dado público (nome, estilos, Região e
// Vagas abertas), e nada de Banda removida ou de Líder suspenso.
import crypto from 'node:crypto';
import { ErroHttp } from '../erros.js';
import { REGIOES, type Regiao } from '../../shared/catalogo.js';
import type { ServicoAnuncios } from './anuncios.js';

export interface BandaNaPrevia {
  id: number;
  titulo: string;
  estilos: string[];
  regiao: Regiao | null;
  /** Instrumentos das Vagas abertas, só se o Anúncio está no Mural. */
  vagas: string[];
  formacaoAberta: boolean;
  /** Muda quando muda o que a imagem mostra; vai na URL da imagem. */
  versao: string;
}

// Sobe quando o desenho da imagem mudar, para o cache das imagens antigas não valer mais.
const VERSAO_DO_DESENHO = 1;

export function versaoDaImagem(titulo: string, estilos: readonly string[], regiao: string | null): string {
  return crypto.createHash('sha256').update(JSON.stringify([VERSAO_DO_DESENHO, titulo, estilos, regiao])).digest('base64url').slice(0, 16);
}

// Anúncio inexistente ou id inválido valem como "nada a mostrar".
async function ouNada<T>(f: () => Promise<T>): Promise<T | null> {
  try { return await f(); } catch (e) {
    if (e instanceof ErroHttp && (e.status === 400 || e.status === 404)) return null;
    throw e;
  }
}

export function criarPrevia({ anuncios }: { anuncios: ServicoAnuncios }) {
  type LinhaAnuncio = Awaited<ReturnType<ServicoAnuncios['carregar']>>;

  async function montar(a: LinhaAnuncio) {
    const listaVagas = await anuncios.vagasDe(a.id);
    const sit = await anuncios.situacao(a, listaVagas);
    const estilos = JSON.parse(a.estilos) as string[];
    const regiao = REGIOES.find(r => r === a.regiao) ?? null;
    const banda: BandaNaPrevia = {
      id: a.id,
      titulo: a.titulo,
      estilos,
      regiao,
      vagas: sit.visivel ? [...new Set(listaVagas.filter(v => v.aberta).map(v => v.instrumento))] : [],
      formacaoAberta: sit.visivel && Boolean(a.formacaoAberta),
      versao: versaoDaImagem(a.titulo, estilos, regiao)
    };
    return { banda, sit };
  }

  return {
    /** Anúncio no Mural agora. Fora dele (pausado, expirado, Banda fechada, removido, Líder suspenso), nada. */
    async doAnuncio(id: string): Promise<BandaNaPrevia | null> {
      const a = await ouNada(() => anuncios.carregar(id));
      if (!a) return null;
      const { banda, sit } = await montar(a);
      return sit.visivel ? banda : null;
    },

    /** Link da banda válido, também de Banda fechada: quem tem o link já pode ver a Banda. */
    async doLinkDaBanda(token: string): Promise<BandaNaPrevia | null> {
      const r = await ouNada(() => anuncios.bandaDoLink(token));
      return r ? (await montar(r.a)).banda : null;
    },

    /**
     * Banda para a imagem: no Mural, sempre; fora dele, só com a versão certa na URL, que só sai na prévia do Link da
     * banda. Assim o id não revela o nome de uma Banda fechada. Removida ou de Líder suspenso, nunca.
     */
    async paraImagem(id: unknown, versao: string | undefined): Promise<{ banda: BandaNaPrevia; versaoCerta: boolean } | null> {
      // Id inválido segue como 400; Anúncio que não existe recebe a imagem padrão.
      const a = await anuncios.carregar(id).catch((e: unknown) => {
        if (e instanceof ErroHttp && e.status === 404) return null;
        throw e;
      });
      if (!a) return null;
      const { banda, sit } = await montar(a);
      if (sit.estado === 'removido' || sit.estado === 'suspenso') return null;
      const versaoCerta = versao === banda.versao;
      return sit.visivel || versaoCerta ? { banda, versaoCerta } : null;
    }
  };
}

export type ServicoPrevia = ReturnType<typeof criarPrevia>;
