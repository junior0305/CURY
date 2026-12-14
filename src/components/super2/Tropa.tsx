import EquipeTopo from "@/components/equipe/EquipeTopo";
// Gestão de Equipes da Superintendência — 100% no Design System do Cockpit do Gerente
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/AuthProvider";
import TropaV4, { TROPA_CSS_REF } from "@/pages/manager-v10/TropaV4";
import { useTheme } from "@/contexts/ThemeContext";
import CadastrarGerente from "@/components/superintendente/CadastrarGerente";
import CadastrarCorretor from "@/components/manager-v10/CadastrarCorretor";
import { useConsolidadoSuper } from "@/hooks/useConsolidadoSuper";
import { useEscopoSuper } from "./escopo";
import { usePeriodoSuper } from "./Periodo";
import { enviarPeloMeuChip } from "@/hooks/useCobrarPessoa";

const nf = (n: number) => (n ?? 0).toLocaleString("pt-BR");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export default function Tropa({ superId }: { superId: string }) {
  const qc = useQueryClient();
  const { mode } = useTheme();
  const { session } = useAuth();
  const p = usePeriodoSuper("7d");
  const { supers, carregando } = useEscopoSuper(superId, p.dias);
  const { data: cons } = useConsolidadoSuper(superId, p.dias);

  const gerentes = useMemo(
    () => supers.flatMap((s) => s.gerentes).filter((g) => !/revisor/i.test(g.nome)),
    [supers]
  );

  const [ger, setGer] = useState<string>("geral");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<"leads" | "carteira" | "conversa" | "plantao">("leads");
  const [modalGerenteAberto, setModalGerenteAberto] = useState(false);
  const [modalCorretorAberto, setModalCorretorAberto] = useState(false);

  useEffect(() => {
    if (ger !== "geral" && !gerentes.some((g) => g.id === ger)) setGer("geral");
  }, [gerentes, ger]);

  const vendasDe = (id: string) => cons?.linhas.find((l) => l.id === id)?.vendas ?? 0;
  const visitasDe = (id: string) => cons?.linhas.find((l) => l.id === id)?.visitas ?? 0;

  const corretores = useMemo(
    () =>
      gerentes
        .flatMap((g) => (g.corretores_lista ?? []).map((c) => ({ ...c, gerente: g.nome, gerenteId: g.id })))
        .sort((a, b) =>
          ordem === "leads"
            ? b.leads_periodo - a.leads_periodo
            : ordem === "carteira"
            ? b.carteira - a.carteira
            : ordem === "conversa"
            ? b.em_conversa - a.em_conversa
            : Number(!!b.plantao_hoje) - Number(!!a.plantao_hoje)
        ),
    [gerentes, ordem]
  );

  const corretoresFiltrados = useMemo(() => {
    if (!busca.trim()) return corretores;
    const b = busca.toLowerCase();
    return corretores.filter(
      (c) => c.nome.toLowerCase().includes(b) || c.gerente.toLowerCase().includes(b)
    );
  }, [corretores, busca]);

  const tot = gerentes.reduce(
    (a, g) => ({
      cor: a.cor + g.corretores,
      on: a.on + g.online,
      pl: a.pl + g.plantao_hoje,
      plS: a.plS + g.plantao_semana,
      leads: a.leads + g.leads_periodo,
      cart: a.cart + g.carteira,
      conv: a.conv + g.em_conversa,
      vendas: a.vendas + vendasDe(g.id),
      visitas: a.visitas + visitasDe(g.id),
    }),
    { cor: 0, on: 0, pl: 0, plS: 0, leads: 0, cart: 0, conv: 0, vendas: 0, visitas: 0 }
  );

  async function cobrarGerente(gerenteId: string, gerenteNome: string) {
    const texto = `${gerenteNome}, como está o alinhamento com a equipe hoje? Vi a posição de plantão e esteira aqui no painel da superintendência.`;
    await enviarPeloMeuChip({ paraId: gerenteId, rotulo: gerenteNome, mensagem: texto, motivo: "alinhamento_equipe" });
  }

  const COLS_EQ = "minmax(0,1.3fr) repeat(9,minmax(0,0.7fr)) 170px";
  const COLS_CO = "minmax(0,1.4fr) minmax(0,1fr) repeat(4,minmax(0,0.7fr)) 120px";
  const gSel = gerentes.find((g) => g.id === ger);

  return (
    <div className={`tvx tv-emb ${mode === "light" ? "tvx-light" : "tvx-dark"}`}>
      <style>{TROPA_CSS_REF()}</style>
      <style>{SUPER_CSS}</style>
      <div className="shell2 tv-main">
        {/* ── SELETOR DE EQUIPE (o que o super tem a mais que o gerente) ── */}
        <div className="tvs-sel">
          <span className="tvs-sel-l">Equipe</span>
          <button type="button" className={`tv-pill${ger === "geral" ? " on" : ""}`} onClick={() => setGer("geral")}>
            Todas as equipes <i>{tot.cor}</i>
          </button>
          {gerentes.map((g) => (
            <button key={g.id} type="button" className={`tv-pill${ger === g.id ? " on" : ""}`} onClick={() => setGer(g.id)}>
              {g.nome} <i>{g.corretores}</i>
            </button>
          ))}
          <span className="tvs-sel-acts">
            <button type="button" className="tv-addcorr" onClick={() => setModalGerenteAberto(true)}>+ Cadastrar gerente</button>
            {ger === "geral" && <button type="button" className="tv-addcorr" onClick={() => setModalCorretorAberto(true)}>+ Cadastrar corretor</button>}
          </span>
        </div>

        {ger !== "geral" ? (
          <>
            <div className="tvs-aviso">
              <span>Você está vendo a <b>equipe de {gSel?.nome ?? "Gerente"}</b> exatamente como o gerente vê.</span>
              <button type="button" className="tv-pill" onClick={() => setGer("geral")}>← Voltar para todas as equipes</button>
            </div>
            <TropaV4 key={ger} gerenteId={ger} embutido />
          </>
        ) : (
          <>
            <header className="tv-top">
              <div>
                <h1>Tropa &amp; Plantão <span className="tv-mode">Todas as equipes</span></h1>
                <p>Superintendência · soma das equipes · {p.texto}. Clique numa equipe para ver a tela do gerente.</p>
                <div className="tv-agora">
                  <span className="tv-agora-lbl">Período:</span>
                  {(["hoje", "7d", "30d"] as const).map((k) => (
                    <button key={k} type="button" className={`tv-pill${p.per === k ? " on" : ""}`} onClick={() => p.setPer(k)}>
                      {k === "hoje" ? "Hoje" : k === "7d" ? "7 dias" : "Mês"}
                    </button>
                  ))}
                  <span className="tv-badge"><span className="tv-dot verde" /> <b>{tot.on} logados</b> no CRM</span>
                  <span className="tv-badge"><span className="tv-dot azul" /> <b>{tot.pl} no plantão</b> hoje</span>
                </div>
              </div>
            </header>

            {carregando ? (
              <div className="tv-vazio">Somando as equipes da superintendência…</div>
            ) : (
              <>
                <section className="tv-cards">
                  <article className="tv-card azul"><div className="tv-card-h"><span>Corretores na tropa</span></div><div className="tv-val"><b className="azul">{nf(tot.cor)}</b><i>corretores</i></div><div className="tv-card-f">{tot.on} online agora · {gerentes.length} equipes</div></article>
                  <article className="tv-card roxoC"><div className="tv-card-h"><span>Plantão presencial</span></div><div className="tv-val"><b className="roxo">{nf(tot.pl)}</b><i>hoje</i></div><div className="tv-card-f">{nf(tot.plS)} na semana</div></article>
                  <article className="tv-card azul"><div className="tv-card-h"><span>Leads recebidos</span></div><div className="tv-val"><b>{nf(tot.leads)}</b><i>leads</i></div><div className="tv-card-f">{nf(tot.cart)} em carteira · {pct(tot.conv, tot.cart)}% em conversa</div></article>
                  <article className="tv-card verde"><div className="tv-card-h"><span>Vendas confirmadas</span></div><div className="tv-val"><b className="verde">{nf(tot.vendas)}</b><i>un</i></div><div className="tv-card-f">{nf(tot.visitas)} visitas comparecidas</div></article>
                </section>

                <h2 className="tvs-h2">Comparativo de equipes <span>· só o super vê · clique para abrir a equipe</span></h2>
                <div className="tv-panel tvs-scroll"><div className="tv-tbl" style={{ minWidth: 1050 }}>
                  <div className="tv-tr tv-th" style={{ gridTemplateColumns: COLS_EQ }}>
                    <span>Equipe (gerente)</span><span className="r">Corretores</span><span className="r">Online</span><span className="r">Plantão hoje</span><span className="r">Plantão sem.</span><span className="r">Leads</span><span className="r">Carteira</span><span className="r">Em conversa</span><span className="r">Visitas</span><span className="r">Vendas</span><span />
                  </div>
                  {gerentes.map((g) => {
                    const vd = vendasDe(g.id);
                    return (
                      <div key={g.id} className="tv-tr" style={{ gridTemplateColumns: COLS_EQ }}>
                        <span className="tv-corr"><span className="tv-av">{(g.nome || "?").slice(0, 2).toUpperCase()}</span><b>{g.nome}</b></span>
                        <span className="r tvs-m">{g.corretores}</span>
                        <span className="r tvs-m verde">{g.online}</span>
                        <span className="r tvs-m azul">{g.plantao_hoje}</span>
                        <span className="r tvs-m tv-dim">{g.plantao_semana}</span>
                        <span className="r tvs-m">{g.leads_periodo}</span>
                        <span className="r tvs-m">{g.carteira}</span>
                        <span className="r tvs-m azul">{g.em_conversa} <small className="tv-dim">({pct(g.em_conversa, g.carteira)}%)</small></span>
                        <span className="r tvs-m">{visitasDe(g.id)}</span>
                        <span className={`r tvs-m ${vd > 0 ? "verde" : ""}`}>{vd}</span>
                        <span className="tv-acts">
                          <button type="button" className="tv-rol on" onClick={() => setGer(g.id)}>Abrir equipe →</button>
                          <button type="button" className="tv-act" title="Cobrar gerente no WhatsApp" onClick={() => cobrarGerente(g.id, g.nome)}>Cobrar</button>
                        </span>
                      </div>
                    );
                  })}
                </div></div>

                <div className="tvs-h2row">
                  <h2 className="tvs-h2">Todos os corretores <span>· {corretores.length} corretores</span></h2>
                  <input className="tvs-busca" type="text" placeholder="Buscar corretor ou gerente…" value={busca} onChange={(e) => setBusca(e.target.value)} />
                </div>
                <div className="tv-panel tvs-scroll"><div className="tv-tbl" style={{ minWidth: 860 }}>
                  <div className="tv-tr tv-th" style={{ gridTemplateColumns: COLS_CO }}>
                    <span>Corretor</span><span>Equipe</span>
                    <button type="button" className="tvs-ord r" onClick={() => setOrdem("plantao")}>Plantão hoje{ordem === "plantao" ? " ▾" : ""}</button>
                    <button type="button" className="tvs-ord r" onClick={() => setOrdem("leads")}>Leads{ordem === "leads" ? " ▾" : ""}</button>
                    <button type="button" className="tvs-ord r" onClick={() => setOrdem("carteira")}>Carteira{ordem === "carteira" ? " ▾" : ""}</button>
                    <button type="button" className="tvs-ord r" onClick={() => setOrdem("conversa")}>Em conversa{ordem === "conversa" ? " ▾" : ""}</button>
                    <span className="r">Último acesso</span>
                  </div>
                  {corretoresFiltrados.length === 0 ? (
                    <div className="tv-vazio">Nenhum corretor encontrado com o filtro aplicado.</div>
                  ) : corretoresFiltrados.map((c) => (
                    <div key={c.id} className="tv-tr" style={{ gridTemplateColumns: COLS_CO }}>
                      <span className="tv-corr"><span className="tv-av">{(c.nome || "?").slice(0, 2).toUpperCase()}</span><span><b>{c.nome}</b><small>{c.online ? "online agora" : "offline"}</small></span></span>
                      <button type="button" className="tvs-eq" onClick={() => setGer(c.gerenteId)}>{c.gerente}</button>
                      <span className="r">{c.plantao_hoje ? <span className="tv-b azul">No plantão</span> : <span className="tv-dim">—</span>}</span>
                      <span className="r tvs-m">{c.leads_periodo}</span>
                      <span className="r tvs-m">{c.carteira}</span>
                      <span className={`r tvs-m ${c.em_conversa > 0 ? "azul" : ""}`}>{c.em_conversa}</span>
                      <span className="r tv-dim">{c.ultimo_acesso ? new Date(c.ultimo_acesso).toLocaleDateString("pt-BR") : "nunca entrou"}</span>
                    </div>
                  ))}
                </div></div>

                {/* Equipe hoje (agenda) + Rendimento de todas as equipes — mantido */}
                <div style={{ marginTop: 22 }}><EquipeTopo donoId={superId} /></div>
              </>
            )}
          </>
        )}
      </div>
      {/* Modais de Cadastro de Gerente e Corretor */}
      {modalGerenteAberto && (
        <CadastrarGerente
          superId={superId}
          superNome={supers.find((s) => s.id === superId)?.nome ?? "Superintendente"}
          onFechar={() => setModalGerenteAberto(false)}
          onPronto={() => {
            setModalGerenteAberto(false);
            qc.invalidateQueries({ queryKey: ["diretoria"] });
          }}
        />
      )}
      {modalCorretorAberto && (
        <CadastrarCorretor
          managerId={gerentes[0]?.id || superId}
          gerentes={gerentes.map((g) => ({ id: g.id, nome: g.nome }))}
          onFechar={() => setModalCorretorAberto(false)}
          onPronto={() => {
            setModalCorretorAberto(false);
            qc.invalidateQueries({ queryKey: ["diretoria"] });
          }}
        />
      )}
    </div>
  );
}

