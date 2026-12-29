/**
 * B.I. Diretoria — Tela 1 (Fechamento & Comparativo: Vendas × Visitas × Documentos).
 * PORTE FIEL do mockup_bi_diretoria.html (h-screen-1): faixa navy, 4 cartões-gradiente,
 * grade de 3 colunas, tabelas com data-bars, mini-gráfico semanal, rosca e barras por equipe.
 * CSS do mockup embutido e escopado sob `.biv1` (paleta própria, look dark self-contido).
 * Cartões do topo (fontes da Econ):
 *   · Vendas → junix_vendas (Junix/ImobFlow)   · Pastas → junix_pastas (pipeline de propostas do sistema de vendas)
 *   · Check-in no plantão → c2s_plantao   · Visitas de cliente no estande → c2s_checkins
 * Tabelas/rankings abaixo ainda via RPC bi_fechamento(p_dias, p_escopo, p_manager).
 * Telas 2/3/4 = "em breve" (falta dado de anúncios/bancário/RH).
 */
import { useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import PlantaoEmpresa from "./PlantaoEmpresa";
import AnunciosGerentes from "./AnunciosGerentes";
import BiPastas from "./BiPastas";
import BiPessoas from "./BiPessoas";
import { empresa } from "@/lib/empresa";
import AvisoJunix from "@/components/manager-v10/AvisoJunix";

type Nivel = "super" | "gerente" | "corretor";

const BI_CSS = `
/* B.I. nas cores da tela do diretor (diretoria.css), 15/10: fundo claro, cartões brancos, cor só onde é sinal */
.biv1{--bi-bg:#F3F5F8;--bi-card:#FFFFFF;--bi-sunk:#EEF1F5;--bi-row2:#F7F9FB;--bi-line:#E1E6EE;--bi-hair:#F0F3F7;
  --bi-ink:#0F1B2D;--bi-ink2:#3C4B5F;--bi-mut:#5B6B80;--bi-navy:#0F1B2D;--bi-navy2:#16263D;--bi-navy3:#2A3E5C;--bi-onnavy:#9FB3CC;
  --bi-blue:#1F5C9E;--bi-blue-bg:#E6F0FB;--bi-good:#1D6B45;--bi-good-bg:#E7F4EE;--bi-red:#A8322A;--bi-red-bg:#FDECEA;--bi-org:#8A5200;--bi-org-bg:#FFF1DE;--bi-track:#E3E8EF;
  --gold:var(--bi-org);--green-bright:var(--bi-good);--red-bright:var(--bi-red);
  --sans:'Archivo',-apple-system,BlinkMacSystemFont,sans-serif;--mono:'JetBrains Mono',monospace;
  background:var(--bi-bg);border-radius:14px;overflow:hidden;font-family:var(--sans);color:var(--bi-ink);-webkit-font-smoothing:antialiased;border:1px solid var(--bi-line)}
html[data-theme="dark"] .biv1{--bi-bg:#0B1220;--bi-card:#121C2C;--bi-sunk:#182436;--bi-row2:#152031;--bi-line:#24324A;--bi-hair:#1B2638;
  --bi-ink:#E8EEF8;--bi-ink2:#A9B8CE;--bi-mut:#7B8BA3;--bi-navy:#0F1B2D;--bi-navy2:#16263D;--bi-navy3:#2A3E5C;
  --bi-blue:#6FA6E6;--bi-blue-bg:rgba(111,166,230,.15);--bi-good:#4FB585;--bi-good-bg:rgba(79,181,133,.15);--bi-red:#E8857B;--bi-red-bg:rgba(232,133,123,.15);--bi-org:#E0A34A;--bi-org-bg:rgba(224,163,74,.15);--bi-track:#1F2D42}
.biv1 *{box-sizing:border-box}
.biv1 .top-tabs-bar{background:var(--bi-card);padding:8px 16px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--bi-line);gap:10px;flex-wrap:wrap}
.biv1 .ttb-left{display:flex;gap:4px;flex-wrap:wrap;background:var(--bi-sunk);padding:3px;border-radius:10px}
.biv1 .ttb-btn{background:transparent;color:var(--bi-ink2);border:0;padding:7px 12px;border-radius:8px;font-size:12.5px;font-weight:600;cursor:pointer;font-family:var(--sans)}
.biv1 .ttb-btn:hover{color:var(--bi-ink)}
.biv1 .ttb-btn.active{background:var(--bi-navy);color:#fff}
.biv1 .ttb-right{font-size:11.5px;color:var(--bi-mut);font-weight:600}
.biv1 .top-hero{background:var(--bi-navy);color:#fff;padding:12px 22px 14px}
.biv1 .top-hero-inner{max-width:1640px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
.biv1 .brand-cluster{display:flex;align-items:center;gap:14px}
.biv1 .brand-mark{display:flex;align-items:center;gap:8px;padding-right:14px;border-right:1px solid var(--bi-navy3)}
.biv1 .brand-mark img{width:34px;height:34px;object-fit:contain}
.biv1 .brand-mark strong{font-size:18px;font-weight:800;letter-spacing:.02em}
.biv1 .hero-title-block h1{font-size:18px;font-weight:800;letter-spacing:-.01em}
.biv1 .hero-filter-badge{display:inline-block;margin-top:3px;background:var(--bi-navy2);border:1px solid var(--bi-navy3);color:var(--bi-onnavy);font-size:11px;font-weight:700;padding:2px 10px;border-radius:999px}
.biv1 .hero-controls{display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap}
.biv1 .hc-box{background:var(--bi-navy2);border:1px solid var(--bi-navy3);border-radius:8px;padding:4px 8px}
.biv1 .hc-box label{display:block;font-size:9.5px;font-weight:700;color:var(--bi-onnavy);text-transform:uppercase;letter-spacing:.05em;margin-bottom:2px}
.biv1 .hc-box select{background:var(--bi-navy);color:#fff;border:1px solid var(--bi-navy3);border-radius:5px;padding:3px 6px;font-size:11.5px;font-weight:700;font-family:var(--sans);cursor:pointer}
.biv1 .hc-buttons{display:inline-flex;background:var(--bi-navy2);border:1px solid var(--bi-navy3);border-radius:8px;padding:3px;gap:3px}
.biv1 .hc-btn{border:none;background:transparent;color:var(--bi-onnavy);padding:6px 12px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:var(--sans)}
.biv1 .hc-btn.active{background:#fff;color:var(--bi-navy);font-weight:800}
.biv1 .main-wrap{max-width:1640px;margin:0 auto;padding:16px 20px 22px}
.biv1 .hero-kpi-4{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:12px}
@media(max-width:1020px){.biv1 .hero-kpi-4{grid-template-columns:repeat(2,1fr)}}
.biv1 .gk-card{border-radius:12px;padding:14px 16px;color:var(--bi-ink);background:var(--bi-card);border:1px solid var(--bi-line);display:flex;align-items:center;gap:13px;position:relative;overflow:hidden}
.biv1 .gk-card.purple,.biv1 .gk-card.pink,.biv1 .gk-card.green,.biv1 .gk-card.blue{background:var(--bi-card)}
.biv1 .gk-icon{display:none}
.biv1 .gk-body{flex:1;min-width:0}
.biv1 .gk-lbl{font-size:11px;font-weight:700;color:var(--bi-mut);text-transform:uppercase;letter-spacing:.05em}
.biv1 .gk-val{font-family:var(--mono);font-size:23px;font-weight:800;letter-spacing:-.02em;margin:2px 0 4px;color:var(--bi-ink)}
.biv1 .gk-delta{font-size:11px;font-weight:700;background:var(--bi-sunk);color:var(--bi-ink2);padding:2px 8px;border-radius:999px;display:inline-block}
.biv1 .hybrid-grid{display:grid;grid-template-columns:1.12fr 1.52fr 330px;gap:12px;align-items:stretch}
@media(max-width:1280px){.biv1 .hybrid-grid{grid-template-columns:1fr}}
.biv1 .panel-cury{background:var(--bi-card);border:1px solid var(--bi-line);border-radius:12px;overflow:hidden;color:var(--bi-ink)}
.biv1 .p-hdr-bar{background:var(--bi-card);color:var(--bi-ink);padding:10px 12px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--bi-line);font-size:14px;font-weight:800;gap:8px;flex-wrap:wrap}
.biv1 .p-hdr-bar small{font-size:11.5px;color:var(--bi-mut);font-weight:600}
.biv1 .cascade-filter-bar{background:var(--bi-sunk);padding:8px 10px;border-bottom:1px solid var(--bi-line);display:flex;flex-direction:column;gap:6px}
.biv1 .cf-top-row{display:grid;grid-template-columns:1fr 1.1fr 1.3fr auto;gap:6px;align-items:end}
@media(max-width:900px){.biv1 .cf-top-row{grid-template-columns:1fr 1fr}}
.biv1 .cf-field label{display:block;font-size:9.5px;font-weight:800;color:var(--bi-mut);text-transform:uppercase;letter-spacing:.05em;margin-bottom:2px}
.biv1 .cf-field select,.biv1 .cf-field input{width:100%;background:var(--bi-card);color:var(--bi-ink);border:1px solid var(--bi-line);border-radius:6px;padding:5px 7px;font-size:11.5px;font-weight:600;font-family:var(--sans)}
.biv1 .cf-field input::placeholder{color:var(--bi-mut);font-weight:500}
.biv1 .cf-mode-tabs{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding-top:2px}
.biv1 .mode-pill-group{display:flex;gap:4px;flex-wrap:wrap;align-items:center}
.biv1 .m-pill{background:var(--bi-card);color:var(--bi-ink2);border:1px solid var(--bi-line);padding:4px 10px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;font-family:var(--sans)}
.biv1 .m-pill:hover{color:var(--bi-ink)}
.biv1 .m-pill.active{background:var(--bi-navy);color:#fff;border-color:var(--bi-navy)}
.biv1 .tbl-scroll{max-height:230px;overflow-y:auto}
.biv1 .tbl-scroll.tall-475{max-height:465px}
.biv1 .tbl-scroll::-webkit-scrollbar{width:6px}
.biv1 .tbl-scroll::-webkit-scrollbar-track{background:var(--bi-sunk)}
.biv1 .tbl-scroll::-webkit-scrollbar-thumb{background:var(--bi-line);border-radius:3px}
.biv1 table.h-tbl{width:100%;border-collapse:collapse;font-size:12px;color:var(--bi-ink)}
.biv1 .h-tbl thead th{position:sticky;top:0;background:var(--bi-sunk);color:var(--bi-mut);font-weight:700;padding:7px 8px;text-align:left;border-bottom:1px solid var(--bi-line);font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;z-index:2;white-space:nowrap}
.biv1 .h-tbl tbody tr{background:var(--bi-card);border-bottom:1px solid var(--bi-hair);cursor:pointer}
.biv1 .h-tbl tbody tr:nth-child(even){background:var(--bi-row2)}
.biv1 .h-tbl tbody tr:hover{background:var(--bi-sunk)}
.biv1 .h-tbl tbody tr.selected{background:var(--bi-blue-bg)!important;box-shadow:inset 3px 0 0 var(--bi-blue);font-weight:700}
.biv1 .h-tbl td{padding:6px 8px;white-space:nowrap;vertical-align:middle}
.biv1 .h-tbl .r{text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums}
.biv1 .h-tbl thead th.r{font-family:var(--sans)}
.biv1 .h-tbl tfoot td{position:sticky;bottom:0;background:var(--bi-sunk);color:var(--bi-ink);font-weight:800;padding:7px 8px;border-top:1px solid var(--bi-line);font-size:12px}
.biv1 .cell-bar-wrap{display:flex;align-items:center;justify-content:flex-end;gap:6px}
.biv1 .mini-bar-track{width:52px;height:7px;background:var(--bi-track);border-radius:4px;overflow:hidden;flex-shrink:0}
.biv1 .mini-bar-fill{height:100%;border-radius:4px;background:var(--bi-blue)}
.biv1 .mgr-cell{display:flex;align-items:center;gap:7px}
.biv1 .mgr-badge{width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;font-size:9.5px;font-weight:800;color:var(--bi-ink2);background:var(--bi-sunk);flex-shrink:0}
.biv1 .wk-chart-mini{display:flex;align-items:flex-end;justify-content:space-around;height:102px;padding:16px 8px 6px;background:var(--bi-card);border-bottom:1px solid var(--bi-line);gap:8px}
.biv1 .wk-col{flex:1;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;position:relative;cursor:pointer}
.biv1 .wk-col-val{font-family:var(--mono);font-size:10px;color:var(--bi-ink2);font-weight:700;margin-bottom:3px}
.biv1 .wk-col-bar{width:100%;max-width:44px;border-radius:4px 4px 0 0;background:var(--bi-track)}
.biv1 .wk-col-lbl{font-size:9.5px;color:var(--bi-mut);font-weight:700;margin-top:3px;text-align:center}
.biv1 .right-visual-panel{background:var(--bi-card);border:1px solid var(--bi-line);border-radius:12px;padding:14px;color:var(--bi-ink);display:flex;flex-direction:column;justify-content:space-between;gap:12px}
.biv1 .rvp-title{font-size:13.5px;font-weight:800;color:var(--bi-ink);margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}
.biv1 .donut-row{display:flex;align-items:center;gap:14px;background:var(--bi-sunk);padding:10px;border-radius:10px;border:1px solid var(--bi-line)}
.biv1 .donut-circle{width:96px;height:96px;border-radius:50%;display:grid;place-items:center;flex-shrink:0}
.biv1 .donut-inner{width:62px;height:62px;border-radius:50%;background:var(--bi-sunk);display:flex;flex-direction:column;align-items:center;justify-content:center}
.biv1 .donut-inner strong{font-family:var(--mono);font-size:14px;color:var(--bi-good)}
.biv1 .donut-inner small{font-size:9px;color:var(--bi-mut)}
.biv1 .sup-bars-list{display:flex;flex-direction:column;gap:7px}
.biv1 .sb-row{display:grid;grid-template-columns:88px 1fr;align-items:center;gap:8px;font-size:11px;cursor:pointer}
.biv1 .sb-row:hover .sb-fill{filter:brightness(1.1)}
.biv1 .sb-name{text-align:right;font-weight:700;color:var(--bi-ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.biv1 .sb-track{background:var(--bi-track);height:22px;border-radius:5px;overflow:hidden}
.biv1 .sb-fill{height:100%;background:var(--bi-blue);border-radius:5px;display:flex;align-items:center;justify-content:space-between;padding:0 8px;color:#fff;font-family:var(--mono);font-size:10.5px;font-weight:800;white-space:nowrap;min-width:0}
.biv1 .up-txt{color:var(--bi-good);font-weight:800}
.biv1 .dn-txt{color:var(--bi-red);font-weight:800}
.biv1 .bi-soon{padding:60px 20px;text-align:center;color:var(--bi-mut)}
.biv1 .bi-soon b{color:var(--bi-ink);font-size:16px}
.biv1 .bi-embed{padding:16px 20px 22px;max-width:1640px;margin:0 auto}
.biv1 .bi-embed .fech,.biv1 .bi-embed .rp{--cv-surface:var(--bi-card);--cv-border:var(--bi-line);--cv-text-main:var(--bi-ink);--cv-text-muted:var(--bi-mut)}
`;

const nf = (n: number) => (n ?? 0).toLocaleString("pt-BR");
// C2S grava "Gerente Fafa"/"LEITÃO", o Junix "FAFA"/"LEITAO": compara sem prefixo, acento, espaço e sufixo " BN"
const chaveNome = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+BN$/, "").replace(/[^A-Z0-9]/g, "");
// mesmo gerente com dois nomes no plantão (o Jaguar aparece também como "OtavioNeto")
const chaveGer = (s: string) => { const k = chaveNome((s || "").replace(/^ger[eê]n(te|cia)\s+/i, "")); return empresa().apelidos_gerente[k] || k; };
const nf1 = (n: number) => (n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const moneyM = (n: number) => (n / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "M";
const moneyFull = (n: number) => Math.round(n).toLocaleString("pt-BR");
const pct = (n: number) => (n ?? 0) + "%";
const delta = (v: number, a: number) => (a > 0 ? Math.round(((v - a) / a) * 100) : v > 0 ? 100 : 0);

export default function BiTab({ scope, managerId }: { scope: "gerente" | "super"; managerId?: string }) {
  // diretor/admin olham o placar da diretoria: sem a venda de antes de uma super entrar (junix_vendas.fora_do_placar)
  const { role } = useAuth();
  const placar = role === "DIRECTOR" || role === "ADMIN";
  const [per, setPer] = useState<"hoje" | "ontem" | "sem" | "mes" | "custom">("mes");
  const [cDe, setCDe] = useState(() => new Date(Date.now() - 3 * 36e5 - 6 * 864e5).toISOString().slice(0, 10));
  const [cAte, setCAte] = useState(() => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10));
  const rng = useMemo(() => {
    const spMs = Date.now() - 3 * 36e5;
    const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    const hoje = ymd(spMs);
    let desde = hoje, ate = hoje;
    if (per === "ontem") { desde = ymd(spMs - 864e5); ate = desde; }
    else if (per === "sem") { const dow = (new Date(spMs).getUTCDay() + 6) % 7; desde = ymd(spMs - dow * 864e5); ate = hoje; }
    else if (per === "mes") { desde = hoje.slice(0, 8) + "01"; ate = hoje; }
    else if (per === "custom") { desde = cDe <= cAte ? cDe : cAte; ate = cDe <= cAte ? cAte : cDe; }
    const nDias = Math.round((Date.parse(ate) - Date.parse(desde)) / 864e5) + 1;
    const label = per === "hoje" ? "Hoje" : per === "ontem" ? "Ontem" : per === "sem" ? "Esta semana" : per === "mes" ? "Este mês" : `${desde.split("-").reverse().slice(0, 2).join("/")}–${ate.split("-").reverse().slice(0, 2).join("/")}`;
    return { desde, ate, antDe: ymd(Date.parse(desde) - nDias * 864e5), antAte: ymd(Date.parse(desde) - 864e5), nDias, hoje, label };
  }, [per, cDe, cAte]);
  const dias = rng.nDias;
  const [screen, setScreen] = useState(1);
  const [nivel, setNivel] = useState<Nivel>("gerente");
  const [busca, setBusca] = useState("");
  const [selMgr, setSelMgr] = useState("ALL");
  const [selSuper, setSelSuper] = useState("ALL");

  // B.I. da DIRETORIA (empresa inteira): informação COMPARTILHADA — todo gerente/super
  // vê o mesmo consolidado, não filtrado por equipe. p_manager sempre null → toda a diretoria.
  const { data, isLoading } = useQuery({
    queryKey: ["biFechamento", dias, per],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("bi_fechamento", { p_dias: dias, p_escopo: "diretoria", p_manager: null });
      if (error) throw error;
      return data as any;
    },
  });

  // VENDAS = Junix (ImobFlow), venda a venda com VGV real — espelhado em junix_vendas
  // pelo /root/junix/vendas.py. Só gestor lê (a linha traz comissão de todos os níveis).
  const { data: vendasJunix = [] } = useQuery({
    queryKey: ["junixVendas", rng.desde, rng.ate, placar],
    queryFn: async () => {
      const { data, error } = await supabase.from("junix_vendas" as any)
        .select("oc, empreendimento, bloco, unidade, fase, data_contrato, data_venda, diretor, superintendente, gerente, corretor, vgv, qtd, sinal_status")
        .eq("ativo", true).in("fora_do_placar", placar ? [false] : [false, true]).gte("data_venda", rng.desde).lte("data_venda", rng.ate).order("data_venda", { ascending: false });
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  // Plantão, visitas e pastas da diretoria. O C2S traz a rede inteira no
  // check-in, então filtra pela diretoria do token (a mesma que o Junix enxerga).
  const DIRETORIA_C2S = empresa().diretoria_c2s;
  const { data: op } = useQuery({
    queryKey: ["biOperacaoEcon", rng.desde, rng.ate],
    queryFn: async () => {
      const desde = rng.desde;
      const plantao: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("c2s_plantao" as any).select("dia, corretor, gerente")
          .eq("diretor", DIRETORIA_C2S).gte("dia", desde).lte("dia", rng.ate).range(from, from + 999);
        if (error) throw error;
        plantao.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      const { data: vis } = await supabase.from("c2s_checkins" as any).select("corretor, visit_type")
        .eq("diretor", DIRETORIA_C2S).gte("created_at", desde + "T03:00:00Z").lt("created_at", new Date(Date.parse(rng.ate + "T03:00:00Z") + 864e5).toISOString());
      const visitasRows = (vis || []) as any[];
      const { data: pastasTodas } = await supabase.from("junix_pastas" as any).select("etapa, etapa_ordem, dias, status_texto");
      // 29/12: fora as paradas há 60+ dias e as reprovadas/canceladas (regra de lerPastas)
      const pastas = ((pastasTodas || []) as any[]).filter((x) => (x.dias ?? 0) < 60 && !/reprov|cancel/i.test(`${x.status_texto || ""} ${x.etapa || ""}`));
      // gerente que bate check-in no proprio nome (ex.: "JAGUAR" na equipe do Jaguar) nao conta como corretor
      const nomeGer = (g: string) => (g || "").replace(/^ger[eê]n(te|cia)\s+/i, "").trim().toUpperCase();
      const soCorretores = plantao.filter((r: any) => (r.corretor || "").trim() && (r.corretor || "").trim().toUpperCase() !== nomeGer(r.gerente));
      const presencas = new Set(soCorretores.map((r: any) => `${r.corretor.trim().toUpperCase()}|${r.dia}`)).size;
      const corretoresPlantao = new Set(soCorretores.map((r: any) => r.corretor.trim().toUpperCase())).size;
      const diasComDado = new Set(soCorretores.map((r: any) => r.dia)).size;
      const hojeSP = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
      const presentesHoje = new Set(soCorretores.filter((r: any) => r.dia === hojeSP).map((r: any) => r.corretor.trim().toUpperCase())).size;
      const mediaDia = diasComDado ? presencas / diasComDado : 0;
      const ps = (pastas || []) as any[];
      // por gerente: check-ins (corretor×dia) e visitas (corretor da visita → gerente pelo plantão)
      const gerDoCorretor = new Map<string, string>();
      const porGer = new Map<string, { checkins: Set<string>; visitas: number }>();
      const slot = (g: string) => { let x = porGer.get(g); if (!x) { x = { checkins: new Set(), visitas: 0 }; porGer.set(g, x); } return x; };
      for (const r of soCorretores) {
        const cor = r.corretor.trim().toUpperCase(), g = chaveGer(r.gerente);
        if (!g) continue;
        gerDoCorretor.set(chaveNome(cor), g);
        slot(g).checkins.add(`${cor}|${r.dia}`);
      }
      for (const v of visitasRows) { const g = gerDoCorretor.get(chaveNome(v.corretor || "")); if (g) slot(g).visitas++; }
      const porCor = new Map<string, { nome: string; gerente: string; checkins: Set<string>; visitas: number }>();
      const slotC = (nome: string, g: string) => { const k = chaveNome(nome); let x = porCor.get(k); if (!x) { x = { nome: nome.trim(), gerente: g, checkins: new Set(), visitas: 0 }; porCor.set(k, x); } if (!x.gerente && g) x.gerente = g; return x; };
      for (const r of soCorretores) slotC(r.corretor, chaveGer(r.gerente)).checkins.add(r.dia);
      for (const v of visitasRows) if ((v.corretor || "").trim()) slotC(v.corretor, gerDoCorretor.get(chaveNome(v.corretor)) || "").visitas++;
      return {
        porGerente: [...porGer.entries()].map(([g, x]) => ({ gerente: g, checkins: x.checkins.size, visitas: x.visitas })),
        porCorretor: [...porCor.entries()].map(([k, x]) => ({ chave: k, nome: x.nome, gerente: x.gerente, checkins: x.checkins.size, visitas: x.visitas })),
        presencas, corretoresPlantao, presentesHoje, mediaDia,
        visitas: visitasRows.length,
        primeirasVisitas: visitasRows.filter((v) => /primeira/i.test(v.visit_type || "")).length,
        corretoresVisita: new Set(visitasRows.map((v) => (v.corretor || "").trim().toUpperCase()).filter(Boolean)).size,
        pastasAndamento: ps.filter((x) => x.etapa_ordem >= 1 && x.etapa_ordem <= 9).length,
        pastasDocs: ps.filter((x) => x.etapa_ordem === 4).length,
        pastasAnalise: ps.filter((x) => x.etapa_ordem >= 5 && x.etapa_ordem <= 9).length,
        pastasConfirmadas: ps.filter((x) => x.etapa_ordem === 10).length,
      };
    },
  });

  // Equipe (superintendência) de cada gerente/corretor, tirada das vendas do Junix
  // (superintendente vem na linha da venda). Quando o mesmo nome aparece em mais de
  // uma super, vale a que tem mais vendas. Alimenta o filtro "Filtrar por Equipe".
  const superMap = useMemo(() => {
    const ger = new Map<string, Map<string, number>>();
    const cor = new Map<string, Map<string, number>>();
    const bump = (m: Map<string, Map<string, number>>, k: string, s: string, q: number) => {
      if (!k || !s) return; let mm = m.get(k); if (!mm) { mm = new Map(); m.set(k, mm); } mm.set(s, (mm.get(s) || 0) + q);
    };
    for (const v of vendasJunix) {
      const s = (v.superintendente || "").trim(); const q = Number(v.qtd || 1);
      bump(ger, chaveGer(v.gerente || ""), s, q); bump(cor, chaveNome(v.corretor || ""), s, q);
    }
    const top = (m: Map<string, Map<string, number>>) => { const o = new Map<string, string>(); for (const [k, mm] of m) { let best = "", bc = -1; for (const [s, c] of mm) if (c > bc) { bc = c; best = s; } o.set(k, best); } return o; };
    return { ger: top(ger), cor: top(cor) };
  }, [vendasJunix]);
  const supersEcon = useMemo(() => {
    const s = new Set<string>();
    for (const v of vendasJunix) { const x = (v.superintendente || "").trim(); if (x) s.add(x); }
    return [...s].sort().map((k) => ({ key: k, nome: k.charAt(0) + k.slice(1).toLowerCase() }));
  }, [vendasJunix]);
  const porGerenteEcon = useMemo(() => {
    const m = new Map<string, { gerente: string; checkins: number; visitas: number; vendas: number; vgv: number }>();
    const slot = (k: string, nome: string) => { let x = m.get(k); if (!x) { x = { gerente: nome, checkins: 0, visitas: 0, vendas: 0, vgv: 0 }; m.set(k, x); } return x; };
    for (const g of op?.porGerente || []) { const x = slot(g.gerente, g.gerente); x.checkins = g.checkins; x.visitas = g.visitas; }
    for (const v of vendasJunix) { const k = chaveGer(v.gerente || ""); if (!k) continue; const x = slot(k, k); x.vendas += Number(v.qtd || 1); x.vgv += Number(v.vgv || 0); }
    return [...m.values()].map((x) => ({ ...x, super: superMap.ger.get(x.gerente) || "", gerente: x.gerente.charAt(0) + x.gerente.slice(1).toLowerCase() }))
      .sort((a, b) => b.vgv - a.vgv || b.checkins - a.checkins);
  }, [op, vendasJunix, superMap]);
  const maxCheckGer = Math.max(1, ...porGerenteEcon.map((g) => g.checkins));
  const titulo = (k: string) => (k ? k.charAt(0) + k.slice(1).toLowerCase() : "—");
  const porCorretorEcon = useMemo(() => {
    const m = new Map<string, { nome: string; gerente: string; checkins: number; visitas: number; vendas: number; vgv: number }>();
    for (const c of op?.porCorretor || []) m.set(c.chave, { nome: c.nome, gerente: c.gerente, checkins: c.checkins, visitas: c.visitas, vendas: 0, vgv: 0 });
    for (const v of vendasJunix) {
      const k = chaveNome(v.corretor || ""); if (!k) continue;
      let x = m.get(k); if (!x) { x = { nome: (v.corretor || "").trim(), gerente: chaveGer(v.gerente || ""), checkins: 0, visitas: 0, vendas: 0, vgv: 0 }; m.set(k, x); }
      x.vendas += Number(v.qtd || 1); x.vgv += Number(v.vgv || 0); if (!x.gerente) x.gerente = chaveGer(v.gerente || "");
    }
    return [...m.values()].map((x) => ({ ...x, super: superMap.cor.get(chaveNome(x.nome)) || superMap.ger.get(x.gerente) || "", gerente: titulo(x.gerente) }));
  }, [op, vendasJunix, superMap]);
  // Ranking por SUPERINTENDÊNCIA: soma os gerentes de cada super (que já trazem super, vendas, VGV, check-in, visitas).
  const porSuperEcon = useMemo(() => {
    const m = new Map<string, { super: string; nome: string; checkins: number; visitas: number; vendas: number; vgv: number }>();
    for (const g of porGerenteEcon) {
      const s = g.super; if (!s) continue;
      let x = m.get(s); if (!x) { x = { super: s, nome: s.charAt(0) + s.slice(1).toLowerCase(), checkins: 0, visitas: 0, vendas: 0, vgv: 0 }; m.set(s, x); }
      x.checkins += g.checkins; x.visitas += g.visitas; x.vendas += g.vendas; x.vgv += g.vgv;
    }
    return [...m.values()];
  }, [porGerenteEcon]);
  const [ordem, setOrdem] = useState<"vgv" | "checkins" | "visitas">("vgv");
  const rankEcon = useMemo(() => {
    let arr: any[] = nivel === "super" ? porSuperEcon.slice() : nivel === "corretor" ? porCorretorEcon.slice() : porGerenteEcon.map((g) => ({ ...g, nome: g.gerente }));
    if (selSuper !== "ALL") arr = arr.filter((l) => l.super === selSuper);
    if (nivel === "corretor" && selMgr !== "ALL") arr = arr.filter((l) => l.gerente === selMgr);
    if (busca.trim()) { const q = busca.toLowerCase(); arr = arr.filter((l) => (l.nome || "").toLowerCase().includes(q)); }
    const chave = (l: any) => (ordem === "vgv" ? [l.vgv, l.vendas, l.checkins] : ordem === "checkins" ? [l.checkins, l.visitas, l.vgv] : [l.visitas, l.checkins, l.vgv]);
    return arr.sort((a, b) => { const x = chave(a), y = chave(b); for (let i = 0; i < 3; i++) if (y[i] !== x[i]) return y[i] - x[i]; return 0; });
  }, [nivel, porCorretorEcon, porGerenteEcon, porSuperEcon, selMgr, selSuper, busca, ordem]);
  const maxRank = Math.max(1, ...rankEcon.map((l) => (ordem === "vgv" ? l.vgv : ordem === "checkins" ? l.checkins : l.visitas)));

  const { data: ant } = useQuery({
    queryKey: ["biAnteriorEcon", rng.antDe, rng.antAte, placar],
    queryFn: async () => {
      const ms = 86400000;
      const ate = rng.antAte;  // último dia do período anterior
      const de = rng.antDe;    // primeiro dia do período anterior
      const { data: vs } = await supabase.from("junix_vendas" as any).select("vgv, qtd")
        .eq("ativo", true).in("fora_do_placar", placar ? [false] : [false, true]).gte("data_venda", de).lte("data_venda", ate);
      const plantao: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("c2s_plantao" as any).select("dia, corretor, gerente")
          .eq("diretor", DIRETORIA_C2S).gte("dia", de).lte("dia", ate).range(from, from + 999);
        if (error) throw error;
        plantao.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      const ger = (g: string) => (g || "").replace(/^ger[eê]n(te|cia)\s+/i, "").trim().toUpperCase();
      const checkins = new Set(plantao.filter((r) => (r.corretor || "").trim() && r.corretor.trim().toUpperCase() !== ger(r.gerente))
        .map((r) => `${r.corretor.trim().toUpperCase()}|${r.dia}`)).size;
      const { count: visitas } = await supabase.from("c2s_checkins" as any).select("id", { count: "exact", head: true })
        .eq("diretor", DIRETORIA_C2S).gte("created_at", de + "T03:00:00Z").lt("created_at", new Date(Date.parse(ate + "T03:00:00Z") + ms).toISOString());
      const v = (vs || []) as any[];
      return { vendas: v.reduce((a, x) => a + Number(x.qtd || 1), 0), vgv: v.reduce((a, x) => a + Number(x.vgv || 0), 0), checkins, visitas: visitas || 0 };
    },
  });

  const vjQtd = vendasJunix.reduce((a, v) => a + Number(v.qtd || 1), 0);
  const vjVgv = vendasJunix.reduce((a, v) => a + Number(v.vgv || 0), 0);
  const vjConfirmadas = vendasJunix.filter((v) => /confirmada/i.test(v.fase || "")).length;

  const t = data?.totais;
  const ticket = Number(t?.ticket_medio || 320000);
  const gerentes = (data?.por_gerente || []) as any[];
  const corretores = (data?.por_corretor || []) as any[];
  const vgvTot = Number(t?.vendas || 0) * ticket;

  // linhas do centro conforme nível + filtros
  const linhas = useMemo(() => {
    let arr = (nivel === "corretor" ? corretores : gerentes).slice();
    if (nivel === "corretor" && selMgr !== "ALL") arr = arr.filter((l) => (l.gerente_apelido || "") === selMgr);
    if (busca.trim()) { const q = busca.toLowerCase(); arr = arr.filter((l) => (l.nome || l.apelido || "").toLowerCase().includes(q)); }
    return arr.sort((a, b) => Number(b.vendas || 0) - Number(a.vendas || 0));
  }, [gerentes, corretores, nivel, selMgr, busca]);

  const maxCenter = Math.max(1, ...linhas.map((l) => Number(l.vendas || 0)));
  const topGer = useMemo(() => gerentes.slice().sort((a, b) => Number(b.vendas || 0) - Number(a.vendas || 0)).slice(0, 8), [gerentes]);
  const maxGer = Math.max(1, ...topGer.map((l) => Number(l.vendas || 0)));
  // produtos (não temos por-empreendimento): reaproveita os gerentes como linhas do painel esquerdo
  const prod = topGer.slice(0, 7);
  const maxProd = Math.max(1, ...prod.map((l) => Number(l.vendas || 0)));

  const nomeDe = (l: any) => l.nome || l.apelido || "—";
  const rowVgv = (l: any) => Number(l.vendas || 0) * ticket;

  return (
    <div className="biv1">
      <style>{BI_CSS}</style>

      {/* BARRA DAS 4 TELAS */}
      <div className="top-tabs-bar">
        <div className="ttb-left">
          <button className={`ttb-btn${screen === 1 ? " active" : ""}`} onClick={() => setScreen(1)}>TELA 1: Vendas × Visitas × Docs</button>
          <button className={`ttb-btn${screen === 2 ? " active" : ""}`} onClick={() => setScreen(2)}>📣 TELA 2: Anúncios por gerente</button>
          <button className={`ttb-btn${screen === 3 ? " active" : ""}`} onClick={() => setScreen(3)}>🏦 TELA 3: Pastas & Análise Bancária</button>
          <button className={`ttb-btn${screen === 4 ? " active" : ""}`} onClick={() => setScreen(4)}>👥 TELA 4: Pessoas, Contratação & Retenção</button>
          <button className={`ttb-btn${screen === 5 ? " active" : ""}`} onClick={() => setScreen(5)}>TELA 5: Plantão — Empresa toda</button>
        </div>
        <div className="ttb-right">Dados reais · vendas + plantão + Comandra</div>
      </div>

      {screen === 5 ? (
        <PlantaoEmpresa />
      ) : screen === 2 ? (
        <AnunciosGerentes diasInicial={dias} />
      ) : screen === 3 ? (
        <BiPastas managerId={managerId} />
      ) : screen === 4 ? (
        <BiPessoas managerId={managerId} />
      ) : (
        <>
          {/* FAIXA NAVY DO TOPO */}
          <header className="top-hero">
            <div className="top-hero-inner">
              <div className="brand-cluster">
                <div className="brand-mark"><img src="/comandra-lobo.png" alt="" /><strong>COMANDRA</strong></div>
                <div className="hero-title-block">
                  <h1>Fechamento &amp; Comparativo — Vendas × Visitas × Documentos</h1>
                  <span className="hero-filter-badge">
                    DIRETORIA (visão compartilhada) · {nf(porGerenteEcon.length)} Gerentes · {nf(porCorretorEcon.length)} Corretores · {rng.label}
                  </span>
                </div>
              </div>
              <div className="hero-controls">
                <div className="hc-box">
                  <label>Período</label>
                  <select value={per} onChange={(e) => setPer(e.target.value as any)}>
                    <option value="hoje">Hoje</option>
                    <option value="ontem">Ontem</option>
                    <option value="sem">Esta semana</option>
                    <option value="mes">Este mês</option>
                    <option value="custom">Escolher data…</option>
                  </select>
                </div>
                {per === "custom" && (
                  <div className="hc-box" style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
                    <div><label>De</label><input type="date" value={cDe} max={rng.hoje} onChange={(e) => e.target.value && setCDe(e.target.value)} style={{ background: "var(--bi-navy)", color: "#fff", border: "1px solid var(--bi-navy3)", borderRadius: 5, padding: "3px 5px", fontSize: 11.5, colorScheme: "dark" }} /></div>
                    <div><label>Até</label><input type="date" value={cAte} max={rng.hoje} onChange={(e) => e.target.value && setCAte(e.target.value)} style={{ background: "var(--bi-navy)", color: "#fff", border: "1px solid var(--bi-navy3)", borderRadius: 5, padding: "3px 5px", fontSize: 11.5, colorScheme: "dark" }} /></div>
                  </div>
                )}
                <div className="hc-buttons">
                  <button className={`hc-btn${nivel === "gerente" ? " active" : ""}`} onClick={() => setNivel("gerente")}>🧑‍💼 {nf(porGerenteEcon.length)} Gerentes</button>
                  <button className={`hc-btn${nivel === "corretor" ? " active" : ""}`} onClick={() => setNivel("corretor")}>{nf(porCorretorEcon.length)} Corretores</button>
                </div>
              </div>
            </div>
          </header>

          <div className="main-wrap">
            {isLoading || !t ? (
              <div className="panel-cury" style={{ padding: 40, textAlign: "center", color: "var(--bi-mut)" }}>Somando a operação…</div>
            ) : (
              <>
                <AvisoJunix />
                {/* 4 CARTÕES GRADIENTE */}
                <div className="hero-kpi-4">
                  <div className="gk-card purple">
                    <div className="gk-icon"></div>
                    <div className="gk-body">
                      <div className="gk-lbl">Vendas & VGV</div>
                      <div className="gk-val">{nf(vjQtd)} un · R$ {moneyM(vjVgv)}</div>
                      <div className="gk-delta">{nf(vjConfirmadas)} confirmadas · {nf(vendasJunix.length - vjConfirmadas)} com pendência</div>
                    </div>
                  </div>
                  <div className="gk-card pink">
                    <div className="gk-icon"></div>
                    <div className="gk-body">
                      <div className="gk-lbl">Visitas no plantão</div>
                      <div className="gk-val">{nf(op?.visitas ?? 0)} visitas</div>
                      <div className="gk-delta">{nf(op?.primeirasVisitas ?? 0)} primeira visita · {nf(op?.corretoresVisita ?? 0)} corretores atenderam</div>
                    </div>
                  </div>
                  <div className="gk-card green">
                    <div className="gk-icon"></div>
                    <div className="gk-body">
                      <div className="gk-lbl">Pastas</div>
                      <div className="gk-val">{nf(op?.pastasAndamento ?? 0)} em andamento</div>
                      <div className="gk-delta">{nf(op?.pastasDocs ?? 0)} anexando docs · {nf(op?.pastasAnalise ?? 0)} em análise · {nf(op?.pastasConfirmadas ?? 0)} confirmada(s)</div>
                    </div>
                  </div>
                  <div className="gk-card blue">
                    <div className="gk-icon"></div>
                    <div className="gk-body">
                      <div className="gk-lbl">Check-in no plantão (Comandra)</div>
                      <div className="gk-val">{dias === 1 ? `${nf(op?.presencas ?? 0)} check-ins` : `${nf1(op?.mediaDia ?? 0)} por dia`}</div>
                      <div className="gk-delta">{dias === 1 ? `${nf(op?.corretoresPlantao ?? 0)} corretores` : `${nf(op?.presencas ?? 0)} check-ins · ${nf(op?.corretoresPlantao ?? 0)} corretores em ${dias} dias`}</div>
                    </div>
                  </div>
                </div>

                {/* VENDAS DO PERÍODO — JUNIX */}
                <div className="panel-cury" style={{ marginBottom: 12 }}>
                  <div className="p-hdr-bar"><span>Vendas do período</span><small>{nf(vjQtd)} un · R$ {moneyFull(vjVgv)} VGV</small></div>
                  <div className="tbl-scroll">
                    <table className="h-tbl">
                      <thead><tr><th>Contrato</th><th>Corretor</th><th>Gerente</th><th>Superint.</th><th>Empreendimento</th><th>Unidade</th><th>Fase</th><th style={{ textAlign: "right" }}>VGV</th></tr></thead>
                      <tbody>
                        {vendasJunix.length ? vendasJunix.map((v) => (
                          <tr key={`${v.oc}-${v.unidade}`}>
                            <td>{v.data_venda ? new Date(v.data_venda + "T12:00:00").toLocaleDateString("pt-BR") : "—"}</td>
                            <td><b>{v.corretor || "—"}</b></td>
                            <td>{v.gerente || "—"}</td>
                            <td>{v.superintendente || "—"}</td>
                            <td>{(v.empreendimento || "").replace(/^CONDOM[IÍ]NIO\s+/i, "")}</td>
                            <td>{[v.bloco, v.unidade].filter(Boolean).join(" · ")}</td>
                            <td><span className={/confirmada/i.test(v.fase || "") ? "up-txt" : "dn-txt"}>{v.fase || "—"}</span></td>
                            <td style={{ textAlign: "right", fontFamily: "var(--mono)" }}>R$ {moneyFull(Number(v.vgv || 0))}</td>
                          </tr>
                        )) : <tr><td colSpan={8} style={{ textAlign: "center", color: "var(--bi-mut)", padding: 16 }}>Nenhuma venda no sistema de vendas neste período.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* GRADE DE 3 COLUNAS */}
                <div className="hybrid-grid">

                  {/* ESQUERDA */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div className="panel-cury">
                      <div className="p-hdr-bar"><span>🏢 Check-ins × Visitas × Vendas por Gerente</span><small>plantão + vendas</small></div>
                      <div className="tbl-scroll">
                        <table className="h-tbl">
                          <thead><tr><th>Gerente</th><th className="r">Check-ins</th><th className="r">Visitas</th><th className="r">Vendas</th><th className="r">VGV</th></tr></thead>
                          <tbody>
                            {porGerenteEcon.map((g) => (
                              <tr key={"pg" + g.gerente}>
                                <td>{g.gerente}</td>
                                <td className="r"><div className="cell-bar-wrap"><span>{nf(g.checkins)}</span><div className="mini-bar-track"><div className="mini-bar-fill" style={{ width: `${Math.round((g.checkins / maxCheckGer) * 100)}%` }} /></div></div></td>
                                <td className="r">{nf(g.visitas)}</td>
                                <td className="r">{nf(g.vendas)}</td>
                                <td className="r">{g.vgv ? moneyFull(g.vgv) : "—"}</td>
                              </tr>
                            ))}
                            {!porGerenteEcon.length ? <tr><td colSpan={5} style={{ textAlign: "center", padding: 18, color: "var(--bi-mut)" }}>Sem dados no período.</td></tr> : null}
                          </tbody>
                          <tfoot><tr><td>Total</td><td className="r">{nf(porGerenteEcon.reduce((a, g) => a + g.checkins, 0))}</td><td className="r">{nf(porGerenteEcon.reduce((a, g) => a + g.visitas, 0))}</td><td className="r">{nf(vjQtd)}</td><td className="r">{moneyFull(vjVgv)}</td></tr></tfoot>
                        </table>
                      </div>
                    </div>

                    <div className="panel-cury">
                      <div className="p-hdr-bar"><span>⚖️ Período atual × anterior</span><small>{rng.label} × {dias} dias antes</small></div>
                      <div className="wk-chart-mini">
                        {(() => {
                          const a = Number(ant?.vendas || 0); const c = vjQtd; const mx = Math.max(1, a, c);
                          return (
                            <>
                              <div className="wk-col"><div className="wk-col-val">{nf(a)} un</div><div className="wk-col-bar" style={{ height: `${Math.round((a / mx) * 70) + 6}px` }} /><div className="wk-col-lbl">Anterior</div></div>
                              <div className="wk-col"><div className="wk-col-val">{nf(c)} un</div><div className="wk-col-bar" style={{ height: `${Math.round((c / mx) * 70) + 6}px`, background: "var(--bi-blue)" }} /><div className="wk-col-lbl">Atual</div></div>
                            </>
                          );
                        })()}
                      </div>
                      <table className="h-tbl">
                        <thead><tr><th>Período</th><th className="r">Check-ins</th><th className="r">Visitas</th><th className="r">Vendas</th><th className="r">VGV</th><th className="r">Δ vendas</th></tr></thead>
                        <tbody>
                          <tr><td>Anterior</td><td className="r">{nf(ant?.checkins ?? 0)}</td><td className="r">{nf(ant?.visitas ?? 0)}</td><td className="r">{nf(ant?.vendas ?? 0)}</td><td className="r">{moneyFull(ant?.vgv ?? 0)}</td><td className="r">—</td></tr>
                          {(() => { const d = delta(vjQtd, Number(ant?.vendas || 0)); return (
                            <tr className="selected"><td>Atual ({rng.label})</td><td className="r">{nf(op?.presencas ?? 0)}</td><td className="r">{nf(op?.visitas ?? 0)}</td><td className="r">{nf(vjQtd)}</td><td className="r">{moneyFull(vjVgv)}</td><td className={`r ${d >= 0 ? "up-txt" : "dn-txt"}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}%</td></tr>
                          ); })()}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* CENTRO */}
                  <div className="panel-cury">
                    <div className="p-hdr-bar"><span>Ranking &amp; Comparativo — {nivel === "corretor" ? `${nf(rankEcon.length)} Corretores` : `${nf(rankEcon.length)} Gerentes`}</span><small>plantão + vendas</small></div>
                    <div className="cascade-filter-bar">
                      <div className="cf-mode-tabs">
                        <div className="mode-pill-group">
                          <span style={{ fontSize: 10.5, color: "var(--bi-mut)", fontWeight: 800, alignSelf: "center", marginRight: 4 }}>VISUALIZAR POR:</span>
                          {supersEcon.length > 1 ? <button className={`m-pill${nivel === "super" ? " active" : ""}`} onClick={() => { setNivel("super"); setSelSuper("ALL"); setSelMgr("ALL"); }}>🏅 Superintendentes ({nf(porSuperEcon.length)})</button> : null}
                          <button className={`m-pill${nivel === "gerente" ? " active" : ""}`} onClick={() => setNivel("gerente")}>🧑‍💼 Gerentes ({nf(porGerenteEcon.filter((g) => selSuper === "ALL" || g.super === selSuper).length)})</button>
                          <button className={`m-pill${nivel === "corretor" ? " active" : ""}`} onClick={() => setNivel("corretor")}>Corretores ({nf(porCorretorEcon.filter((c) => selSuper === "ALL" || c.super === selSuper).length)})</button>
                        </div>
                      </div>
                      <div className="cf-top-row">
                        {supersEcon.length > 1 ? (
                        <div className="cf-field">
                          <label>Filtrar por Equipe</label>
                          <select value={selSuper} onChange={(e) => { setSelSuper(e.target.value); setSelMgr("ALL"); if (e.target.value !== "ALL") setNivel("corretor"); }}>
                            <option value="ALL">Todas as equipes</option>
                            {supersEcon.map((s) => <option key={s.key} value={s.key}>{s.nome}</option>)}
                          </select>
                        </div>
                        ) : null}
                        <div className="cf-field">
                          <label>Filtrar por Gerente</label>
                          <select value={selMgr} onChange={(e) => { setSelMgr(e.target.value); setNivel("corretor"); }} disabled={nivel !== "corretor"}>
                            <option value="ALL">Todos os gerentes</option>
                            {porGerenteEcon.filter((g) => selSuper === "ALL" || g.super === selSuper).map((g) => <option key={g.gerente} value={g.gerente}>{g.gerente}</option>)}
                          </select>
                        </div>
                        <div className="cf-field">
                          <label>Ordenar</label>
                          <select value={ordem} onChange={(e) => setOrdem(e.target.value as any)}>
                            <option value="vgv">Por VGV / vendas</option>
                            <option value="checkins">Por check-ins</option>
                            <option value="visitas">Por visitas</option>
                          </select>
                        </div>
                        <div className="cf-field">
                          <label>Buscar nome</label>
                          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex: Datti, Rafael…" />
                        </div>
                      </div>
                    </div>
                    <div className="tbl-scroll tall-475">
                      <table className="h-tbl">
                        <thead>
                          <tr>
                            <th>Rank · {nivel === "super" ? "Superintendente" : nivel === "corretor" ? "Corretor (Gerente)" : "Gerente"}</th>
                            <th className="r">Check-ins</th>
                            <th className="r">Visitas</th>
                            <th className="r">Vendas</th>
                            <th className="r">VGV</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rankEcon.map((l, i) => {
                            const val = ordem === "vgv" ? l.vgv : ordem === "checkins" ? l.checkins : l.visitas;
                            return (
                              <tr key={"c" + l.nome + i} onClick={nivel === "super" ? () => { setSelSuper(l.super); setNivel("gerente"); } : undefined} style={nivel === "super" ? { cursor: "pointer" } : undefined}>
                                <td><div className="mgr-cell"><span className="mgr-badge">{i + 1}</span><span>{l.nome}{nivel === "corretor" && l.gerente && l.gerente !== "—" ? <small style={{ color: "var(--bi-mut)", fontWeight: 600 }}> · {l.gerente}</small> : null}{nivel === "super" ? <small style={{ color: "var(--bi-mut)", fontWeight: 600 }}> · ver gerentes ›</small> : null}</span></div></td>
                                <td className="r">{nf(l.checkins)}</td>
                                <td className="r">{nf(l.visitas)}</td>
                                <td className="r">{nf(l.vendas)}</td>
                                <td className="r"><div className="cell-bar-wrap"><span>{l.vgv ? moneyFull(l.vgv) : "—"}</span><div className="mini-bar-track"><div className="mini-bar-fill" style={{ width: `${Math.round((val / maxRank) * 100)}%` }} /></div></div></td>
                              </tr>
                            );
                          })}
                          {!rankEcon.length ? <tr><td colSpan={5} style={{ textAlign: "center", padding: 18, color: "var(--bi-mut)" }}>Sem dados no período.</td></tr> : null}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td>Total Consolidado</td>
                            <td className="r">{nf(t.checkins)}</td>
                            <td className="r">{nf(t.visitas)}</td>
                            <td className="r">{nf(t.docs)}</td>
                            <td className="r">{nf1(Number(t.vendas_ant))}</td>
                            <td className="r">{nf1(Number(t.vendas))}</td>
                            <td className="r up-txt">✔ {delta(Number(t.vendas), Number(t.vendas_ant))}%</td>
                            <td className="r">{moneyFull(vgvTot)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* DIREITA */}
                  <aside className="right-visual-panel">
                    <div>
                      {(() => {
                        const ck = op?.presencas ?? 0, vi = op?.visitas ?? 0, pa = op?.pastasAndamento ?? 0;
                        const taxa = ck ? Math.round((vi / ck) * 100) : 0;
                        return (
                          <>
                            <div className="rvp-title"><span>Plantão → Venda</span><span style={{ color: "var(--green-bright)", fontFamily: "var(--mono)" }} title="visitas por check-in">{pct(taxa)}</span></div>
                            <div className="donut-row">
                              <div className="donut-circle" style={{ background: `conic-gradient(var(--bi-good) 0% ${Math.min(100, taxa)}%, var(--bi-track) ${Math.min(100, taxa)}% 100%)` }}>
                                <div className="donut-inner"><strong>{nf(vi)}</strong><small>Visitas</small></div>
                              </div>
                              <div style={{ fontSize: 11.5, color: "var(--bi-mut)", lineHeight: 1.55 }}>
                                <div><strong>{nf(ck)}</strong> Check-ins</div>
                                <div><strong style={{ color: "var(--bi-good)" }}>{nf(vi)}</strong> Visitas no estande</div>
                                <div><strong style={{ color: "var(--bi-blue)" }}>{nf(pa)}</strong> Pastas em andamento</div>
                                <div><strong style={{ color: "var(--gold)" }}>{nf(vjQtd)}</strong> Vendas</div>
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div style={{ flex: 1 }}>
                      <div className="rvp-title"><span>Vendas por Gerente</span><small style={{ color: "var(--bi-mut)", fontSize: 10.5 }}>Clique p/ ver corretores</small></div>
                      <div className="sup-bars-list">
                        {(() => {
                          const lista = porGerenteEcon.slice(0, 8);
                          const mx = Math.max(1, ...lista.map((g) => g.vgv || g.checkins));
                          return lista.length ? lista.map((g, i) => (
                            <div className="sb-row" key={"g" + g.gerente} onClick={() => { setSelMgr(g.gerente); setNivel("corretor"); }}>
                              <div className="sb-name">{i + 1}. {g.gerente}</div>
                              <div className="sb-track"><div className="sb-fill" style={{ width: `${Math.max(18, Math.round(((g.vgv || g.checkins) / mx) * 100))}%` }}><span>{g.vendas ? `${nf(g.vendas)} un · R$ ${moneyM(g.vgv)}` : `${nf(g.checkins)} check-ins`}</span></div></div>
                            </div>
                          )) : <div style={{ color: "var(--bi-mut)", fontSize: 11.5 }}>Sem dados no período.</div>;
                        })()}
                      </div>
                    </div>

                    <div style={{ background: "var(--bi-sunk)", border: "1px solid var(--bi-line)", borderRadius: 9, padding: "10px 12px", fontSize: 11.5 }}>
                      <div style={{ fontWeight: 800, color: "var(--gold)", marginBottom: 5 }}>Atalho</div>
                      <button onClick={() => { setSelMgr("ALL"); setNivel("corretor"); }} style={{ width: "100%", background: "var(--bi-navy)", color: "#fff", border: "none", padding: 8, borderRadius: 6, fontWeight: 800, fontSize: 12, cursor: "pointer" }}>
                        Abrir Ranking de Corretores 
                      </button>
                    </div>
                  </aside>
                </div>

                <div style={{ fontSize: 11, color: "var(--bi-mut)", marginTop: 10, padding: "0 4px" }}>
                  Fontes: vendas, VGV e pastas = Junix · visitas no estande = C2S ({empresa().diretoria_c2s || "diretoria configurada"}) · check-in de plantão = Comandra (geolocalização; o C2S parou de enviar o ponto em 27/10, então reflete a adoção do check-in). Período anterior = mesmo número de dias, logo antes.
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
