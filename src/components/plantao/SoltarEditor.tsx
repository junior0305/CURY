/**
 * SoltarEditor — modal pro gerente decidir a distribuição dos leads represados ANTES de soltar.
 * Mostra cada lead segurado + seletor de corretor; "Tornar igual" divide parelho entre os presentes;
 * "Soltar" executa o mapa escolhido (represados_acao com p_atribuicoes). Ver [[project_represa_noturna]].
 */
import { useEffect, useMemo, useState } from "react";
import { Loader2, X, Scale } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type Lead = { id: string; nome: string; origem: string; desde: string };
type Cor = { id: string; nome: string; presente: boolean };

const CSS = `
.se-dim{position:fixed;inset:0;background:rgba(10,20,36,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px}
.se-box{background:var(--card,#fff);color:var(--ink,#132338);border:1px solid var(--line,#e5e7eb);border-radius:16px;width:100%;max-width:520px;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.3);font-family:Inter,system-ui,sans-serif}
.se-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:16px 18px;border-bottom:1px solid var(--line,#eee)}
.se-top b{font-size:16px}
.se-x{all:unset;cursor:pointer;color:var(--ink-3,#8a97a8);border-radius:8px;padding:4px;display:flex}
.se-x:hover{background:var(--sunk,#f1f5f9)}
.se-load,.se-vazio{padding:28px;text-align:center;color:var(--ink-3,#8a97a8);display:flex;gap:8px;align-items:center;justify-content:center}
.se-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 18px;font-size:13px;color:var(--ink-2,#5a6b7e)}
.se-ig{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;background:var(--brand,#2563EB);color:#fff;font-weight:700;font-size:13px;border-radius:10px;padding:8px 12px}
.se-ig:hover{filter:brightness(1.06)}
.se-list{overflow-y:auto;padding:0 18px;display:flex;flex-direction:column;gap:8px}
.se-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line-2,#f0f3f7)}
.se-row:first-child{border-top:0}
.se-lead{flex:1;min-width:0;display:flex;flex-direction:column}
.se-lead b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.se-lead span{font-size:11.5px;color:var(--ink-3,#8a97a8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.se-sel{flex:none;width:168px;max-width:50%;font:inherit;font-size:13px;padding:8px 10px;border:1px solid var(--line,#d7dde6);border-radius:10px;background:var(--bg,#fff);color:var(--ink,#132338)}
.se-resumo{display:flex;flex-wrap:wrap;gap:6px;padding:12px 18px;border-top:1px solid var(--line,#eee)}
.se-chip{background:var(--sunk,#f1f5f9);border-radius:999px;padding:5px 10px;font-size:12.5px;color:var(--ink-2,#5a6b7e)}
.se-chip b{color:var(--ink,#132338)}
.se-dim2{font-size:12.5px;color:var(--ink-3,#8a97a8)}
.se-conf{all:unset;cursor:pointer;margin:0 18px 10px;text-align:center;background:var(--good,#16a34a);color:#fff;font-weight:800;font-size:15px;border-radius:12px;padding:13px;display:flex;gap:8px;align-items:center;justify-content:center}
.se-conf:hover{filter:brightness(1.05)} .se-conf:disabled{opacity:.6;cursor:default}
.se-foot{margin:0 18px 16px;font-size:11.5px;color:var(--ink-3,#8a97a8);line-height:1.4}
.se-box .spin{animation:se-spin 1s linear infinite}@keyframes se-spin{to{transform:rotate(360deg)}}
`;

