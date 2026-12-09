// PROTÓTIPO DESCARTÁVEL: Variante C, "Disco & Capa" (editorial, estilo Bandcamp).
// Estrutura: listas tipográficas com capa quadrada (sem cartões), ficha técnica, faixas numeradas, Lado A/Lado B,
// mural com índice à esquerda e encarte à direita no desktop.
import { useState } from 'react';
import { Bell, Compass, House, Mic, Users } from 'lucide-react';
import {
  ACAO, BANDAS, ENSAIO, NIVEIS, OUTROS_ENSAIOS, REGIOES, ROTULO_ESTADO, VAGAS_ROTULO, IconeInstrumento, corBanda, corBanda2, hash,
  nomeRegiaoCurto, ordenarPorRegiao, useCandidaturas, type Banda, type PropsTela, type Regiao, type Tela
} from './base.tsx';

function Capa({ b, tam = 72, disco }: { b: Banda; tam?: number; disco?: boolean }) {
  const h = hash(b.nome);
  const a = corBanda(b), c = corBanda2(b);
  const forma = h % 4;
  return (
    <span className={`c-capa-wrap${disco ? ' disco' : ''}`} style={{ width: tam, height: tam }}>
      {disco ? <svg className="c-disco" viewBox="0 0 100 100" aria-hidden><circle cx="50" cy="50" r="49" fill="#1b1a1d" /><circle cx="50" cy="50" r="38" fill="none" stroke="#fff2" /><circle cx="50" cy="50" r="28" fill="none" stroke="#fff2" /><circle cx="50" cy="50" r="14" fill={a} /><circle cx="50" cy="50" r="2" fill="#FAF6EF" /></svg> : null}
      <svg className="c-capa" viewBox="0 0 100 100" role="img" aria-label={`Capa de ${b.nome}`}>
        <rect width="100" height="100" fill={a} />
        {forma === 0 ? [0, 1, 2].map(i => <circle key={i} cx={30 + i * 20} cy={50} r={26 - i * 6} fill={i % 2 ? a : c} stroke="#FAF6EF" strokeWidth="2" />) : null}
        {forma === 1 ? [0, 1, 2, 3, 4].map(i => <rect key={i} x={i * 20} y="0" width="10" height="100" fill={i % 2 ? c : '#FAF6EF'} opacity={0.9} />) : null}
        {forma === 2 ? <><path d="M0 100A100 100 0 0 1 100 0V100z" fill={c} /><path d="M0 100A60 60 0 0 1 60 40L100 40V100z" fill="#FAF6EF" opacity=".9" /><circle cx="25" cy="25" r="14" fill="#FAF6EF" /></> : null}
        {forma === 3 ? [0, 1, 2, 3, 4].map(i => <circle key={i} cx="50" cy="50" r={46 - i * 9} fill="none" stroke={i % 2 ? '#FAF6EF' : c} strokeWidth="5" />) : null}
      </svg>
    </span>
  );
}

function Shell({ p, children }: { p: PropsTela; children: React.ReactNode }) {
  const visitante = p.tela === 'mural' || p.tela === 'banda';
  const itens: { t: Tela; nome: string; Ic: typeof House }[] = visitante
    ? [{ t: 'mural', nome: 'Mural', Ic: Compass }, { t: 'jornada', nome: 'Criar conta', Ic: Mic }]
    : [{ t: 'inicio', nome: 'Início', Ic: House }, { t: 'minha', nome: 'Minha banda', Ic: Users }, { t: 'mural', nome: 'Mural', Ic: Compass }, { t: 'inicio', nome: 'Avisos', Ic: Bell }];
  const ativo = (i: { t: Tela; nome: string }) => i.nome !== 'Avisos' && (i.t === p.tela || (i.t === 'mural' && p.tela === 'banda'));
  if (p.tela === 'jornada' && !p.desktop) return <div className="c-app"><header className="c-topo"><b>Garage Rock</b></header><main className="c-main">{children}</main></div>;
  return (
    <div className="c-app">
      {p.desktop ? (
        <nav className="c-lateral" aria-label="Principal">
          <b className="c-marca">Garage<br /><i>Rock</i></b>
          <ol>{itens.map((i, n) => <li key={i.nome}><button type="button" className={`alvo${ativo(i) ? ' ativo' : ''}`} aria-current={ativo(i) ? 'page' : undefined} onClick={() => p.ir(i.t)}><span>{String(n + 1).padStart(2, '0')}</span>{i.nome}</button></li>)}</ol>
        </nav>
      ) : <header className="c-topo"><b>Garage Rock</b></header>}
      <main className="c-main">{children}</main>
      {p.desktop ? null : (
        <nav className="c-abas" aria-label="Principal">
          {itens.map(i => <button key={i.nome} type="button" className={`alvo${ativo(i) ? ' ativo' : ''}`} aria-current={ativo(i) ? 'page' : undefined} onClick={() => p.ir(i.t)}><i.Ic size={20} strokeWidth={1.5} aria-hidden /><span>{i.nome}</span></button>)}
        </nav>
      )}
    </div>
  );
}

