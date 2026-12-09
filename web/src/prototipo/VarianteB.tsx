// PROTÓTIPO DESCARTÁVEL: Variante B, "Palco Noturno" (dark-first, neon, casa de show).
// Estrutura: capa 16:9 com luz de palco, carrossel de destaque, aba central de Mural, linha do tempo no Início,
// triagem em etapas (stepper) e jornada em painéis de tela cheia.
import { useState } from 'react';
import { ArrowRight, Bell, Calendar, Check, Compass, House, MapPin, Mic, Users } from 'lucide-react';
import {
  ACAO, BANDAS, ENSAIO, NIVEIS, OUTROS_ENSAIOS, REGIOES, ROTULO_ESTADO, VAGAS_ROTULO, IconeInstrumento, corBanda, corBanda2, hash,
  nomeRegiaoCurto, ordenarPorRegiao, useCandidaturas, type Banda, type EstadoCand, type PropsTela, type Regiao, type Tela
} from './base.tsx';

function Capa({ b, mini }: { b: Banda; mini?: boolean }) {
  const h = hash(b.nome);
  const x = 20 + (h % 60);
  return (
    <div className={`b-capa${mini ? ' mini' : ''}`} role="img" aria-label={`Capa de ${b.nome}`}
      style={{ background: `radial-gradient(60% 90% at ${x}% 0%, ${corBanda(b)}cc, transparent 70%), radial-gradient(50% 80% at ${100 - x}% 100%, ${corBanda2(b)}99, transparent 70%), conic-gradient(from ${h % 90}deg at 50% -10%, #0000 0 30%, #fff2 38% 42%, #0000 50% 100%), #0B0A12` }}>
      <span aria-hidden>{b.nome.split(' ').map(s => s[0]).join('').slice(0, 3)}</span>
    </div>
  );
}

const Chip = ({ i, children }: { i?: string; children: React.ReactNode }) => <span className="b-chip">{i ? <IconeInstrumento nome={i} tamanho={16} /> : null}{children}</span>;

