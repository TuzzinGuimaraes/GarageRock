// Entrar, criar conta (com confirmação de senha) e configurações limpas da conta.
import { h, cabecalho, voltar, avisar, erroDe, ehAppInstalado } from '../dom.js';
import { api, sessao, obterCatalogo, atualizarSessao } from '../api.js';
import { atualizarAcesso } from '../app.js';
import * as notificacoes from '../notificacoes.js';

const campo = (rotulo, controle, dica) => h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, rotulo), controle, dica ? h('span', { class: 'dica' }, dica) : null);
const destinoSeguro = q => { const v = q.get('volta') || '/'; return v.startsWith('/') && !v.startsWith('//') ? v : '/'; };

export async function telaEntrar({ query, ir }) {
  if (sessao.usuario) return ir(destinoSeguro(query), { substituir: true });
  const erro = h('p', { class: 'erro-campo', role: 'alert', tabindex: -1 });
  const form = h('form', { class: 'formulario', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    try {
      await api.post('/api/entrar', { email: d.get('email'), senha: d.get('senha') });
      await atualizarSessao(); atualizarAcesso();
      ir(destinoSeguro(query), { substituir: true });
    } catch (ex) { erro.textContent = erroDe(ex); erro.focus(); }
  } },
    campo('E-mail', h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, inputmode: 'email' })),
    campo('Senha', h('input', { type: 'password', name: 'senha', autocomplete: 'current-password', required: true })),
    erro,
    h('button', { type: 'submit', class: 'primario' }, 'Entrar'),
    h('a', { href: '/cadastro' + (query.get('volta') ? '?volta=' + encodeURIComponent(query.get('volta')) : ''), 'data-link': '', class: 'secundario' }, 'Criar conta'));
  return [cabecalho('Entrar'), h('p', { class: 'dica' }, 'O mural é aberto a todos. A conta serve para publicar, se candidatar e conversar.'), form];
}

export async function telaCadastro({ query, ir }) {
  if (sessao.usuario) return ir(destinoSeguro(query), { substituir: true });
  const catalogo = await obterCatalogo();
  const erro = h('p', { class: 'erro-campo', role: 'alert', tabindex: -1 });
  const marcadores = h('div', { class: 'marcadores' }, catalogo.instrumentos.map(i => h('label', { class: 'marcador' },
    h('input', { type: 'checkbox', name: 'instrumentos', value: i, onchange: e => {
      if (marcadores.querySelectorAll('input:checked').length > 10) { e.target.checked = false; avisar('Escolha no máximo 10 instrumentos.'); }
    } }), h('span', {}, i))));

  const form = h('form', { class: 'formulario', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    const email = String(d.get('email') || '').trim().toLowerCase();
    const email2 = String(d.get('email2') || '').trim().toLowerCase();
    const senha = String(d.get('senha') || '');
    const senha2 = String(d.get('senha2') || '');
    if (email !== email2) { erro.textContent = 'Os dois e-mails precisam ser iguais.'; erro.focus(); return; }
    if (senha !== senha2) { erro.textContent = 'As duas senhas precisam ser iguais.'; erro.focus(); return; }
    try {
      await api.post('/api/cadastro', {
        email, email2, senha, senha2, nome: d.get('nome'),
        instrumentos: d.getAll('instrumentos'), maiorIdade: d.get('maiorIdade') === 'sim'
      });
      await atualizarSessao(); atualizarAcesso();
      avisar('Conta criada! Bem-vindo ao Garage Rock.');
      ir(destinoSeguro(query), { substituir: true });
    } catch (ex) { erro.textContent = erroDe(ex); erro.focus(); }
  } },
    campo('E-mail', h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, inputmode: 'email' })),
    campo('Confirme o e-mail', h('input', { type: 'email', name: 'email2', autocomplete: 'off', required: true, inputmode: 'email' }), 'Digite de novo para evitar erro de digitação.'),
    campo('Senha', h('input', { type: 'password', name: 'senha', autocomplete: 'new-password', minlength: 8, required: true }), 'Pelo menos 8 caracteres.'),
    campo('Confirme a senha', h('input', { type: 'password', name: 'senha2', autocomplete: 'new-password', minlength: 8, required: true })),
    campo('Nome de exibição', h('input', { type: 'text', name: 'nome', autocomplete: 'nickname', maxlength: 40, required: true })),
    h('fieldset', {}, h('legend', {}, 'O que você toca (inclusive voz)'), marcadores),
    h('p', { class: 'dica' }, 'Não pedimos telefone. Foto, descrição e gravações são opcionais e ficam para depois.'),
    h('label', { class: 'opcao' }, h('input', { type: 'checkbox', name: 'maiorIdade', value: 'sim' }), h('span', {}, 'Declaro que tenho 18 anos ou mais.')),
    erro,
    h('button', { type: 'submit', class: 'primario' }, 'Criar conta'),
    h('a', { href: '/entrar' + (query.get('volta') ? '?volta=' + encodeURIComponent(query.get('volta')) : ''), 'data-link': '' }, 'Já tenho conta'));
  return [cabecalho('Criar conta'), form];
}

