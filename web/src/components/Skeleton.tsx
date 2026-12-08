// Skeletons leves para transições instantâneas entre telas sem congelar a interface.
export function SkeletonCartao() {
  return (
    <div className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-3.5 animate-pulse">
      <div className="flex justify-between gap-2">
        <div className="h-4 w-40 rounded-md bg-alta" />
        <div className="h-3.5 w-14 rounded-md bg-alta" />
      </div>
      <div className="h-3.5 w-52 rounded-md bg-alta" />
      <div className="flex gap-2">
        <div className="h-6 w-20 rounded-md bg-alta" />
        <div className="h-6 w-24 rounded-md bg-alta" />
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
      <div className="h-7 w-48 rounded-lg bg-alta" />
      <div className="h-14 w-full rounded-xl bg-alta" />
      <div className="grid grid-cols-2 gap-2">
        <div className="h-20 rounded-xl bg-alta" />
        <div className="h-20 rounded-xl bg-alta" />
      </div>
      <div className="h-24 w-full rounded-xl bg-alta" />
    </div>
  );
}