function Shell({ p, children }: { p: PropsTela; children: React.ReactNode }) {
  const visitante = p.tela === 'mural' || p.tela === 'banda';
  const itens: { t: Tela; nome: string; Ic: typeof House }[] = visitante
    ? [{ t: 'mural', nome: 'Mural', Ic: Compass }, { t: 'jornada', nome: 'Criar conta', Ic: Mic }]
    : [{ t: 'inicio', nome: 'Início', Ic: House }, { t: 'minha', nome: 'Minha banda', Ic: Users }, { t: 'mural', nome: 'Mural', Ic: Compass }, { t: 'inicio', nome: 'Ensaios', Ic: Calendar }, { t: 'inicio', nome: 'Avisos', Ic: Bell }];
  const ativo = (i: { t: Tela; nome: string }) => i.t === p.tela && (i.nome !== 'Ensaios' && i.nome !== 'Avisos') || (i.t === 'mural' && p.tela === 'banda');
  if (p.tela === 'jornada' && !p.desktop) return <div className="b-app"><main className="b-main">{children}</main></div>;
  return (
    <div className="b-app">
      {p.desktop ? (
        <nav className="b-trilho" aria-label="Principal">
          <b className="b-logo">GR</b>
          {itens.map(i => <button key={i.nome} type="button" className={`alvo${ativo(i) ? ' ativo' : ''}`} aria-current={ativo(i) ? 'page' : undefined} onClick={() => p.ir(i.t)}><i.Ic size={22} aria-hidden /><span>{i.nome}</span></button>)}
        </nav>
      ) : null}
      <main className="b-main">{children}</main>
      {p.desktop ? null : (
        <nav className={`b-abas n${itens.length}`} aria-label="Principal">
          {itens.map(i => (
            <button key={i.nome} type="button" className={`alvo${ativo(i) ? ' ativo' : ''}${i.nome === 'Mural' ? ' centro' : ''}`} aria-current={ativo(i) ? 'page' : undefined} onClick={() => p.ir(i.t)}>
              <i.Ic size={i.nome === 'Mural' ? 26 : 22} aria-hidden /><span>{i.nome}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function CartaoBanda({ b, p, regiao, destaque }: { b: Banda; p: PropsTela; regiao: Regiao; destaque?: boolean }) {
  return (
    <button type="button" className={`b-cartao${destaque ? ' destaque' : ''}`} onClick={() => p.ir('banda')} aria-label={`Abrir ${b.nome}`}>
      <Capa b={b} />
      <div className="b-cartao-info">
        <div className="b-linha">{b.regiao === regiao ? <span className="b-vivo">● Na sua Região</span> : null}<span><MapPin size={14} aria-hidden /> {nomeRegiaoCurto(b.regiao)}</span></div>
        <h3>{b.nome}</h3>
        <div className="b-chips">{b.aberta ? <Chip>Qualquer instrumento</Chip> : b.vagas.map(v => <Chip key={v.instrumento} i={v.instrumento}>{v.instrumento}</Chip>)}</div>
      </div>
    </button>
  );
}

function Mural({ p }: { p: PropsTela }) {
  const [regiao, setRegiao] = useState<Regiao>('Asa Norte / Plano Piloto');
  const lista = ordenarPorRegiao(regiao);
  return (
    <>
      <header className="b-hero">
        <p className="b-kicker">MURAL · BRASÍLIA</p>
        <h1>Bandas procurando <em>você</em>.</h1>
        <p>Veja quem está formando banda perto de você, candidate-se com um toque e combine o primeiro ensaio. Sem match, sem diretório de pessoas.</p>
      </header>
      <div className="b-regioes" role="group" aria-label="Ordenar por Região">
        {REGIOES.map(r => <button key={r} type="button" className={`alvo${r === regiao ? ' ativo' : ''}`} aria-pressed={r === regiao} onClick={() => setRegiao(r)}>{nomeRegiaoCurto(r)}</button>)}
      </div>
      <section className="b-carrossel" aria-label="Destaques">
        {lista.slice(0, 1).map(b => <CartaoBanda key={b.id} b={b} p={p} regiao={regiao} destaque />)}
      </section>
      <h2 className="b-sec">Mais bandas</h2>
      <section className="b-grade">{lista.slice(1).map(b => <CartaoBanda key={b.id} b={b} p={p} regiao={regiao} />)}</section>
    </>
  );
}

function Detalhe({ p }: { p: PropsTela }) {
  const b = BANDAS[0]!;
  const [enviado, setEnviado] = useState(false);
  return (
    <div className="b-detalhe">
      <div className="b-hero-capa">
        <Capa b={b} />
        <button type="button" className="b-voltar alvo" onClick={() => p.ir('mural')} aria-label="Voltar ao Mural">←</button>
        <div className="b-hero-texto"><h1>{b.nome}</h1><p>{b.estilos.join(' · ')} · {nomeRegiaoCurto(b.regiao)}</p></div>
      </div>
      <div className="b-detalhe-corpo">
        <section><p className="b-texto">{b.descricao}</p><p className="b-meta"><Calendar size={16} aria-hidden /> {b.frequencia} · {b.objetivo}</p></section>
        <section>
          <h2 className="b-sec">Vagas abertas</h2>
          <div className="b-vagas">
            {b.vagas.map(v => <div key={v.instrumento} className="b-vaga"><span className="b-vaga-ic"><IconeInstrumento nome={v.instrumento} tamanho={28} /></span><b>{v.instrumento}</b><small>{v.nivel}</small></div>)}
          </div>
        </section>
        <section>
          <h2 className="b-sec">Formação</h2>
          <div className="b-formacao">{b.formacao.map(f => <div key={f.nome}><span className="b-avatar"><IconeInstrumento nome={f.instrumento} tamanho={20} /></span><b>{f.nome}</b><small>{f.instrumento}</small></div>)}</div>
        </section>
      </div>
      <div className="b-cta-fixo">
        {enviado ? <p className="b-ok" role="status"><Check size={18} aria-hidden /> Candidatura enviada. Avisamos quando a Lia responder.</p>
          : <button type="button" className="b-botao alvo" onClick={() => setEnviado(true)}>Candidatar-se <ArrowRight size={20} /></button>}
      </div>
    </div>
  );
}

function Inicio({ p }: { p: PropsTela }) {
  const c = useCandidaturas();
  return (
    <div className="b-inicio">
      <h1 className="b-ola">Fala, Lia <small>Os Ruídos</small></h1>
      <section className="b-proximo" aria-label="Próximo ensaio">
        <span className="b-vivo">● Em 4 dias</span>
        <h2>{ENSAIO.tipo}</h2>
        <p className="b-hora">{ENSAIO.quando.replace(' · ', ' às ')}</p>
        <p><MapPin size={14} aria-hidden /> {ENSAIO.local}</p>
        <div className="b-chips">{ENSAIO.presenca.map(x => <Chip key={x.nome}><Check size={14} aria-hidden /> {x.nome}</Chip>)}</div>
        <button type="button" className="b-botao alvo">Ver pauta <ArrowRight size={20} /></button>
      </section>
      <section>
        <h2 className="b-sec">Linha do tempo</h2>
        <ol className="b-tempo">
          <li><span className="b-ponto hoje" /><b>Hoje</b><span>{c.lista.filter(x => x.estado === 'pendente').length} candidatura esperando você</span><button type="button" className="b-link alvo" onClick={() => p.ir('minha')}>Triar</button></li>
          <li><span className="b-ponto" /><b>Sáb 13/12</b><span>{ENSAIO.tipo} · {ENSAIO.hora}</span></li>
          {OUTROS_ENSAIOS.map(e => <li key={e.quando}><span className="b-ponto" /><b>{e.quando.split(' · ')[0]}</b><span>{e.tipo} · {e.quando.split(' · ')[1]}</span></li>)}
        </ol>
      </section>
    </div>
  );
}

const ETAPAS: { e: EstadoCand; n: string }[] = [{ e: 'pendente', n: 'Pendente' }, { e: 'aprovada', n: 'Aprovada' }, { e: 'tryout', n: 'Tryout' }, { e: 'efetivada', n: 'Integrante' }];

function Minha({ p }: { p: PropsTela }) {
  const c = useCandidaturas();
  const [aba, setAba] = useState('Candidatos');
  const [sel, setSel] = useState('duda');
  const atual = c.lista.find(x => x.id === sel)!;
  const Cartao = ({ x }: { x: typeof atual }) => {
    const idx = ETAPAS.findIndex(s => s.e === x.estado);
    return (
      <article className="b-cand">
        <div className="b-linha"><span className="b-avatar grande"><IconeInstrumento nome={x.instrumento} tamanho={26} /></span><div><h3>{x.nome}</h3><small>{x.instrumento} · {x.nivel} · {nomeRegiaoCurto(x.regiao)}</small></div></div>
        <p className="b-texto">“{x.frase}”</p>
        <ol className="b-stepper" aria-label="Etapas">{ETAPAS.map((s, i) => <li key={s.e} className={i < idx ? 'feito' : i === idx ? 'atual' : ''}><span />{s.n}</li>)}</ol>
        <p className="b-meta">{ROTULO_ESTADO[x.estado]}</p>
        {ACAO[x.estado] ? <button type="button" className="b-botao alvo" onClick={() => c.avancar(x.id)}>{ACAO[x.estado]} <ArrowRight size={20} /></button> : null}
        {x.estado === 'pendente' ? <button type="button" className="b-link alvo" onClick={() => c.recusar(x.id)}>Recusar</button> : null}
      </article>
    );
  };
  const Abas = (
    <div className="b-segmentos" role="tablist">
      {['Candidatos', 'Vagas', 'Banda'].map(a => <button key={a} type="button" role="tab" aria-selected={aba === a} className={`alvo${aba === a ? ' ativo' : ''}`} onClick={() => setAba(a)}>{a}</button>)}
    </div>
  );
  const vagas = <div className="b-vagas">{BANDAS[0]!.vagas.map(v => <div key={v.instrumento} className="b-vaga"><span className="b-vaga-ic"><IconeInstrumento nome={v.instrumento} tamanho={28} /></span><b>{v.instrumento}</b><small>{v.nivel}</small></div>)}</div>;
  if (p.desktop) {
    return (
      <div className="b-minha-d">
        <section className="b-painel"><h1>Os Ruídos</h1>{Abas}
          <ul className="b-lista">{c.lista.map(x => <li key={x.id}><button type="button" className={`alvo${sel === x.id ? ' ativo' : ''}`} onClick={() => setSel(x.id)}><b>{x.nome}</b><small>{x.instrumento} · {ROTULO_ESTADO[x.estado]}</small></button></li>)}</ul>
        </section>
        <section className="b-painel"><Cartao x={atual} /></section>
        <section className="b-painel"><h2 className="b-sec">Vagas</h2>{vagas}<h2 className="b-sec">Conversa</h2><p className="b-meta">Selecione “{atual.nome}” e responda sem sair da triagem.</p></section>
      </div>
    );
  }
  return (
    <div className="b-minha">
      <h1>Os Ruídos</h1>{Abas}
      {aba === 'Candidatos' ? c.lista.map(x => <Cartao key={x.id} x={x} />) : aba === 'Vagas' ? vagas : <p className="b-texto">Lia (Guitarra), Caio (Baixo). Duas Vagas abertas.</p>}
    </div>
  );
}

function Jornada({ p }: { p: PropsTela }) {
  const [intencao, setIntencao] = useState('');
  const [regiao, setRegiao] = useState<Regiao>('Asa Norte / Plano Piloto');
  const [nivel, setNivel] = useState('Iniciante');
  const [ok, setOk] = useState('');
  const bandas = ordenarPorRegiao(regiao).filter(b => b.aberta || b.vagas.some(v => v.nivel === 'Qualquer nível' || v.nivel === nivel));
  const P1 = (
    <section className="b-tela"><p className="b-kicker">BEM-VINDO</p><h2>O que você quer fazer?</h2>
      {[['Achar uma banda', Compass], ['Completar a minha banda', Users], ['Organizar a minha banda', Calendar]].map(([t, Ic]) => {
        const I = Ic as typeof Compass;
        return <button key={t as string} type="button" className={`b-tile alvo${intencao === t ? ' ativo' : ''}`} onClick={() => { setIntencao(t as string); if (!p.desktop) p.setPasso(2); }}><I size={26} aria-hidden /><b>{t as string}</b></button>;
      })}
    </section>);
  const P2 = (
    <section className="b-tela"><p className="b-kicker">MURAL DA SUA REGIÃO</p><h2>Bandas para você</h2>
      <div className="b-regioes">{REGIOES.map(r => <button key={r} type="button" className={`alvo${r === regiao ? ' ativo' : ''}`} aria-pressed={r === regiao} onClick={() => setRegiao(r)}>{nomeRegiaoCurto(r)}</button>)}</div>
      <div className="b-regioes">{NIVEIS.map(n => <button key={n} type="button" className={`alvo${n === nivel ? ' ativo' : ''}`} aria-pressed={n === nivel} onClick={() => setNivel(n)}>{n}</button>)}</div>
      {bandas.map(b => <div key={b.id} className="b-mini"><button type="button" className="b-cartao alvo" onClick={() => p.setPasso(3)}><Capa b={b} mini /><div className="b-cartao-info"><h3>{b.nome}</h3><small>{nomeRegiaoCurto(b.regiao)} · {VAGAS_ROTULO(b)}</small></div></button></div>)}
      <button type="button" className="b-link alvo" onClick={() => p.setPasso(4)}>Nada serve? Estou disponível</button>
    </section>);
  const P3 = (
    <section className="b-tela"><p className="b-kicker">CANDIDATURA</p><h2>Os Ruídos procura Voz</h2><Capa b={BANDAS[0]!} />
      <Chip i="Voz">Voz · aceita Iniciante</Chip>
      {ok === 'cand' ? <p className="b-ok" role="status"><Check size={18} aria-hidden /> Candidatura enviada</p> : <button type="button" className="b-botao alvo" onClick={() => setOk('cand')}>Candidatar-se <ArrowRight size={20} /></button>}
      <button type="button" className="b-link alvo" onClick={() => p.setPasso(4)}>Ou: Estou disponível</button>
    </section>);
  const P4 = (
    <section className="b-tela"><p className="b-kicker">ESTOU DISPONÍVEL</p><h2>Deixe as bandas te chamarem</h2>
      <p className="b-texto">Só Líderes com Vaga no seu instrumento veem. Não é perfil público.</p>
      <label className="b-campo">Instrumento<select className="alvo"><option>Voz</option><option>Bateria</option></select></label>
      <label className="b-campo">Frase<input className="alvo" defaultValue="Canto no coral, quero tentar rock." /></label>
      <div className="b-chips"><Chip>{nivel}</Chip><Chip><MapPin size={14} aria-hidden /> {nomeRegiaoCurto(regiao)}</Chip></div>
      {ok === 'disp' ? <p className="b-ok" role="status"><Check size={18} aria-hidden /> Você está disponível por 30 dias</p> : <button type="button" className="b-botao alvo" onClick={() => setOk('disp')}>Publicar</button>}
    </section>);
  if (p.desktop) return <div className="b-jornada-d">{P1}<span className="b-seta" aria-hidden><ArrowRight /></span>{P2}<span className="b-seta" aria-hidden><ArrowRight /></span>{p.passo >= 4 ? P4 : P3}</div>;
  return (
    <div className="b-jornada">
      <div className="b-pontos" aria-label={`Passo ${Math.min(p.passo, 3)} de 3`}>{[1, 2, 3].map(n => <span key={n} className={n <= Math.min(p.passo, 3) ? 'on' : ''} />)}</div>
      {p.passo === 1 ? P1 : p.passo === 2 ? P2 : p.passo === 3 ? P3 : P4}
      {p.passo > 1 ? <button type="button" className="b-link alvo" onClick={() => p.setPasso(p.passo === 4 ? 2 : p.passo - 1)}>← Voltar</button> : null}
    </div>
  );
}

export function VarianteB(p: PropsTela) {
  const corpo = { mural: <Mural p={p} />, banda: <Detalhe p={p} />, inicio: <Inicio p={p} />, minha: <Minha p={p} />, jornada: <Jornada p={p} /> }[p.tela];
  return <Shell p={p}>{corpo}</Shell>;
}
