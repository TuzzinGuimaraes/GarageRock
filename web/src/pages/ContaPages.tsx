// Entrar, Criar conta (com confirmação de senha) e Conta limpa (sem código/redefinição nem Instalar no APK).
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { INSTRUMENTOS } from '@shared/catalogo';
import { cadastroSchema } from '@shared/schemas';
import type { Bloqueado, UsuarioPublico } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAtualizarSessao, useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ehAppInstalado } from '../lib/formato.ts';
import { ativarPush, desativarPush, pushAtivoNesteAparelho, suportePush } from '../lib/push.ts';

function destinoSeguro(params: URLSearchParams): string {
  const v = params.get('volta') || '/';
  return v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

export function EntrarPage() {
  const { usuario } = useSessao();
  const atualizarSessao = useAtualizarSessao();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to={destinoSeguro(params)} replace />;

  const voltaQuery = params.get('volta') ? `?volta=${encodeURIComponent(params.get('volta')!)}` : '';

  return (
    <div className="grid gap-3">
      <div className="grid justify-items-start gap-1 pb-1 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Entrar</h1>
      </div>
      <p className="text-[0.92rem] text-suave">O mural é aberto a todos. A conta serve para publicar, se candidatar e conversar.</p>

      <form
        className="grid gap-3.5"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          setEnviando(true);
          try {
            const r = await api.post<{ usuario: UsuarioPublico }>('/api/entrar', { email, senha });
            await atualizarSessao(r.usuario);
            navigate(destinoSeguro(params), { replace: true });
          } catch (ex) {
            setErro(erroDe(ex));
            setEnviando(false);
          }
        }}
      >
        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">E-mail</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Senha</span>
          <input
            type="password"
            name="senha"
            autoComplete="current-password"
            required
            value={senha}
            onChange={e => setSenha(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
          />
        </label>

        {erro && <p role="alert" className="font-bold text-[#8a1c1c]">{erro}</p>}

        <button type="submit" disabled={enviando} className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white">
          Entrar
        </button>
        <Link to={`/cadastro${voltaQuery}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
          Criar conta
        </Link>
      </form>
    </div>
  );
}

export function CadastroPage() {
  const { usuario } = useSessao();
  const atualizarSessao = useAtualizarSessao();
  const navigate = useNavigate();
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

  if (usuario) return <Navigate to={destinoSeguro(params)} replace />;

  const voltaQuery = params.get('volta') ? `?volta=${encodeURIComponent(params.get('volta')!)}` : '';

  const toggleInst = (inst: string) => {
    setInstrumentos(prev => {
      if (prev.includes(inst)) return prev.filter(x => x !== inst);
      if (prev.length >= 10) { avisar('Escolha no máximo 10 instrumentos.'); return prev; }
      return [...prev, inst];
    });
  };

  return (
    <div className="grid gap-3">
      <div className="grid justify-items-start gap-1 pb-1 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Criar conta</h1>
      </div>

      <form
        noValidate
        className="grid gap-3.5 pb-4"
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
            await atualizarSessao(r.usuario);
            avisar('Conta criada! Bem-vindo ao Garage Rock.');
            navigate(destinoSeguro(params), { replace: true });
          } catch (ex) {
            setErro(erroDe(ex));
            setEnviando(false);
            requestAnimationFrame(() => erroRef.current?.focus());
          }
        }}
      >
        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">E-mail</span>
          <input type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={e => setEmail(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2" />
        </label>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Confirme o e-mail</span>
          <input type="email" name="email2" autoComplete="off" inputMode="email" required value={email2} onChange={e => setEmail2(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2" />
          <span className="text-[0.9rem] text-suave">Digite de novo para evitar erro de digitação.</span>
        </label>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Senha</span>
          <input type="password" name="senha" autoComplete="new-password" minLength={8} required value={senha} onChange={e => setSenha(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2" />
          <span className="text-[0.9rem] text-suave">Pelo menos 8 caracteres.</span>
        </label>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Confirme a senha</span>
          <input type="password" name="senha2" autoComplete="new-password" minLength={8} required value={senha2} onChange={e => setSenha2(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2" />
        </label>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Nome de exibição</span>
          <input type="text" name="nome" autoComplete="nickname" maxLength={40} required value={nome} onChange={e => setNome(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2" />
        </label>

        <fieldset className="grid gap-2">
          <legend className="mb-1 font-extrabold">O que você toca (inclusive voz)</legend>
          <div className="flex flex-wrap gap-1.5">
            {INSTRUMENTOS.map(i => {
              const marcado = instrumentos.includes(i);
              return (
                <label key={i} className="marcador relative cursor-pointer">
                  <input type="checkbox" checked={marcado} onChange={() => toggleInst(i)} className="sr-only" />
                  <span className={`inline-flex min-h-10 items-center rounded-full border px-3 font-semibold ${
                    marcado ? 'border-tinta bg-tinta text-papel' : 'border-[#8b8170] bg-cartao text-tinta'
                  }`}>
                    {marcado ? '✓ ' : ''}{i}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <p className="text-[0.92rem] text-suave">Não pedimos telefone. Foto, descrição e gravações são opcionais e ficam para depois.</p>

        <label className="flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-cartao px-3 py-1.5">
          <input type="checkbox" checked={maiorIdade} onChange={e => setMaiorIdade(e.target.checked)} className="h-[22px] w-[22px] flex-none accent-acento" />
          <span>Declaro que tenho 18 anos ou mais.</span>
        </label>

        {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="font-bold text-[#8a1c1c]">{erro}</p>}

        <button type="submit" disabled={enviando} className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white">
          Criar conta
        </button>
        <Link to={`/entrar${voltaQuery}`} className="font-bold text-acento underline">Já tenho conta</Link>
      </form>
    </div>
  );
}

export function ContaPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const atualizarSessao = useAtualizarSessao();
  const { avisar } = useAppUi();
  const [alternandoPush, setAlternandoPush] = useState(false);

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

  const ativo = Boolean(pushQuery.data);
  const bloqueados = bloqueiosQuery.data || [];

  return (
    <div className="grid gap-3">
      <Link to="/perfil" className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Meu perfil</Link>
      <div className="grid justify-items-start gap-1 pb-1">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Conta</h1>
      </div>

      <section className="grid gap-2.5 rounded-xl border border-borda bg-cartao p-3.5">
        <h2 className="text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Notificações</h2>
        <label className="flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-papel/50 px-3 py-1.5">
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
            className="h-[22px] w-[22px] flex-none accent-acento"
          />
          <span>Receber notificações neste aparelho</span>
        </label>
        <p className="text-[0.9rem] text-suave">
          {s.ok ? 'Candidaturas, aprovações e mensagens chegam como notificação. Negar não afeta os avisos no app.' : s.motivo}
        </p>
      </section>

      <section className="grid gap-2.5 rounded-xl border border-borda bg-cartao p-3.5">
        <h2 className="text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Contas bloqueadas</h2>
        {bloqueados.length > 0 ? (
          <ul className="grid gap-2">
            {bloqueados.map(b => (
              <li key={b.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1 font-semibold">{b.nome}</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.del(`/api/bloqueios/${b.id}`);
                      qc.setQueryData<Bloqueado[]>(qk.bloqueios, old => old?.filter(x => x.id !== b.id));
                      avisar('Desbloqueado.');
                    } catch (ex) { avisar(erroDe(ex), true); }
                  }}
                  className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta"
                >
                  Desbloquear
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[0.9rem] text-suave">Nenhuma conta bloqueada.</p>
        )}
      </section>

      {!ehAppInstalado() && (
        <section className="grid gap-2.5 rounded-xl border border-borda bg-cartao p-3.5">
          <h2 className="text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Aplicativo</h2>
          <p className="text-[0.9rem] text-suave">Adicione o Garage Rock na tela inicial para abrir mais rápido e receber notificações.</p>
          <Link to="/instalar" className="btn-tactil flex min-h-11 w-full items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
            Instalar no celular
          </Link>
        </section>
      )}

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
        className="btn-tactil mt-2 min-h-11 w-full rounded-[10px] border-2 border-acento bg-cartao px-4 font-extrabold text-acento"
      >
        Sair da conta
      </button>
    </div>
  );
}