function Linha({ b, regiao, onClick, ativo, tam }: { b: Banda; regiao: Regiao; onClick: () => void; ativo?: boolean; tam: number }) {
  return (
    <li>
      <button type="button" className={`c-linha${ativo ? ' ativo' : ''}`} onClick={onClick} aria-label={`Abrir ${b.nome}`}>
        <Capa b={b} tam={tam} />
        <span className="c-linha-txt">
          <h3>{b.nome}</h3>
          <i>{b.estilos.join(', ')} · {nomeRegiaoCurto(b.regiao)}{b.regiao === regiao ? ' · na sua Região' : ''}</i>
          <span className="c-vagas-linha">{b.aberta ? 'Formação em aberto' : b.vagas.map(v => <span key={v.instrumento}><IconeInstrumento nome={v.instrumento} tamanho={16} traco={1.5} /> {v.instrumento}</span>)}</span>
        </span>
      </button>
    </li>
  );
}

function Mural({ p }: { p: PropsTela }) {
  const [regiao, setRegiao] = useState<Regiao>('Asa Norte / Plano Piloto');
  const [sel, setSel] = useState('ruidos');
  const lista = ordenarPorRegiao(regiao);
  const b = BANDAS.find(x => x.id === sel)!;
  return (
    <div className="c-mural">
      <div className="c-coluna">
        <header className="c-capa-titulo">
          <h1>Mural</h1>
          <p>Bandas de Brasília que procuram músicos. Escolha uma, candidate-se com um toque e combinem o primeiro ensaio. Sem match, sem perfis públicos.</p>
          <label className="c-ordem">Ordenado por <select className="alvo" value={regiao} onChange={e => setRegiao(e.target.value as Regiao)}>{REGIOES.map(r => <option key={r}>{r}</option>)}</select></label>
        </header>
        <ul className="c-lista">{lista.map(x => <Linha key={x.id} b={x} regiao={regiao} tam={p.desktop ? 88 : 72} ativo={p.desktop && x.id === sel} onClick={() => (p.desktop ? setSel(x.id) : p.ir('banda'))} />)}</ul>
      </div>
      {p.desktop ? (
        <aside className="c-encarte" aria-label="Prévia">
          <Capa b={b} tam={280} disco />
          <h2>{b.nome}</h2>
          <i>{b.estilos.join(', ')} · {nomeRegiaoCurto(b.regiao)} · {b.frequencia}</i>
          <p>{b.descricao}</p>
          <p className="c-meta">{VAGAS_ROTULO(b)}</p>
          <button type="button" className="c-botao alvo" onClick={() => p.ir('banda')}>Abrir página da banda</button>
        </aside>
      ) : null}
    </div>
  );
}

function Detalhe({ p }: { p: PropsTela }) {
  const b = BANDAS[0]!;
  const [enviado, setEnviado] = useState(false);
  return (
    <div className="c-detalhe">
      <button type="button" className="c-voltar alvo" onClick={() => p.ir('mural')}>← Mural</button>
      <div className="c-detalhe-capa"><Capa b={b} tam={p.desktop ? 360 : 240} disco /></div>
      <div className="c-detalhe-texto">
        <h1>{b.nome}</h1>
        <i className="c-sub">{b.estilos.join(', ')} · {nomeRegiaoCurto(b.regiao)} · {b.frequencia}</i>
        <p>{b.descricao}</p>
        <h2>Vagas</h2>
        <ol className="c-faixas">{b.vagas.map((v, n) => <li key={v.instrumento}><span>{String(n + 1).padStart(2, '0')}</span><IconeInstrumento nome={v.instrumento} tamanho={20} traco={1.5} /><b>{v.instrumento}</b><i>{v.nivel}</i></li>)}</ol>
        <h2>Ficha técnica</h2>
        <dl className="c-ficha">{b.formacao.map(f => <div key={f.nome}><dt>{f.instrumento}</dt><dd>{f.nome}</dd></div>)}<div><dt>Objetivo</dt><dd>{b.objetivo}</dd></div></dl>
        <div className="c-cta">
          {enviado ? <p className="c-ok" role="status">Candidatura enviada. A Lia responde por aqui.</p> : <button type="button" className="c-botao cheio alvo" onClick={() => setEnviado(true)}>Candidatar-se</button>}
        </div>
      </div>
    </div>
  );
}

