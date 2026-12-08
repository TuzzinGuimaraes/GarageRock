// Skeletons leves para transições instantâneas entre abas sem congelar a tela.
export function SkeletonCartao() {
  return (
    <div className="grid gap-2 rounded-[10px] border border-borda border-l-[6px] border-l-tinta/30 bg-cartao p-3.5 animate-pulse">
      <div className="flex justify-between gap-2">
        <div className="h-5 w-44 rounded bg-casa" />
        <div className="h-4 w-16 rounded bg-casa" />
      </div>
      <div className="h-4 w-32 rounded bg-casa" />
      <div className="flex gap-2">
        <div className="h-6 w-20 rounded bg-casa" />
        <div className="h-6 w-24 rounded bg-casa" />
      </div>
    </div>
  );
}

export function SkeletonLista({ n = 3 }: { n?: number }) {
  return (
    <div className="grid gap-2.5" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: n }).map((_, i) => <SkeletonCartao key={i} />)}
    </div>
  );
}

export function SkeletonPagina() {
  return (
    <div className="grid gap-3 pt-4 animate-pulse" aria-busy="true" aria-label="Carregando">
      <div className="h-8 w-52 rounded bg-casa" />
      <div className="h-14 w-full rounded-[10px] bg-casa" />
      <div className="grid grid-cols-2 gap-2">
        <div className="h-20 rounded-[10px] bg-casa" />
        <div className="h-20 rounded-[10px] bg-casa" />
      </div>
      <div className="h-24 w-full rounded-[10px] bg-casa" />
    </div>
  );
}