export default function SoltarEditor({ open, onClose, como, onDone }: {
  open: boolean; onClose: () => void; como?: string | null; onDone?: () => void;
}) {
  const sb = supabase as any;
  const [leads, setLeads] = useState<Lead[]>([]);
  const [cors, setCors] = useState<Cor[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [soltando, setSoltando] = useState(false);

  // divide os leads parelho entre os presentes (ou todos, se ninguém presente)
  const igualar = (ls: Lead[], base: Cor[]) => {
    const pool = base.filter((c) => c.presente);
    const alvo = pool.length ? pool : base;
    const m: Record<string, string> = {};
    if (alvo.length) ls.forEach((l, i) => { m[l.id] = alvo[i % alvo.length].id; });
    return m;
  };

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    (async () => {
      try {
        const { data } = await sb.rpc("represados_lista", { p_como: como || null });
        const ls = ((data?.leads ?? []) as Lead[]);
        const cs = ((data?.corretores ?? []) as Cor[]);
        setLeads(ls); setCors(cs); setMap(igualar(ls, cs));
      } catch { toast.error("Não consegui carregar os leads segurados."); }
      setLoading(false);
    })();
  }, [open, como]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = {};
    Object.values(map).forEach((b) => { if (b) c[b] = (c[b] || 0) + 1; });
    const nomeDe = (id: string) => cors.find((x) => x.id === id)?.nome || "Corretor";
    return Object.entries(c).map(([id, qtd]) => ({ nome: nomeDe(id), qtd })).sort((a, b) => b.qtd - a.qtd);
  }, [map, cors]);

  const escolhidos = Object.values(map).filter(Boolean).length;

  async function soltar() {
    const atrib = Object.fromEntries(Object.entries(map).filter(([, v]) => v));
    if (!Object.keys(atrib).length) { toast.error("Escolha ao menos um corretor."); return; }
    setSoltando(true);
    const { data, error } = await sb.rpc("represados_acao", { p_como: como || null, p_executar: true, p_atribuicoes: atrib });
    setSoltando(false);
    if (error) {
      const m = String(error.message || "");
      toast.error(m.includes("entrar_como") ? "Saia do 'Entrar como' pra soltar." : m.includes("sem_permissao") ? "Sem permissão." : "Não consegui soltar.");
      return;
    }
    toast.success(`${(data as any)?.total ?? Object.keys(atrib).length} lead(s) soltos ✅`);
    onDone?.(); onClose();
  }

  if (!open) return null;
  return (
    <div className="se-dim" onClick={onClose}>
      <style>{CSS}</style>
      <div className="se-box" onClick={(e) => e.stopPropagation()}>
        <div className="se-top">
          <b>Distribuir {leads.length} lead{leads.length !== 1 ? "s" : ""} segurado{leads.length !== 1 ? "s" : ""}</b>
          <button className="se-x" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        {loading ? <div className="se-load"><Loader2 className="spin" size={18} /> carregando…</div>
          : leads.length === 0 ? <div className="se-vazio">Nenhum lead segurado agora.</div>
          : (
          <>
            <div className="se-bar">
              <span>Escolha quem recebe cada um — ou</span>
              <button className="se-ig" onClick={() => setMap(igualar(leads, cors))}><Scale size={15} /> Tornar igual</button>
            </div>
            <div className="se-list">
              {leads.map((l) => (
                <div className="se-row" key={l.id}>
                  <div className="se-lead"><b>{l.nome}</b><span>{l.origem}</span></div>
                  <select className="se-sel" value={map[l.id] || ""} onChange={(e) => setMap((m) => ({ ...m, [l.id]: e.target.value }))}>
                    <option value="">— escolher —</option>
                    {cors.map((c) => <option key={c.id} value={c.id}>{c.presente ? "● " : "○ "}{c.nome}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="se-resumo">
              {contagem.length ? contagem.map((x, i) => <span key={i} className="se-chip">{x.nome} <b>{x.qtd}</b></span>)
                : <span className="se-dim2">ninguém escolhido ainda</span>}
            </div>
            <button className="se-conf" onClick={soltar} disabled={soltando || !escolhidos}>
              {soltando ? <><Loader2 size={15} className="spin" /> Soltando…</> : `Soltar ${escolhidos}`}
            </button>
            <p className="se-foot">● = no plantão/online agora · ○ = fora. "Tornar igual" divide parelho entre os presentes.</p>
          </>
        )}
      </div>
    </div>
  );
}