function Inicio({ p }: { p: PropsTela }) {
  const c = useCandidaturas();
  const faixas = [{ n: '01', t: 'Ensaio · Tryout com Rui', q: ENSAIO.quando, d: ENSAIO.duracao, l: ENSAIO.local }, ...OUTROS_ENSAIOS.map((e, i) => ({ n: `0${i + 2}`, t: e.tipo, q: e.quando, d: '2h', l: e.local }))];
  return (
    <div className="c-inicio">
      <header><i className="c-kicker">Os Ruídos · Lado A</i><h1>Próximo ensaio</h1></header>
      <section className="c-destaque" aria-label="Próximo ensaio">
        <span className="c-grande">01</span>
        <div>
          <h2>{ENSAIO.tipo}</h2>
          <p className="c-hora">{ENSAIO.quando.replace(' · ', ', ')} <i>({ENSAIO.duracao})</i></p>
          <p>{ENSAIO.local}</p>
          <p className="c-meta">Confirmados: {ENSAIO.presenca.map(x => x.nome).join(', ')}</p>
          <button type="button" className="c-botao cheio alvo">Abrir pauta</button>
        </div>
      </section>
      <section>
        <h2 className="c-sec">Agenda</h2>
        <ol className="c-faixas">{faixas.map(f => <li key={f.n}><span>{f.n}</span><b>{f.t}</b><i>{f.q}</i><em>{f.d}</em></li>)}</ol>
      </section>
      <section>
        <h2 className="c-sec">Na fila</h2>
        <ul className="c-notas">
          {c.lista.filter(x => x.estado === 'pendente' || x.estado === 'tryout').map(x => <li key={x.id}><b>{x.nome}</b> ({x.instrumento}): {ROTULO_ESTADO[x.estado].toLowerCase()}. <button type="button" className="c-link alvo" onClick={() => p.ir('minha')}>Abrir triagem</button></li>)}
        </ul>
      </section>
    </div>
  );
}

