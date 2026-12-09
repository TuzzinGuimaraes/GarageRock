// PROTÓTIPO DESCARTÁVEL: Variante A, "Cartaz de Rua" (lambe-lambe / xerox).
// Estrutura: menu tipográfico, cartazes colados em coluna (mural em "parede"), ingresso de ensaio, fichas de triagem.
import { useState } from 'react';
import { ArrowRight, Calendar, Compass, House, Mic, Users } from 'lucide-react';
import {
  ACAO, BANDAS, ENSAIO, NIVEIS, OUTROS_ENSAIOS, REGIOES, ROTULO_ESTADO, VAGAS_ROTULO, IconeInstrumento, corBanda, hash,
  nomeRegiaoCurto, ordenarPorRegiao, useCandidaturas, type Banda, type PropsTela, type Regiao, type Tela
} from './base.tsx';

function Capa({ b, alta }: { b: Banda; alta?: boolean }) {
  const r = (hash(b.nome) % 9) - 4;
  const [linha1, ...resto] = b.nome.toUpperCase().split(' ');
  return (
    <div className={`a-capa${alta ? ' alta' : ''}`} style={{ background: corBanda(b) }} role="img" aria-label={`Capa de ${b.nome}`}>
      <div className="a-capa-texto" style={{ transform: `rotate(${r}deg)` }}>
        <span>{linha1}</span>{resto.length ? <span>{resto.join(' ')}</span> : null}
      </div>
      <small>{b.estilos.join(' / ').toUpperCase()}</small>
    </div>
  );
}

const Carimbo = ({ children }: { children: string }) => <span className="a-carimbo">{children}</span>;

