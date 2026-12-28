// Entrar, Criar conta (com confirmação de senha) e Conta limpa (com seletor de tema e notificações).
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft } from 'lucide-react';
import { INSTRUMENTOS } from '@shared/catalogo';
import { cadastroSchema, novaSenhaSchema } from '@shared/schemas';
import type { Bloqueado, RespostaEncerrarSessoes, RespostaOutrasSessoes, RespostaSessao, UsuarioPublico } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAtualizarSessao, useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ehAppInstalado } from '../lib/formato.ts';
import { destinoDepoisDoCadastro, destinoSeguro } from '../lib/volta.ts';
import { ativarPush, desativarPush, pushAtivoNesteAparelho, suportePush } from '../lib/push.ts';
import { BannerPortfolio } from '../components/BannerPortfolio.tsx';
import { SeletorTema } from '../components/SeletorTema.tsx';
import { RodapeAcao } from '../components/RodapeAcao.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';

export function EntrarPage() {
  const { usuario } = useSessao();
  const atualizarSessao = useAtualizarSessao();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [perdi, setPerdi] = useState(false);
  const suporte = useQuery({
    queryKey: ['suporte'],
    queryFn: () => api.get<{ email: string }>('/api/suporte'),
    enabled: perdi,
    staleTime: 5 * 60_000
  });

  if (usuario) return <Navigate to={destinoSeguro(params)} replace />;

  const voltaQuery = params.get('volta') ? `?volta=${encodeURIComponent(params.get('volta')!)}` : '';

  return (
    <div className="grid gap-4 pt-5">
      <div>
        <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold text-forte">Entrar</h1>
        <p className="mt-1 text-[0.86rem] text-suave">O mural é aberto a todos. A conta serve para publicar, se candidatar e conversar.</p>
      </div>

      <form
        id="form-entrar"
        className="grid gap-3.5"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          setEnviando(true);
          try {
            const r = await api.post<RespostaSessao>('/api/entrar', { email, senha });
            await atualizarSessao(r.usuario, r.trocaDeSenhaObrigatoria);
            navigate(r.trocaDeSenhaObrigatoria ? '/nova-senha' : destinoSeguro(params), { replace: true });
          } catch (ex) {
            setErro(erroDe(ex));
            setEnviando(false);
          }
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">E-mail</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte"
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Senha</span>
          <input
            type="password"
            name="senha"
            autoComplete="current-password"
            required
            value={senha}
            onChange={e => setSenha(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte"
          />
        </label>

        {erro && <p role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <Link to={`/cadastro${voltaQuery}`} className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-bold text-forte no-underline">
          Criar conta
        </Link>
      </form>

      <section className="grid gap-2">
        <button
          type="button"
          aria-expanded={perdi}
          onClick={() => setPerdi(v => !v)}
          className="min-h-[44px] text-center text-[0.88rem] font-semibold text-marca-texto underline"
        >
          Perdi o acesso
        </button>
        {perdi && (
          <div className="grid gap-1.5 rounded-xl border border-borda bg-superficie p-4 text-[0.86rem] text-texto">
            <p>Não enviamos e-mail de recuperação. Peça ajuda a quem cuida do Garage Rock: depois de confirmar que a conta é sua, ela gera uma Senha temporária.</p>
            <p>A Senha temporária vale uma vez e por 30 minutos. Ao entrar com ela, você define uma senha nova.</p>
            {suporte.data?.email ? (
              <p className="font-semibold text-forte">
                Contato de suporte: <a href={`mailto:${suporte.data.email}`} className="text-marca-texto underline">{suporte.data.email}</a>
              </p>
            ) : suporte.isLoading ? null : (
              <p className="font-semibold text-forte">Fale com a escola de música ou com quem convidou você para o Garage Rock.</p>
            )}
          </div>
        )}
      </section>

      <BannerPortfolio />

      <RodapeAcao>
        <button type="submit" form="form-entrar" disabled={enviando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          Entrar
        </button>
      </RodapeAcao>
    </div>
  );
}

export function NovaSenhaPage() {
  const { usuario, trocaDeSenhaObrigatoria } = useSessao();
  const atualizarSessao = useAtualizarSessao();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);
  const [senha, setSenha] = useState('');
  const [senha2, setSenha2] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (!trocaDeSenhaObrigatoria) return <Navigate to={usuario ? '/' : '/entrar'} replace />;

  const falhar = (msg: string) => {
    setErro(msg);
    requestAnimationFrame(() => erroRef.current?.focus());
  };

  return (
    <div className="grid gap-4 pt-5">
      <div>
        <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold text-forte">Defina uma senha nova</h1>
        <p className="mt-1 text-[0.86rem] text-suave">Você entrou com uma Senha temporária. Escolha a senha que vai usar daqui para frente.</p>
      </div>

      <form
        noValidate
        className="grid gap-3.5"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          const corpo = { senha, senha2 };
          const valid = novaSenhaSchema.safeParse(corpo);
          if (!valid.success) return falhar(valid.error.issues[0]?.message || 'Confira os dados.');
          setEnviando(true);
          try {
            const r = await api.post<{ usuario: UsuarioPublico }>('/api/senha-nova', corpo);
            await atualizarSessao(r.usuario, false);
            avisar('Senha nova definida.');
            navigate('/', { replace: true });
          } catch (ex) {
            setEnviando(false);
            falhar(erroDe(ex));
          }
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Senha nova (mín. 8 caracteres)</span>
          <input type="password" name="senha" autoComplete="new-password" minLength={8} required value={senha} onChange={e => setSenha(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>
        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Confirme a senha nova</span>
          <input type="password" name="senha2" autoComplete="new-password" minLength={8} required value={senha2} onChange={e => setSenha2(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <button type="submit" disabled={enviando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          Salvar senha nova
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              await api.post('/api/sair');
              qc.clear();
              await atualizarSessao(null);
              navigate('/entrar', { replace: true });
            } catch (ex) { avisar(erroDe(ex), true); }
          }}
          className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-superficie px-4 font-bold text-forte"
        >
          Sair
        </button>
      </form>
    </div>
  );
}

export function CadastroPage() {
  const { usuario } = useSessao();
  const atualizarSessao = useAtualizarSessao();
  const [params] = useSearchParams();
  const { avisar } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);

  const [email, setEmail] = useState('');
  const [email2, setEmail2] = useState('');
  const [senha, setSenha] = useState('');
  const [senha2, setSenha2] = useState('');
  const [nome, setNome] = useState('');
  const [instrumentos, setInstrumentos] = useState<string[]>([]);
  const [maiorIdade, setMaiorIdade] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [criada, setCriada] = useState(false);

  // Com a sessão nova, a própria tela segue adiante: sem volta, para a pergunta de intenção; do Link da banda, para a
  // intenção e depois o convite; das outras voltas, direto a elas. Quem já tinha conta só volta.
  if (usuario) return <Navigate to={criada ? destinoDepoisDoCadastro(params) : destinoSeguro(params)} replace />;

  const voltaQuery = params.get('volta') ? `?volta=${encodeURIComponent(params.get('volta')!)}` : '';

  const toggleInst = (inst: string) => {
    setInstrumentos(prev => {
      if (prev.includes(inst)) return prev.filter(x => x !== inst);
      if (prev.length >= 10) { avisar('Escolha no máximo 10 instrumentos.'); return prev; }
      return [...prev, inst];
    });
  };

  return (
    <div className="grid gap-4 pb-6 pt-5">
      <div>
        <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold text-forte">Criar conta</h1>
        <p className="mt-1 text-[0.86rem] text-suave">Não pedimos telefone. Foto e bio podem ficar para depois.</p>
      </div>

      <form
        id="form-cadastro"
        noValidate
        className="grid gap-3.5"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          const corpo = {
            email: email.trim().toLowerCase(),
            email2: email2.trim().toLowerCase(),
            senha,
            senha2,
            nome,
            instrumentos,
            maiorIdade
          };
          const valid = cadastroSchema.safeParse(corpo);
          if (!valid.success) {
            setErro(valid.error.issues[0]?.message || 'Confira os dados.');
            requestAnimationFrame(() => erroRef.current?.focus());
            return;
          }
          setEnviando(true);
          try {
            const r = await api.post<{ usuario: UsuarioPublico }>('/api/cadastro', corpo);
            setCriada(true);
            await atualizarSessao(r.usuario);
            avisar('Conta criada! Bem-vindo ao Garage Rock.');
          } catch (ex) {
            setErro(erroDe(ex));
            setEnviando(false);
            requestAnimationFrame(() => erroRef.current?.focus());
          }
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">E-mail</span>
          <input type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={e => setEmail(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Confirme o e-mail</span>
          <input type="email" name="email2" autoComplete="off" inputMode="email" required value={email2} onChange={e => setEmail2(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Senha (mín. 8 caracteres)</span>
          <input type="password" name="senha" autoComplete="new-password" minLength={8} required value={senha} onChange={e => setSenha(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Confirme a senha</span>
          <input type="password" name="senha2" autoComplete="new-password" minLength={8} required value={senha2} onChange={e => setSenha2(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Nome de exibição</span>
          <input type="text" name="nome" autoComplete="nickname" maxLength={40} required value={nome} onChange={e => setNome(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <fieldset className="grid gap-2">
          <legend className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">O que você toca (inclusive voz)</legend>
          <div className="flex flex-wrap gap-1.5">
            {INSTRUMENTOS.map(i => {
              const marcado = instrumentos.includes(i);
              return (
                <label key={i} className="marcador relative cursor-pointer">
                  <input type="checkbox" checked={marcado} onChange={() => toggleInst(i)} className="sr-only" />
                  <span className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 text-[0.86rem] font-semibold ${
                    marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                  }`}>
                    {marcado && <Check className="mr-1 h-3.5 w-3.5 flex-none" aria-hidden="true" />}{i}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-borda bg-superficie px-3.5 py-2 text-[0.9rem] text-forte">
          <input type="checkbox" checked={maiorIdade} onChange={e => setMaiorIdade(e.target.checked)} className="h-5 w-5 flex-none accent-marca" />
          <span>Declaro que tenho 18 anos ou mais.</span>
        </label>

        {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <Link to={`/entrar${voltaQuery}`} className="flex min-h-[44px] items-center justify-center text-[0.88rem] font-semibold text-marca-texto underline">Já tenho conta</Link>
      </form>

      <BannerPortfolio />

      <RodapeAcao>
        <button type="submit" form="form-cadastro" disabled={enviando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          Criar conta
        </button>
      </RodapeAcao>
    </div>
  );
}

export function ContaPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const atualizarSessao = useAtualizarSessao();
  const { avisar } = useAppUi();
  const [alternandoPush, setAlternandoPush] = useState(false);
  const [confirmarEncerrarOutras, setConfirmarEncerrarOutras] = useState(false);
  const [encerrandoOutras, setEncerrandoOutras] = useState(false);

  const s = suportePush();
  const bloqueiosQuery = useQuery({
    queryKey: qk.bloqueios,
    queryFn: () => api.get<Bloqueado[]>('/api/bloqueios'),
    staleTime: 15_000
  });
  const pushQuery = useQuery({
    queryKey: qk.pushAtivo,
    queryFn: () => s.ok ? pushAtivoNesteAparelho() : false,
    staleTime: 15_000
  });
  const outrasSessoesQuery = useQuery({
    queryKey: qk.outrasSessoes,
    queryFn: () => api.get<RespostaOutrasSessoes>('/api/sessoes/outras'),
    staleTime: 15_000
  });

  const ativo = Boolean(pushQuery.data);
  const bloqueados = bloqueiosQuery.data || [];
  const outras = outrasSessoesQuery.data?.outras ?? 0;

  return (
    <div className="grid gap-4 pb-6">
      <div className="pt-2">
        <Link to="/perfil" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Meu perfil</span>
        </Link>
        <h1 tabIndex={-1} data-foco="" className="mt-1 text-[1.45rem] font-bold text-forte">Conta</h1>
      </div>

      <SeletorTema />

      <section className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
        <h2 className="text-[0.88rem] font-bold text-forte">Notificações</h2>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-borda bg-fundo px-3 py-2 text-[0.88rem] text-forte">
          <input
            type="checkbox"
            checked={ativo}
            disabled={!s.ok || alternandoPush}
            onChange={async e => {
              const ligar = e.target.checked;
              setAlternandoPush(true);
              try {
                if (ligar) {
                  await ativarPush();
                  qc.setQueryData(qk.pushAtivo, true);
                  avisar('Notificações ativadas neste aparelho.');
                } else {
                  await desativarPush();
                  qc.setQueryData(qk.pushAtivo, false);
                  avisar('Notificações desativadas. Os avisos continuam no app.');
                }
              } catch (ex) {
                avisar(erroDe(ex), true);
              } finally {
                setAlternandoPush(false);
              }
            }}
            className="h-5 w-5 flex-none accent-marca"
          />
          <span>Receber notificações neste aparelho</span>
        </label>
        <p className="text-[0.82rem] text-suave">
          {s.ok ? 'Candidaturas, aprovações e mensagens chegam como notificação.' : s.motivo}
        </p>
      </section>

      <section className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
        <h2 className="text-[0.88rem] font-bold text-forte">Contas bloqueadas</h2>
        {bloqueados.length > 0 ? (
          <ul className="grid gap-2">
            {bloqueados.map(b => (
              <li key={b.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1 font-semibold text-forte">{b.nome}</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.del(`/api/bloqueios/${b.id}`);
                      qc.setQueryData<Bloqueado[]>(qk.bloqueios, old => old?.filter(x => x.id !== b.id));
                      avisar('Desbloqueado.');
                    } catch (ex) { avisar(erroDe(ex), true); }
                  }}
                  className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte"
                >
                  Desbloquear
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[0.84rem] text-suave">Nenhuma conta bloqueada.</p>
        )}
      </section>

      {!ehAppInstalado() && (
        <section className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
          <h2 className="text-[0.88rem] font-bold text-forte">Aplicativo</h2>
          <p className="text-[0.84rem] text-suave">Adicione o Garage Rock na tela inicial para abrir mais rápido e receber notificações.</p>
          <Link to="/instalar" className="btn-tactil flex min-h-[44px] w-full items-center justify-center rounded-xl border border-borda bg-fundo px-4 text-[0.86rem] font-bold text-forte no-underline">
            Instalar no celular
          </Link>
        </section>
      )}

      <section className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
        <h2 className="text-[0.88rem] font-bold text-forte">Outros aparelhos</h2>
        <p className="text-[0.84rem] text-suave">
          {outrasSessoesQuery.isLoading
            ? 'Verificando outros aparelhos…'
            : outrasSessoesQuery.isError
              ? 'Não foi possível verificar outros aparelhos.'
              : outras === 0
                ? 'Nenhum outro aparelho conectado.'
                : outras === 1
                  ? '1 outro aparelho conectado.'
                  : `${outras} outros aparelhos conectados.`}
        </p>
        {outras > 0 && (
          <button
            type="button"
            onClick={() => setConfirmarEncerrarOutras(true)}
            className="btn-tactil min-h-[44px] w-full rounded-xl border border-borda bg-fundo px-4 text-[0.86rem] font-bold text-forte"
          >
            Sair de outros aparelhos
          </button>
        )}
      </section>

      <button
        type="button"
        onClick={async () => {
          try {
            await desativarPush().catch(() => {});
            await api.post('/api/sair');
            qc.clear();
            await atualizarSessao(null);
            navigate('/', { replace: true });
          } catch (ex) { avisar(erroDe(ex), true); }
        }}
        className="btn-tactil min-h-[44px] w-full rounded-xl border border-erro/40 bg-erro-tint px-4 font-bold text-erro"
      >
        Sair da conta
      </button>

      {confirmarEncerrarOutras && (
        <FolhaConfirmar
          titulo="Sair de outros aparelhos?"
          mensagem="Sua conta será desconectada em todos os outros aparelhos. Este aparelho continua conectado."
          textoConfirmar="Sair de outros aparelhos"
          perigo
          carregando={encerrandoOutras}
          aoCancelar={() => { if (!encerrandoOutras) setConfirmarEncerrarOutras(false); }}
          aoConfirmar={async () => {
            setEncerrandoOutras(true);
            try {
              const r = await api.del<RespostaEncerrarSessoes>('/api/sessoes/outras');
              qc.setQueryData<RespostaOutrasSessoes>(qk.outrasSessoes, { outras: 0 });
              setConfirmarEncerrarOutras(false);
              avisar(
                r.encerradas === 0
                  ? 'Nenhum outro aparelho estava conectado.'
                  : r.encerradas === 1
                    ? '1 outro aparelho foi desconectado.'
                    : `${r.encerradas} outros aparelhos foram desconectados.`
              );
            } catch (ex) {
              avisar(erroDe(ex), true);
            } finally {
              setEncerrandoOutras(false);
            }
          }}
        />
      )}
    </div>
  );
}