export async function telaConta({ ir }) {
  const bloqueados = await api.get('/api/bloqueios');
  const s = notificacoes.suporte();
  const ativo = s.ok && await notificacoes.ativoNesteAparelho().catch(() => false);
  const interruptor = h('input', { type: 'checkbox', checked: ativo, disabled: !s.ok, onchange: async () => {
    interruptor.disabled = true;
    try {
      if (interruptor.checked) { await notificacoes.ativar(); avisar('Notificações ativadas neste aparelho.'); }
      else { await notificacoes.desativar(); avisar('Notificações desativadas. Os avisos continuam no app.'); }
    } catch (e) { interruptor.checked = !interruptor.checked; avisar(erroDe(e), true); }
    interruptor.disabled = false;
  } });

  const blocoInstalar = ehAppInstalado() ? null : h('section', { class: 'bloco-conta' },
    h('h2', { class: 'secao' }, 'Aplicativo'),
    h('p', { class: 'pequeno suave' }, 'Adicione o Garage Rock na tela inicial para abrir mais rápido e receber notificações.'),
    h('a', { href: '/instalar', 'data-link': '', class: 'secundario largo' }, 'Instalar no celular'));

  return [
    voltar('/perfil', 'Meu perfil'),
    cabecalho('Conta'),
    h('div', { class: 'pilha' },
      h('section', { class: 'bloco-conta' },
        h('h2', { class: 'secao' }, 'Notificações'),
        h('label', { class: 'opcao' }, interruptor, h('span', {}, 'Receber notificações neste aparelho')),
        h('p', { class: 'pequeno suave' }, s.ok ? 'Candidaturas, aprovações e mensagens chegam como notificação. Negar não afeta os avisos no app.' : s.motivo)),
      h('section', { class: 'bloco-conta' },
        h('h2', { class: 'secao' }, 'Contas bloqueadas'),
        bloqueados.length ? h('ul', { class: 'pilha' }, bloqueados.map(b => h('li', { class: 'linha' }, h('span', { class: 'cresce' }, b.nome),
          h('button', { type: 'button', class: 'secundario', onclick: async () => {
            try { await api.del('/api/bloqueios/' + b.id); avisar('Desbloqueado.'); ir('/conta', { substituir: true }); }
            catch (ex) { avisar(erroDe(ex), true); }
          } }, 'Desbloquear'))))
          : h('p', { class: 'pequeno suave' }, 'Nenhuma conta bloqueada.')),
      blocoInstalar,
      h('button', { type: 'button', class: 'perigo largo espaco', onclick: async () => {
        try {
          await notificacoes.desativar().catch(() => {});
          await api.post('/api/sair');
          await atualizarSessao(); atualizarAcesso();
          ir('/', { substituir: true });
        } catch (ex) { avisar(erroDe(ex), true); }
      } }, 'Sair da conta'))
  ];
}