function Shell({ p, children }: { p: PropsTela; children: React.ReactNode }) {
  const visitante = p.tela === 'mural' || p.tela === 'banda';
  const itens: { t: Tela; nome: string; Ic: typeof House }[] = visitante
    ? [{ t: 'mural', nome: 'Mural', Ic: Compass }, { t: 'jornada', nome: 'Criar conta', Ic: Mic }]
    : [{ t: 'inicio', nome: 'Início', Ic: House }, { t: 'mural', nome: 'Mural', Ic: Compass }, { t: 'minha', nome: 'Minha banda', Ic: Users }];
  const ativo = (t: Tela) => t === p.tela || (t === 'mural' && p.tela === 'banda');
  if (p.tela === 'jornada' && !p.desktop) return <div className="a-app"><header className="a-topo"><b>GARAGE ROCK</b></header><main className="a-main">{children}</main></div>;
  return (
    <div className="a-app">
      {p.desktop ? (
        <nav className="a-lateral" aria-label="Principal">
          <b className="a-marca">GARAGE<br />ROCK</b>
          {itens.map(i => <button key={i.t} type="button" className={ativo(i.t) ? 'ativo' : ''} aria-current={ativo(i.t) ? 'page' : undefined} onClick={() => p.ir(i.t)}>{i.nome}</button>)}
          <small>Brasília · piloto</small>
        </nav>
      ) : <header className="a-topo"><b>GARAGE ROCK</b><span>BSB</span></header>}
      <main className="a-main">{children}</main>
      {p.desktop ? null : (
        <nav className="a-abas" aria-label="Principal">
          {itens.map(i => (
            <button key={i.t} type="button" className={`alvo${ativo(i.t) ? ' ativo' : ''}`} aria-current={ativo(i.t) ? 'page' : undefined} onClick={() => p.ir(i.t)}>
              <i.Ic size={20} strokeWidth={2.5} aria-hidden /><span>{i.nome}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function CartazMural({ b, p, regiao }: { b: Banda; p: PropsTela; regiao: Regiao }) {
  const r = (hash(b.id) % 3) - 1;
  return (
    <article className="a-cartaz" style={{ transform: `rotate(${r * 0.8}deg)` }}>
      <button type="button" className="a-cartaz-abre" onClick={() => p.ir('banda')} aria-label={`Abrir ${b.nome}`}>
        <Capa b={b} />
      </button>
      <div className="a-cartaz-corpo">
        <div className="a-linha">{b.regiao === regiao ? <Carimbo>NA SUA REGIÃO</Carimbo> : null}<span className="a-mono">{nomeRegiaoCurto(b.regiao)}</span></div>
        <h3>{b.nome}</h3>
        <p className="a-mono">{b.frequencia}</p>
        <div className="a-procura">
          {b.aberta ? <Carimbo>PROCURA QUALQUER INSTRUMENTO</Carimbo> : b.vagas.map(v => <Carimbo key={v.instrumento}>{`PROCURA ${v.instrumento}`}</Carimbo>)}
        </div>
        <button type="button" className="a-botao alvo" onClick={() => p.ir('banda')}>Ver cartaz <ArrowRight size={18} /></button>
      </div>
    </article>
  );
}

function Mural({ p }: { p: PropsTela }) {
  const [regiao, setRegiao] = useState<Regiao>('Asa Norte / Plano Piloto');
  return (
    <>
      <section className="a-chamada">
        <h1>ACHE SUA BANDA.<br /><mark>TOQUE AO VIVO.</mark></h1>
        <p>Mural público de bandas de Brasília que procuram músicos. Sem match e sem algoritmo: você vê o cartaz, se candidata e conversa com a banda.</p>
        <label className="a-regiao">
          <span className="a-mono">ORDENAR POR REGIÃO</span>
          <select className="alvo" value={regiao} onChange={e => setRegiao(e.target.value as Regiao)}>{REGIOES.map(r => <option key={r}>{r}</option>)}</select>
        </label>
      </section>
      <section className="a-parede" aria-label="Bandas procurando músicos">
        {ordenarPorRegiao(regiao).map(b => <CartazMural key={b.id} b={b} p={p} regiao={regiao} />)}
      </section>
    </>
  );
}

function Detalhe({ p }: { p: PropsTela }) {
  const b = BANDAS[0]!;
  const [enviado, setEnviado] = useState(false);
  const cta = enviado
    ? <p className="a-ok" role="status">CANDIDATURA ENVIADA. A Lia responde por aqui.</p>
    : <button type="button" className="a-botao grande alvo" onClick={() => setEnviado(true)}>Candidatar-se <ArrowRight size={22} /></button>;
  return (
    <div className="a-detalhe">
      <button type="button" className="a-voltar alvo" onClick={() => p.ir('mural')}>← Mural</button>
      <Capa b={b} alta />
      <div className="a-detalhe-corpo">
        <div>
          <h1>{b.nome}</h1>
          <p className="a-mono">{b.estilos.join(' · ')} · {nomeRegiaoCurto(b.regiao)} · {b.frequencia}</p>
          <p className="a-texto">{b.descricao}</p>
          <h2>PROCURA</h2>
          <ul className="a-vagas">
            {b.vagas.map(v => (
              <li key={v.instrumento}><IconeInstrumento nome={v.instrumento} tamanho={26} traco={2.5} /><b>{v.instrumento.toUpperCase()}</b><span className="a-mono">{v.nivel}</span></li>
            ))}
          </ul>
          <h2>ELENCO</h2>
          <ul className="a-elenco">
            {b.formacao.map(f => <li key={f.nome}><IconeInstrumento nome={f.instrumento} tamanho={18} traco={2.5} /> {f.nome} <span className="a-mono">{f.instrumento}</span></li>)}
          </ul>
        </div>
        <aside className="a-cta">
          <span className="a-mono">Objetivo: {b.objetivo}</span>
          {cta}
          <small>Sem escrever nada. Só toque em candidatar.</small>
        </aside>
      </div>
    </div>
  );
}

function Inicio({ p }: { p: PropsTela }) {
  const c = useCandidaturas();
  const pend = c.lista.filter(x => x.estado === 'pendente' || x.estado === 'tryout');
  return (
    <div className="a-inicio">
      <h1 className="a-sr">Início de Os Ruídos</h1>
      <section className="a-ingresso" aria-label="Próximo ensaio">
        <div className="a-ingresso-data"><span>{ENSAIO.dia}</span><b>{ENSAIO.diaNum}</b><span>{ENSAIO.mes}</span></div>
        <div className="a-ingresso-info">
          <span className="a-mono">PRÓXIMO ENSAIO · {ENSAIO.tipo.toUpperCase()}</span>
          <h2>{ENSAIO.hora} às {ENSAIO.fim}</h2>
          <p>{ENSAIO.local}</p>
          <p className="a-mono">Presença: {ENSAIO.presenca.map(x => `${x.nome} ${x.r}`).join(' · ')}</p>
          <ul>{ENSAIO.pauta.map(x => <li key={x}>✕ {x}</li>)}</ul>
          <button type="button" className="a-botao alvo">Abrir pauta <ArrowRight size={18} /></button>
        </div>
      </section>
      <section className="a-lateral-dir">
        <h2 className="a-titulo">PRECISA DE VOCÊ</h2>
        {pend.map(x => (
          <button key={x.id} type="button" className="a-faixa alvo" onClick={() => p.ir('minha')}>
            <b>{x.nome}</b><span>{x.instrumento} · {ROTULO_ESTADO[x.estado]}</span><ArrowRight size={18} />
          </button>
        ))}
        <h2 className="a-titulo">DEPOIS DISSO</h2>
        {OUTROS_ENSAIOS.map(e => <p key={e.quando} className="a-faixa leve"><Calendar size={16} aria-hidden /> <span>{e.quando}</span> <span className="a-mono">{e.local}</span></p>)}
      </section>
    </div>
  );
}

function Minha({ p }: { p: PropsTela }) {
  const c = useCandidaturas();
  const [sel, setSel] = useState('duda');
  const atual = c.lista.find(x => x.id === sel)!;
  const Ficha = ({ x, grande }: { x: typeof atual; grande?: boolean }) => (
    <article className={`a-ficha${grande ? ' grande' : ''}`}>
      <div className="a-linha"><IconeInstrumento nome={x.instrumento} tamanho={28} traco={2.5} /><h3>{x.nome}</h3></div>
      <p className="a-mono">{x.instrumento} · {x.nivel} · {nomeRegiaoCurto(x.regiao)}</p>
      <p className="a-texto">“{x.frase}”</p>
      <Carimbo>{ROTULO_ESTADO[x.estado].toUpperCase()}</Carimbo>
      <div className="a-acoes">
        {ACAO[x.estado] ? <button type="button" className="a-botao alvo" onClick={() => c.avancar(x.id)}>{ACAO[x.estado]} <ArrowRight size={18} /></button> : <p className="a-ok">{x.estado === 'efetivada' ? 'JÁ É DA BANDA' : 'RECUSADA'}</p>}
        {x.estado === 'pendente' ? <button type="button" className="a-link alvo" onClick={() => c.recusar(x.id)}>Recusar</button> : null}
        <button type="button" className="a-link alvo">Conversa</button>
      </div>
    </article>
  );
  return (
    <div className="a-minha">
      <h1 className="a-titulo grande">TRIAGEM · OS RUÍDOS</h1>
      <p className="a-mono">Vaga de Voz e Bateria · {c.lista.length} candidatos</p>
      {p.desktop ? (
        <div className="a-duas">
          <ul className="a-lista" aria-label="Candidatos">
            {c.lista.map(x => <li key={x.id}><button type="button" className={`alvo${sel === x.id ? ' ativo' : ''}`} onClick={() => setSel(x.id)}><b>{x.nome}</b><span>{x.instrumento} · {ROTULO_ESTADO[x.estado]}</span></button></li>)}
          </ul>
          <Ficha x={atual} grande />
        </div>
      ) : <div className="a-pilha">{c.lista.map(x => <Ficha key={x.id} x={x} />)}</div>}
      <button type="button" className="a-link alvo" onClick={c.reiniciar}>Reiniciar estados do protótipo</button>
    </div>
  );
}

function Jornada({ p }: { p: PropsTela }) {
  const [intencao, setIntencao] = useState('');
  const [regiao, setRegiao] = useState<Regiao>('Asa Norte / Plano Piloto');
  const [nivel, setNivel] = useState('Iniciante');
  const [ok, setOk] = useState('');
  const bandas = ordenarPorRegiao(regiao).filter(b => b.aberta || b.vagas.some(v => v.nivel === 'Qualquer nível' || v.nivel === nivel));
  const passos = p.passo;
  const P1 = (
    <section className="a-passo"><b className="a-num">1</b><h2>O QUE VOCÊ QUER?</h2>
      <p className="a-mono">Conta criada. Falta só isto:</p>
      {['Achar uma banda', 'Completar a minha banda', 'Organizar a minha banda'].map(t => (
        <button key={t} type="button" className={`a-opcao alvo${intencao === t ? ' ativo' : ''}`} onClick={() => { setIntencao(t); if (!p.desktop) p.setPasso(2); }}>{t}</button>
      ))}
    </section>);
  const P2 = (
    <section className="a-passo"><b className="a-num">2</b><h2>BANDAS PERTO DE VOCÊ</h2>
      <div className="a-filtros">
        <select className="alvo" aria-label="Região" value={regiao} onChange={e => setRegiao(e.target.value as Regiao)}>{REGIOES.map(r => <option key={r}>{r}</option>)}</select>
        <select className="alvo" aria-label="Nível" value={nivel} onChange={e => setNivel(e.target.value)}>{NIVEIS.map(n => <option key={n}>{n}</option>)}</select>
      </div>
      <p className="a-mono">Aceitam {nivel.toLowerCase()} · {nomeRegiaoCurto(regiao)} primeiro</p>
      {bandas.map(b => (
        <button key={b.id} type="button" className="a-faixa alvo" onClick={() => p.setPasso(3)}>
          <b>{b.nome}</b><span>{nomeRegiaoCurto(b.regiao)} · {VAGAS_ROTULO(b)}</span><ArrowRight size={18} />
        </button>
      ))}
      <button type="button" className="a-link alvo" onClick={() => p.setPasso(4)}>Não achei: Estou disponível</button>
    </section>);
  const P3 = (
    <section className="a-passo"><b className="a-num">3</b><h2>CANDIDATE-SE</h2>
      <Capa b={BANDAS[0]!} />
      <p className="a-mono">Vaga: Voz · aceita Iniciante</p>
      {ok === 'cand' ? <p className="a-ok" role="status">ENVIADO. Lia vai ver seu pedido.</p> : <button type="button" className="a-botao grande alvo" onClick={() => setOk('cand')}>Candidatar-se</button>}
      <button type="button" className="a-link alvo" onClick={() => p.setPasso(4)}>Ou: Estou disponível</button>
    </section>);
  const P4 = (
    <section className="a-passo"><b className="a-num">3</b><h2>ESTOU DISPONÍVEL</h2>
      <p className="a-mono">Bandas com Vaga para você podem te chamar. Não é perfil público.</p>
      <label className="a-campo">Instrumento<select className="alvo"><option>Voz</option><option>Bateria</option></select></label>
      <label className="a-campo">Frase<input className="alvo" defaultValue="Canto no coral, quero tentar rock." /></label>
      <p className="a-mono">{nivel} · {nomeRegiaoCurto(regiao)}</p>
      {ok === 'disp' ? <p className="a-ok" role="status">VOCÊ ESTÁ DISPONÍVEL POR 30 DIAS.</p> : <button type="button" className="a-botao grande alvo" onClick={() => setOk('disp')}>Publicar</button>}
    </section>);
  if (p.desktop) return <div className="a-jornada tres">{P1}{P2}{passos >= 4 ? P4 : P3}</div>;
  return (
    <div className="a-jornada">
      <p className="a-mono">PASSO {Math.min(passos, 3)} DE 3</p>
      {passos === 1 ? P1 : passos === 2 ? P2 : passos === 3 ? P3 : P4}
      {passos > 1 ? <button type="button" className="a-link alvo" onClick={() => p.setPasso(passos === 4 ? 2 : passos - 1)}>← Voltar</button> : null}
    </div>
  );
}

export function VarianteA(p: PropsTela) {
  const corpo = { mural: <Mural p={p} />, banda: <Detalhe p={p} />, inicio: <Inicio p={p} />, minha: <Minha p={p} />, jornada: <Jornada p={p} /> }[p.tela];
  return <Shell p={p}>{corpo}</Shell>;
}
