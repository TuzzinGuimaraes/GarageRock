// Alerta de vaga nova (ticket 13): quem ligou "Avise-me de vagas" recebe um Aviso quando abre uma Vaga no seu
// instrumento, na Região da Banda e compatível com o seu Nível. Sai um Aviso por Vaga, que não se repete para a mesma
// pessoa em 24 horas (fechar e reabrir a Vaga); o push de vagas sai no máximo uma vez a cada 24 horas por pessoa,
// conferido no envio, depois do commit.
import { and, count, eq, gt, inArray, isNotNull, isNull, lte, ne, or } from 'drizzle-orm';
import { avisos, bloqueios, contatos, usuarios, vagas } from '../db/schema.js';
import { json } from './comum.js';
import type { Banco } from '../db/index.js';
import type { LinhaBanda, ServicoBanda } from './banda.js';
import type { CargaPush } from '../push.js';
import type { ServicoAvisos } from './avisos.js';
import { NIVEL_QUALQUER } from '../../shared/catalogo.js';

const DIA = 86_400_000;
/** Intervalo mínimo entre dois pushes de vagas para a mesma pessoa. */
export const INTERVALO_PUSH_VAGAS = DIA;
/** Intervalo mínimo entre dois Avisos da mesma Vaga para a mesma pessoa (fechar e reabrir não repete o Aviso). */
export const INTERVALO_AVISO_DA_VAGA = DIA;

type LinhaVaga = typeof vagas.$inferSelect;

/** Compatível: a Vaga aceita Qualquer nível ou pede o mesmo Nível do músico. */
export const nivelCompativel = (nivelDaVaga: string, nivelDoMusico: string) => nivelDaVaga === NIVEL_QUALQUER || nivelDaVaga === nivelDoMusico;

export function criarAlertaDeVagas({
  db,
  agora,
  banda: servicoBanda,
  avisos: servicoAvisos,
  enviarPush,
  aoFundo
}: {
  db: Banco;
  agora: () => number;
  banda: ServicoBanda;
  avisos: ServicoAvisos;
  enviarPush: (usuarioId: number, carga: CargaPush) => Promise<void>;
  aoFundo: (p: Promise<unknown>) => void;
}) {
  /** Envia o push de vagas a quem não recebeu um nas últimas 24 horas e ainda está com o alerta ligado. */
  async function pushDeVagas(usuarioId: number) {
    const t = agora();
    const marcados = await db.orm.update(usuarios)
      .set({ ultimoPushVagasEm: t })
      .where(and(
        eq(usuarios.id, usuarioId),
        eq(usuarios.alertaVagas, 1),
        isNull(usuarios.suspensoEm),
        or(isNull(usuarios.ultimoPushVagasEm), lte(usuarios.ultimoPushVagasEm, t - INTERVALO_PUSH_VAGAS))
      ))
      .returning({ id: usuarios.id });
    if (!marcados.length) return;
    // Vagas novas: os Avisos de vaga que a pessoa ainda não leu.
    const [{ n }] = await db.orm.select({ n: count() }).from(avisos)
      .where(and(eq(avisos.usuarioId, usuarioId), eq(avisos.tipo, 'vaga'), eq(avisos.lido, 0)));
    const total = Math.max(1, Number(n));
    await enviarPush(usuarioId, {
      titulo: total === 1 ? '1 Vaga nova para você' : `${total} Vagas novas para você`,
      corpo: 'Bandas da sua Região procuram o seu instrumento. Veja no Mural.',
      url: '/mural'
    });
  }

  return {
    /**
     * Grava, na transação em curso, um Aviso por Vaga compatível para cada pessoa com o alerta ligado (menos quem já
     * recebeu o da mesma Vaga nas últimas 24 horas) e agenda um só push por pessoa para depois do commit. Banda sem Região não dispara alerta. Ficam de fora o Líder, os Integrantes,
     * quem já tem Candidatura no Anúncio, quem tem Bloqueio com o Líder em qualquer sentido e conta suspensa.
     */
    async vagasAbertas(banda: LinhaBanda, abertas: LinhaVaga[]) {
      if (!banda.regiao || !abertas.length) return;
      const interessados = await db.orm.select({ id: usuarios.id, instrumentos: usuarios.instrumentos, nivel: usuarios.nivel })
        .from(usuarios)
        .where(and(
          eq(usuarios.alertaVagas, 1),
          eq(usuarios.regiao, banda.regiao),
          isNotNull(usuarios.nivel),
          isNull(usuarios.suspensoEm),
          ne(usuarios.id, banda.autorId)
        ));
      if (!interessados.length) return;

      const ids = interessados.map(u => u.id);
      const [daBanda, candidatos, bloqueados] = await Promise.all([
        servicoBanda.integrantes([banda]),
        db.orm.select({ id: contatos.interessadoId }).from(contatos)
          .where(and(eq(contatos.anuncioId, banda.id), inArray(contatos.interessadoId, ids))),
        db.orm.select({ de: bloqueios.bloqueadorId, para: bloqueios.bloqueadoId }).from(bloqueios)
          .where(or(eq(bloqueios.bloqueadorId, banda.autorId), eq(bloqueios.bloqueadoId, banda.autorId)))
      ]);
      const fora = new Set<number>([
        ...daBanda.get(banda.id)!.keys(),
        ...candidatos.map(c => c.id),
        ...bloqueados.map(b => (b.de === banda.autorId ? b.para : b.de))
      ]);

      const compativeis = interessados.filter(u => !fora.has(u.id)).flatMap(u => {
        const toca = json<string[]>(u.instrumentos, []);
        return abertas
          .filter(v => toca.includes(v.instrumento) && nivelCompativel(v.nivel, u.nivel!))
          .map(v => ({ evento: 'vaga-nova' as const, para: u.id, de: banda.autorId, anuncioId: banda.id, vagaId: v.id }));
      });
      if (!compativeis.length) return;
      // Quem já recebeu o Aviso desta Vaga nas últimas 24 horas não recebe outro.
      const recentes = await db.orm.select({ para: avisos.usuarioId, vagaId: avisos.vagaId }).from(avisos)
        .where(and(
          eq(avisos.tipo, 'vaga'),
          inArray(avisos.vagaId, abertas.map(v => v.id)),
          inArray(avisos.usuarioId, [...new Set(compativeis.map(l => l.para))]),
          gt(avisos.criadoEm, agora() - INTERVALO_AVISO_DA_VAGA)
        ));
      const avisado = new Set(recentes.map(r => `${r.para}:${r.vagaId}`));
      const linhas = compativeis.filter(l => !avisado.has(`${l.para}:${l.vagaId}`));
      if (!linhas.length) return;
      await servicoAvisos.emitir(linhas, { push: false });
      const destinatarios = [...new Set(linhas.map(l => l.para))];
      db.depois(() => {
        for (const id of destinatarios) aoFundo(pushDeVagas(id));
      });
    }
  };
}

export type ServicoAlertaDeVagas = ReturnType<typeof criarAlertaDeVagas>;