function Minha({ p }: { p: PropsTela }) {
  const c = useCandidaturas();
  const [lado, setLado] = useState('A');
  const [sel, setSel] = useState('duda');
  const x = c.lista.find(y => y.id === sel)!;
  const Acao = ({ y }: { y: typeof x }) => (
    <span className="c-acao">
      {ACAO[y.estado] ? <button type="button" className="c-botao cheio alvo" onClick={() => c.avancar(y.id)}>{ACAO[y.estado]}</button> : <i>{y.estado === 'efetivada' ? 'Integrante' : 'Recusada'}</i>}
      {y.estado === 'pendente' ? <button type="button" className="c-link alvo" onClick={() => c.recusar(y.id)}>Recusar</button> : null}
    </span>
  );
  const ladoA = (
    <ol className="c-faixas cand">
      {c.lista.map((y, n) => (
        <li key={y.id} className={sel === y.id ? 'sel' : ''}>
          <button type="button" className="c-faixa-bt alvo" onClick={() => setSel(y.id)} aria-label={`Ver ${y.nome}`}><span>{String(n + 1).padStart(2, '0')}</span><b>{y.nome}</b><i>{y.instrumento} · {y.nivel} · {ROTULO_ESTADO[y.estado]}</i></button>
          {p.desktop ? null : <Acao y={y} />}
        </li>
      ))}
    </ol>
  );
  const ladoB = <ol className="c-faixas">{BANDAS[0]!.vagas.map((v, n) => <li key={v.instrumento}><span>{String(n + 1).padStart(2, '0')}</span><IconeInstrumento nome={v.instrumento} tamanho={20} traco={1.5} /><b>{v.instrumento}</b><i>{v.nivel}</i></li>)}</ol>;
  return (
    <div className="c-minha">
      <header><i className="c-kicker">Os Ruídos</i><h1>Minha banda</h1>
        <div className="c-lados" role="tablist">{[['A', 'Lado A · Candidatos'], ['B', 'Lado B · Vagas']].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={lado === k} className={`alvo${lado === k ? ' ativo' : ''}`} onClick={() => setLado(k!)}>{t}</button>)}</div>
      </header>
      <div className={p.desktop ? 'c-duas' : ''}>
        <div>{lado === 'A' ? ladoA : ladoB}</div>
        {p.desktop && lado === 'A' ? (
          <aside className="c-encarte lado"><h2>{x.nome}</h2><i>{x.instrumento} · {x.nivel} · {nomeRegiaoCurto(x.regiao)}</i><p>“{x.frase}”</p><p className="c-meta">{ROTULO_ESTADO[x.estado]}</p><Acao y={x} /><button type="button" className="c-link alvo">Abrir Conversa</button></aside>
        ) : null}
      </div>
      <button type="button" className="c-link alvo" onClick={c.reiniciar}>Reiniciar estados do protótipo</button>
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
    <section className="c-cap"><i className="c-kicker">Capítulo I</i><h2>O que te traz aqui?</h2>
      <ul className="c-opcoes">{['Quero achar uma banda', 'Quero completar a minha banda', 'Quero organizar a minha banda'].map(t => <li key={t}><button type="button" className={`alvo${intencao === t ? ' ativo' : ''}`} onClick={() => { setIntencao(t); if (!p.desktop) p.setPasso(2); }}>{t}</button></li>)}</ul>
    </section>);
  const P2 = (
    <section className="c-cap"><i className="c-kicker">Capítulo II</i><h2>Bandas da sua Região</h2>
      <div className="c-filtros"><select className="alvo" aria-label="Região" value={regiao} onChange={e => setRegiao(e.target.value as Regiao)}>{REGIOES.map(r => <option key={r}>{r}</option>)}</select>
        <select className="alvo" aria-label="Nível" value={nivel} onChange={e => setNivel(e.target.value)}>{NIVEIS.map(n => <option key={n}>{n}</option>)}</select></div>
      <ul className="c-lista">{bandas.map(b => <Linha key={b.id} b={b} regiao={regiao} tam={56} onClick={() => p.setPasso(3)} />)}</ul>
      <button type="button" className="c-link alvo" onClick={() => p.setPasso(4)}>Nenhuma serve? Estou disponível</button>
    </section>);
  const P3 = (
    <section className="c-cap"><i className="c-kicker">Capítulo III</i><h2>Candidatar-se</h2>
      <Capa b={BANDAS[0]!} tam={120} disco /><p><b>Os Ruídos</b> procura <b>Voz</b> e aceita <i>Iniciante</i>.</p>
      {ok === 'cand' ? <p className="c-ok" role="status">Candidatura enviada.</p> : <button type="button" className="c-botao cheio alvo" onClick={() => setOk('cand')}>Candidatar-se</button>}
      <button type="button" className="c-link alvo" onClick={() => p.setPasso(4)}>Ou publique: Estou disponível</button>
    </section>);
  const P4 = (
    <section className="c-cap"><i className="c-kicker">Capítulo III</i><h2>Estou disponível</h2>
      <p>Líderes com Vaga no seu instrumento podem te chamar. Não existe perfil público.</p>
      <label className="c-campo">Instrumento<select className="alvo"><option>Voz</option><option>Bateria</option></select></label>
      <label className="c-campo">Uma frase<input className="alvo" defaultValue="Canto no coral, quero tentar rock." /></label>
      <p className="c-meta">{nivel} · {nomeRegiaoCurto(regiao)}</p>
      {ok === 'disp' ? <p className="c-ok" role="status">Você está disponível por 30 dias.</p> : <button type="button" className="c-botao cheio alvo" onClick={() => setOk('disp')}>Publicar</button>}
    </section>);
  if (p.desktop) return <div className="c-jornada-d">{P1}{P2}{p.passo >= 4 ? P4 : P3}</div>;
  return (
    <div className="c-jornada">
      {p.passo === 1 ? P1 : p.passo === 2 ? P2 : p.passo === 3 ? P3 : P4}
      {p.passo > 1 ? <button type="button" className="c-link alvo" onClick={() => p.setPasso(p.passo === 4 ? 2 : p.passo - 1)}>← Capítulo anterior</button> : null}
    </div>
  );
}

export function VarianteC(p: PropsTela) {
  const corpo = { mural: <Mural p={p} />, banda: <Detalhe p={p} />, inicio: <Inicio p={p} />, minha: <Minha p={p} />, jornada: <Jornada p={p} /> }[p.tela];
  return <Shell p={p}>{corpo}</Shell>;
}