const SUPER_CSS = `
.tvs-sel{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:14px 0 16px;padding:10px 12px;background:var(--surf);border:1px solid var(--bd);border-radius:14px}
.tvs-sel-l{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--tm);margin-right:4px}
.tvs-sel-acts{margin-left:auto;display:inline-flex;gap:8px;flex-wrap:wrap}
.tvs-aviso{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px;padding:10px 16px;border:1px solid rgba(56,189,248,.3);background:rgba(56,189,248,.06);border-radius:12px;font-size:13px;color:var(--tx)}
.tvs-aviso .tv-pill{margin-left:auto}
.tvs-h2{margin:6px 0 10px;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#C084FC}
.tvs-h2 span{color:var(--tm);font-weight:700;text-transform:none;letter-spacing:0}
.tvs-h2row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:22px}
.tvs-h2row .tvs-h2{color:var(--tm)}
.tvs-busca{font:inherit;font-size:13px;padding:8px 12px;border-radius:10px;border:1px solid var(--bd);background:var(--surf);color:var(--tx);width:280px;max-width:100%;margin-bottom:10px}
.tvs-scroll{overflow-x:auto;margin-bottom:6px}
.tvs-m{font-family:"JetBrains Mono",monospace;font-weight:700}
.tvx .tvs-ord{font:inherit;font-size:11px;text-transform:uppercase;letter-spacing:.04em;font-weight:800;color:var(--tm);background:none;border:0;padding:0;cursor:pointer}
.tvx .tvs-ord:hover{color:var(--tx)}
.tvx .tvs-eq{font:inherit;font-size:12.5px;font-weight:700;color:#C084FC;background:none;border:0;padding:0;cursor:pointer;text-align:left}
.tvx .tvs-eq:hover{text-decoration:underline}
`;
