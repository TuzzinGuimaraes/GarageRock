// Para onde a pessoa volta depois de entrar ou criar conta (`?volta=`), só dentro do próprio app.
export function destinoSeguro(params: URLSearchParams): string {
  const v = params.get('volta') || '/';
  return v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

/**
 * Conta nova que veio do Link da banda passa pela pergunta de intenção antes de voltar ao convite (ticket 14).
 * As demais voltas (Anúncio, Estou disponível, Convite de formação) seguem direto.
 */
export function destinoDepoisDoCadastro(params: URLSearchParams): string {
  if (!params.get('volta')) return '/bem-vindo';
  const volta = destinoSeguro(params);
  return volta.startsWith('/entrar-banda/') ? `/bem-vindo?volta=${encodeURIComponent(volta)}` : volta;
}
