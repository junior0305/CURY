// Central de Leads & Performance — mockup final (v5) embutido (visual) + DADO REAL.
// O visual/markup vem de leadsMockup.ts (CSS/HTML/JS escopados em .mlr). Aqui ligamos os
// numeros reais: funil, pilulas de situacao, tabela de leads e o pulso do Hoje, respeitando
// o periodo escolhido e o escopo do usuario (gerente = sua equipe; super/diretor/admin = RLS).
import { useEffect, useRef, useCallback } from "react";
import { useTheme } from "@/contexts/ThemeContext";
import { RailV10, loadFonts } from "@/components/manager-v10/RailV10";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "sonner";
import { cobrarFila } from "@/hooks/useLeads";
import { lerContasDoDono } from "@/lib/fbContas";
import { CSS, HTML, JS } from "./leadsMockup";

// garante a data grudada no topo ao rolar + token --good p/ a tabela da justiça
const STY = `.mlr .sticky-header-bar{position:sticky;top:0;z-index:950;background:var(--bg)}.mlr{--good:#10B981}
/* valores/numeros que o mockup cravou em branco: usar o token de texto p/ ler no tema claro */
.mlr .ptile b,.mlr .bar-row .vl,.mlr .dchip .v,.mlr .sline b,.mlr .rep-top b,.mlr .prev-l b,.mlr .repopt b,.mlr .pz b,.mlr .fstep b,.mlr .trend-row b,.mlr .copilot-bar b,.mlr .fld select,.mlr .fld input,.mlr .fe-row select{color:var(--text-main)}
.mlr .sit-badge.semdono{background:rgba(148,163,184,.16);color:var(--text-muted,#64748B);border:1px solid var(--border,#E2E8F0)}`;

const sb = supabase as any;

type Lead = {
  id: string; name: string | null; phone: string | null;
  campanha_nome: string | null; source: string | null;
  broker_id: string | null; last_broker_whatsapp_at: string | null;
  visit_scheduled_at: string | null; status: string | null; created_at: string;
};

// ── helpers de apresentacao ───────────────────────────────────────────────
const esc = (s: any) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as any)[c]);
const arg = (s: any) => esc(s).replace(/['"]/g, " ");
const fone = (t: any) => {
  const d = String(t ?? "").replace(/\D/g, "").replace(/^55/, "");
  if (d.length >= 10) { const dd = d.slice(0, 2), r = d.slice(2); return `(${dd}) ${r.slice(0, r.length - 4)}-${r.slice(-4)}`; }
  return esc(t || "—");
};
const inic = (n: string) => (n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase() || "?";
// origem legível: canal (Pescaria/Disparo/Resgate/Plantão/Discador) ou, p/ anúncio, o PRODUTO/REGIÃO do formulário (sem o "[VENDEDOR]")
function origemLabel(l: any, formNome: Record<string, string>): string {
  const s = (l.source || "").toLowerCase();
  if (s === "lista") return "🎣 Pescaria";
  if (s === "resgate") return "♻️ Resgate";
  if (s === "whatsapp" || s === "disparo") return "📢 Disparo";
  if (s === "discador") return "📞 Discador";
  if (s === "plantao" || s === "checkin") return "🏪 Plantão";
  if (s === "indicacao") return "🤝 Indicação";
  if (s === "instagram") return "📸 Instagram";
  if (s === "broker_manual" || s === "manual") return "✍️ Cadastro manual";
  if (s === "cold_pool" || s === "pool" || s === "pescado") return "🎣 Pescaria";
  // anúncio (Meta): mostra o FORMULÁRIO (que já traz a região, ex.: "THEO - ZONA LESTE"),
  // não um "Meta Ads" genérico. O nome do formulário quase sempre existe para lead do Facebook.
  const nome = (l.fb_form_id && formNome[l.fb_form_id]) || l.campanha_nome || "";
  const forma = nome.replace(/^\s*\[[^\]]*\]\s*/, "").trim();   // tira o "[VENDEDOR]" da frente
  if (forma) {
    // regiao_interesse às vezes vem com tipo de trabalho (CLT/Autônomo) — só anexo se parecer região de verdade
    const reg = (l.regiao_interesse || "").trim();
    const ehTrabalho = /^(clt|aut[oô]nomo|funcion[aá]rio|p[uú]blico|assalariado|carteira)/i.test(reg);
    return reg && !ehTrabalho && !forma.toLowerCase().includes(reg.toLowerCase()) ? `${forma} · ${reg}` : forma;
  }
  // sem formulário resolvido: só é "Meta Ads" se de fato for anúncio; senão mostra a fonte crua
  if (s === "facebook_make" || s === "fb_leadgen" || s === "meta" || s === "facebook" || l.fb_form_id || l.fb_page_id) return "Meta Ads";
  return l.source || "—";
}
const origemTxt = (l: any) => l._origem || l.campanha_nome || ({ facebook_make: "Meta Ads", lista: "🎣 Pescaria", resgate: "♻️ Resgate", indicacao: "🤝 Indicação", instagram: "📸 Instagram", whatsapp: "📢 Disparo", disparo: "📢 Disparo" } as any)[l.source || ""] || l.source || "—";
// casa o lead com o filtro "Origem" da tabela (valores do seletor: meta/disparo/discador/pescaria/plantao/indicacao)
function origemMatch(l: any, og: string): boolean {
  const s = (l.source || "").toLowerCase();
  switch (og) {
    case "meta": return s === "facebook_make" || s === "instagram" || s === "fb_leadgen" || s === "meta" || s === "facebook";
    case "manual": return s === "broker_manual" || s === "manual";
    case "disparo": return s === "whatsapp" || s === "disparo";
    case "discador": return s === "discador";
    case "pescaria": return s === "lista";
    case "plantao": return s === "plantao" || s === "checkin";
    case "indicacao": return s === "indicacao";
    default: return true;
  }
}
const tempoTxt = (l: Lead) => {
  const h = (Date.now() - new Date(l.created_at).getTime()) / 3600000;
  if (h < 1) return "há minutos"; if (h < 24) return `há ${Math.floor(h)}h`;
  const dias = Math.floor(h / 24); return `${dias} dia${dias > 1 ? "s" : ""}`;
};
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0) + "% conv.";
// Situação exclusiva por lead — 4 estados claros p/ o gerente (sem sobrepor):
//  avanço = já respondeu · sem contato = TEM corretor e não falou, até 2h (recém, no prazo)
//  no vácuo = TEM corretor e não falou há +2h (passou do prazo, cobrar) · esperando = SEM corretor (represado/sem dono)
const situ = (l: Lead): [string, string] => {
  if (l.last_broker_whatsapp_at) return ["avanco", "🟢 Em andamento"];
  if (!l.broker_id) return ["semdono", "⚪ Esperando distribuição"];
  const age2h = (Date.now() - new Date(l.created_at).getTime()) > 2 * 3600000;
  return age2h ? ["fantasma", "🔴 No vácuo (+2h)"] : ["vacuo", "🟡 Sem contato"];
};
// casa a pílula/etapa com o lead (as contagens são derivadas DAQUI, então pílula = linhas mostradas)
function segMatch(l: Lead, seg: string): boolean {
  const age2h = (Date.now() - new Date(l.created_at).getTime()) > 2 * 3600000;
  const semToque = !!l.broker_id && !l.last_broker_whatsapp_at; // recebeu e não falou
  switch (seg) {
    case "fantasma": return semToque && !age2h;                                          // Sem contato (com dono, até 2h)
    case "vacuo": return semToque && age2h;                                              // No vácuo (com dono, +2h)
    case "semdono": return !l.broker_id;                                                 // Esperando distribuição (sem corretor)
    case "junix": return false;                                                          // Pastas/Vendas vêm do sistema de vendas, não desta tabela
    case "avanco": return !!l.last_broker_whatsapp_at;                                   // Avanço (respondeu)
    case "visita": return !!l.visit_scheduled_at;                                        // etapa Visita
    case "retorno": return !!l.visit_scheduled_at && new Date(l.visit_scheduled_at).getTime() >= Date.now();
    default: return true;                                                                 // Todos
  }
}
function rowHtml(l: Lead, nm: Record<string, string>): string {
  const nome = esc(l.name || "Sem nome");
  const cor = l.broker_id ? esc(nm[l.broker_id] || "corretor") : "";
  const [bc, bt] = situ(l);
  const dcor = (l.broker_id ? (nm[l.broker_id] || "") : "sem").toLowerCase().split(" ")[0];
  const corTd = l.broker_id
    ? `<div style="display:flex;align-items:center;gap:8px"><div class="avatar-clean">${esc(inic(nm[l.broker_id] || ""))}</div><b>${cor}</b></div>`
    : `<span style="color:var(--text-dim)">Sem corretor</span>`;
  return `<tr data-type="${bc}" data-corretor="${esc(dcor)}">
    <td><input type="checkbox" class="lead-chk" data-id="${arg(l.id)}" onclick="updateBatchBar()" /></td>
    <td><b>${nome}</b><span class="mono" style="display:block;color:var(--text-dim);font-size:12px">${fone(l.phone)}</span></td>
    <td><span>${esc(origemTxt(l))}</span></td>
    <td>${corTd}</td>
    <td><span class="sit-badge ${bc}">${bt}</span></td>
    <td class="mono">${tempoTxt(l)}</td>
    <td><div class="action-btn-group">
      <button class="act-btn repassar" onclick="window.__repassarLead&&window.__repassarLead('${arg(l.id)}')">⚡ Repassar</button>
      <button class="act-btn cobrar" onclick="window.__cobrarLead&&window.__cobrarLead('${arg(l.id)}')">💬 Cobrar</button>
      <button class="act-btn ver" onclick="window.__verLead&&window.__verLead('${arg(l.id)}')">👁️ Ver</button>
    </div></td>
  </tr>`;
}

// periodo (BR = UTC-3; meia-noite BR = 03:00 UTC)
function faixa(nome: string): [string, string] {
  const nb = new Date(Date.now() - 3 * 3600 * 1000);
  const y = nb.getUTCFullYear(), m = nb.getUTCMonth(), d = nb.getUTCDate();
  const dia = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd, 3, 0, 0));
  const dow = (nb.getUTCDay() + 6) % 7; // 0 = segunda
  const agora = new Date();
  if (nome && nome.startsWith("Dia:")) {
    const [yy, mm, dd] = nome.slice(4).split("-").map(Number);
    return [dia(yy, mm - 1, dd).toISOString(), dia(yy, mm - 1, dd + 1).toISOString()];
  }
  switch (nome) {
    case "Hoje": return [dia(y, m, d).toISOString(), agora.toISOString()];
    case "Ontem": return [dia(y, m, d - 1).toISOString(), dia(y, m, d).toISOString()];
    case "Semana Passada": return [dia(y, m, d - dow - 7).toISOString(), dia(y, m, d - dow).toISOString()];
    case "Este Mês": return [dia(y, m, 1).toISOString(), agora.toISOString()];
    case "Mês Passado": return [dia(y, m - 1, 1).toISOString(), dia(y, m, 1).toISOString()];
    case "Esta Semana": default: return [dia(y, m, d - dow).toISOString(), agora.toISOString()];
  }
}
// período equivalente anterior (p/ a Tendência "x passada")
function faixaAnt(nome: string): [string, string] {
  const nb = new Date(Date.now() - 3 * 3600 * 1000);
  const y = nb.getUTCFullYear(), m = nb.getUTCMonth(), d = nb.getUTCDate();
  const dia = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd, 3, 0, 0));
  const dow = (nb.getUTCDay() + 6) % 7;
  if (nome && nome.startsWith("Dia:")) {
    const [yy, mm, dd] = nome.slice(4).split("-").map(Number);
    return [dia(yy, mm - 1, dd - 1).toISOString(), dia(yy, mm - 1, dd).toISOString()];
  }
  switch (nome) {
    case "Hoje": return [dia(y, m, d - 1).toISOString(), dia(y, m, d).toISOString()];
    case "Ontem": return [dia(y, m, d - 2).toISOString(), dia(y, m, d - 1).toISOString()];
    case "Semana Passada": return [dia(y, m, d - dow - 14).toISOString(), dia(y, m, d - dow - 7).toISOString()];
    case "Este Mês": return [dia(y, m - 1, 1).toISOString(), dia(y, m - 1, Math.min(d, 28)).toISOString()];
    case "Mês Passado": return [dia(y, m - 2, 1).toISOString(), dia(y, m - 1, 1).toISOString()];
    case "Esta Semana": default: return [dia(y, m, d - dow - 7).toISOString(), dia(y, m, d - dow).toISOString()];
  }
}

export default function LeadsCentral({ embutido = false }: { embutido?: boolean } = {}) {
  const { mode, toggle } = useTheme();
  const { session, role } = useAuth() as any;
  const box = useRef<HTMLDivElement>(null);
  const injetado = useRef(false);
  const leadsRef = useRef<Lead[]>([]);
  const nmTabRef = useRef<Record<string, string>>({});
  const filtroRef = useRef<{ seg: string; page: number; q: string; cor: string; og: string }>({ seg: "todos", page: 1, q: "", cor: "", og: "" });
  const renderRef = useRef<() => void>(() => {});
  const periodoRef = useRef<string>("Hoje");
  const anunLeadsRef = useRef<any[]>([]);

  // escopo: gerente vê a própria equipe (manager_id); super/diretor/admin deixam o RLS filtrar,
  // salvo "entrar como / drill" (?manager=<id>), que limita àquele gerente.
  const manParam = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("manager") : null;
  const scopeManager: string | null =
    role === "MANAGER" ? (session?.user?.id ?? null)
    : (["SUPERINTENDENT", "ADMIN", "DIRECTOR"].includes(role) ? (manParam || null) : (session?.user?.id ?? null));

  const nomesRef = useRef<Record<string, string>>({});

  const brokers = useCallback(async () => {
    if (Object.keys(nomesRef.current).length) return nomesRef.current;
    let q = sb.from("profiles").select("id,first_name").eq("role", "BROKER");
    if (scopeManager) q = q.eq("manager_id", scopeManager);
    const { data } = await q;
    const map: Record<string, string> = {};
    (data ?? []).forEach((b: any) => { map[b.id] = b.first_name || "corretor"; });
    nomesRef.current = map;
    return map;
  }, [scopeManager]);

  // carrega funil + pílulas + tabela para um período
  // controla a TABELA (filtro por pílula/etapa, busca, corretor e paginação real)
  const renderTabela = useCallback(() => {
    const root = box.current; if (!root) return;
    const tb = root.querySelector("#leads-tbody"); if (!tb) return;
    const { seg, q, cor, og } = filtroRef.current;
    const nm = nmTabRef.current;
    let arr = leadsRef.current.filter((l) => segMatch(l, seg));
    if (q) { const s = q.toLowerCase(); arr = arr.filter((l) => (l.name || "").toLowerCase().includes(s) || (l.phone || "").includes(s) || origemTxt(l).toLowerCase().includes(s)); }
    if (cor) arr = arr.filter((l) => (l.broker_id ? (nm[l.broker_id] || "") : "").toLowerCase().split(" ")[0] === cor);
    if (og && og !== "todas") arr = arr.filter((l) => origemMatch(l, og));
    const perPage = 50;
    const totalP = Math.max(1, Math.ceil(arr.length / perPage));
    const pg = Math.min(Math.max(1, filtroRef.current.page), totalP);
    filtroRef.current.page = pg;
    const slice = arr.slice((pg - 1) * perPage, pg * perPage);
    tb.innerHTML = slice.length ? slice.map((l) => rowHtml(l, nm)).join("")
      : `<tr><td colspan="7" style="padding:28px;text-align:center;color:var(--text-dim)">${seg === "junix" ? "Pastas e Vendas vêm do sistema de vendas — veja na aba Pastas." : "Nenhum lead neste filtro."}</td></tr>`;
    // rodapé "Mostrando X a Y de Z" + paginação funcional
    let infoEl: HTMLElement | null = null;
    root.querySelectorAll<HTMLElement>("span").forEach((s) => { if ((s.textContent || "").trim().startsWith("Mostrando")) infoEl = s; });
    if (infoEl) {
      const ini = arr.length ? (pg - 1) * perPage + 1 : 0;
      const fim = Math.min(pg * perPage, arr.length);
      (infoEl as HTMLElement).innerHTML = `Mostrando <b>${ini} a ${fim} de ${arr.length.toLocaleString("pt-BR")} leads</b>`;
      const pagBox = (infoEl as HTMLElement).nextElementSibling as HTMLElement | null;
      if (pagBox) {
        const btn = (lbl: string, p: number, dis: boolean, atual = false) => `<button class="act-btn ${atual ? "repassar" : "ver"}" data-pg="${p}" ${dis ? "disabled" : ""}>${lbl}</button>`;
        let a = Math.max(1, pg - 1); const b = Math.min(totalP, a + 2); a = Math.max(1, b - 2);
        const nums: string[] = []; for (let i = a; i <= b; i++) nums.push(btn(String(i), i, false, i === pg));
        pagBox.innerHTML = btn("Anterior", pg - 1, pg <= 1) + nums.join("") + btn("Próximo", pg + 1, pg >= totalP);
        pagBox.querySelectorAll<HTMLButtonElement>("button[data-pg]").forEach((b2) => { if (!b2.disabled) b2.addEventListener("click", () => { filtroRef.current.page = +(b2.dataset.pg || "1"); renderRef.current(); }); });
      }
    }
  }, []);
  renderRef.current = renderTabela;

  const carregar = useCallback(async (nome: string, keep = false) => {
    const root = box.current; if (!root) return;
    const [de, ate] = faixa(nome);
    let q = sb.from("leads")
      .select("id,name,phone,campanha_nome,source,fb_form_id,regiao_interesse,broker_id,last_broker_whatsapp_at,visit_scheduled_at,status,created_at")
      .gte("created_at", de).lt("created_at", ate)
      .not("status", "in", "(EXCLUDED,ABANDONED)")
      .order("created_at", { ascending: false }).limit(5000);
    if (scopeManager) q = q.eq("manager_id", scopeManager);
    const [{ data }, nm0] = await Promise.all([q, brokers()]);
    const ls = (data ?? []) as any[];
    // resolve o nome de QUALQUER corretor que aparece (gerente recebendo direto, ou corretor de outra equipe) + nome do form p/ a origem
    const nm: Record<string, string> = { ...nm0 };
    const faltam = [...new Set(ls.map((l) => l.broker_id).filter((id: any) => !!id && !nm[id]))] as string[];
    const formIds = [...new Set(ls.map((l) => l.fb_form_id).filter(Boolean))] as string[];
    const [pfRes, catRes] = await Promise.all([
      faltam.length ? sb.from("profiles").select("id,first_name,role").in("id", faltam) : Promise.resolve({ data: [] as any[] }),
      formIds.length ? sb.from("formularios_catalogo").select("form_id,nome,nome_fonte").in("form_id", formIds) : Promise.resolve({ data: [] as any[] }),
    ]);
    (pfRes.data ?? []).forEach((p: any) => { nm[p.id] = p.first_name || (p.role === "MANAGER" ? "gerente" : "corretor"); });
    const formNome: Record<string, string> = {};
    (catRes.data ?? []).forEach((f: any) => { formNome[f.form_id] = f.nome || f.nome_fonte || ""; });
    ls.forEach((l: any) => { l._origem = origemLabel(l, formNome); });
    leadsRef.current = ls as Lead[]; nmTabRef.current = nm;

    const total = ls.length;
    // Quebra por origem: separa o que CHEGOU de anúncio do que o corretor cadastrou na mão (não confunde o fluxo real)
    const bk = root.querySelector<HTMLElement>("#origem-breakdown");
    if (bk) {
      const grp: [string, string][] = [["meta", "📣"], ["manual", "✍️"], ["pescaria", "🎣"], ["disparo", "📢"], ["discador", "📞"], ["plantao", "🏪"], ["indicacao", "🤝"]];
      const rot: Record<string, string> = { meta: "anúncio", manual: "manual", pescaria: "pescaria", disparo: "disparo", discador: "ligação", plantao: "plantão", indicacao: "indicação" };
      const partes = grp.map(([k, ic]) => ({ k, ic, n: ls.filter((l) => origemMatch(l, k)).length })).filter((x) => x.n > 0);
      bk.style.display = total ? "block" : "none";
      bk.innerHTML = total ? `De <b>${total}</b>: ` + partes.map((p) => `<span style="cursor:pointer;text-decoration:underline dotted" onclick="window.__filtraOrigem&&window.__filtraOrigem('${p.k}')">${p.ic} ${p.n} ${rot[p.k]}</span>`).join(" · ") : "";
    }
    // DERIVADAS do mesmo segMatch que filtra a tabela → a pílula sempre bate com as linhas
    const resposta = ls.filter((l) => segMatch(l, "avanco")).length;
    const vacuo = ls.filter((l) => segMatch(l, "vacuo")).length;        // com dono, sem falar +2h
    const visita = ls.filter((l) => l.visit_scheduled_at).length;
    const semContato = ls.filter((l) => segMatch(l, "fantasma")).length; // com dono, sem falar até 2h (recém)
    const avanco = resposta;
    const retorno = ls.filter((l) => segMatch(l, "retorno")).length;

    // FUNIL
    const sc = root.querySelectorAll<HTMLElement>(".funnel-stage-card .stage-count");
    const cv = root.querySelectorAll<HTMLElement>(".funnel-stage-card .stage-conv-rate");
    if (sc[0]) sc[0].textContent = String(total);
    if (sc[1]) sc[1].textContent = String(resposta);
    if (sc[2]) sc[2].textContent = String(visita);
    if (sc[3]) sc[3].textContent = "—";
    if (sc[4]) sc[4].textContent = "—";
    if (cv[1]) cv[1].textContent = pct(resposta, total);
    if (cv[2]) cv[2].textContent = pct(visita, resposta);
    if (cv[3]) cv[3].textContent = "—";
    if (cv[4]) cv[4].textContent = "—";
    // sub-textos das etapas (CPL/previsão/VGV vêm de Facebook/Junix — marcados; sem toque e agendadas reais)
    const subs = root.querySelectorAll<HTMLElement>(".funnel-stage-card .stage-sub");
    if (subs[0]) subs[0].innerHTML = `<span>CPL médio: <b class="mono">—</b></span>`;
    if (subs[1]) subs[1].innerHTML = `<span>⚠️ <b>${vacuo}</b> no vácuo (&gt;2h)</span>`;
    if (subs[2]) subs[2].innerHTML = `<span>${visita} agendada${visita !== 1 ? "s" : ""}</span>`;
    if (subs[3]) subs[3].innerHTML = `<span>Previsão: <b>—</b></span>`;
    if (subs[4]) subs[4].innerHTML = `<span>VGV: <b>—</b></span>`;

    // PÍLULAS (ordem: todos, sem contato, vácuo, avanço, retorno)
    const pb = root.querySelectorAll<HTMLElement>(".pill-health .tab-badge");
    const pv = [total, semContato, vacuo, avanco, retorno];
    pb.forEach((el, i) => { if (pv[i] != null) el.textContent = String(pv[i]); });
    const tabB = root.querySelectorAll<HTMLElement>(".lead-tab-btn .tab-badge");
    if (tabB[1]) tabB[1].textContent = total.toLocaleString("pt-BR");

    // opções reais do seletor de corretor
    const selCor = root.querySelector<HTMLSelectElement>("#select-corretor");
    if (selCor) {
      // filtro = TIME TODO do gerente (não só quem tem lead no período), senão some quase todo mundo
      const nomes = [...new Set(Object.values(nm0 || {}).map((n: any) => String(n || "").split(" ")[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      selCor.innerHTML = `<option value="">Todos os Corretores</option>` + nomes.map((n) => `<option value="${esc(n.toLowerCase())}">${esc(n)}</option>`).join("");
    }

    // TABELA — reset do filtro e render (controlada por renderTabela).
    // No auto-refresh (keep) preserva o filtro/página que o gestor está usando.
    if (!keep) filtroRef.current = { seg: "todos", page: 1, q: "", cor: "", og: "" };
    renderRef.current();

    // COPILOTO (topo) — insight real simples: corretor com mais leads sem toque
    const porCorretor: Record<string, number> = {};
    ls.forEach((l) => { if (l.broker_id && !l.last_broker_whatsapp_at) porCorretor[l.broker_id] = (porCorretor[l.broker_id] || 0) + 1; });
    const pior = Object.entries(porCorretor).sort((a, b) => b[1] - a[1])[0];
    root.querySelectorAll<HTMLElement>(".copilot-bar .cb-tx").forEach((cop) => {
      const txt = pior
        ? `${esc(nm[pior[0]] || "corretor")} com ${pior[1]} sem toque · ${total} leads no período · ${semContato} sem contato`
        : `${total} leads no período · ${semContato} sem contato · ${resposta} responderam`;
      cop.innerHTML = `<b>Copiloto</b> — ${txt}`;
    });
  }, [scopeManager, brokers]);

  // pulso do Hoje (sempre "hoje", independente do período do funil)
  const pulso = useCallback(async () => {
    const root = box.current; if (!root) return;
    const [de] = faixa("Hoje");
    let q = sb.from("leads").select("broker_id,last_broker_whatsapp_at,represa_at,regiao_interesse,fb_form_id,campanha_nome")
      .gte("created_at", de).not("status", "in", "(EXCLUDED,ABANDONED)");
    if (scopeManager) q = q.eq("manager_id", scopeManager);
    const { data } = await q;
    const ls = (data ?? []) as any[];
    const entraram = ls.length;
    const distribuidos = ls.filter((l) => l.broker_id).length;
    // Represados = TODOS os leads segurados (qualquer dia), da MESMA fonte do botão "Soltar" (represados_acao),
    // pra o número bater com o botão. Antes contava só os que chegaram hoje → mostrava 0 com leads de ontem presos.
    let represados = ls.filter((l) => l.represa_at && !l.broker_id).length;
    try { const { data: rr } = await sb.rpc("represados_acao", { p_como: scopeManager || null, p_executar: false }); const rx = rr as any; if (rx && typeof rx.pendentes === "number") represados = rx.pendentes; else if (rx && typeof rx.total === "number") represados = rx.total; } catch { /* mantém o fallback do dia */ }
    const semDono = ls.filter((l) => !l.broker_id && !l.represa_at).length;
    const vacuo = ls.filter((l) => l.broker_id && !l.last_broker_whatsapp_at).length;
    const pz = root.querySelectorAll<HTMLElement>(".pulso .pz b");
    if (pz.length >= 4) { pz[0].textContent = String(entraram); pz[1].textContent = String(distribuidos); pz[2].textContent = String(represados); pz[3].textContent = String(vacuo); }
    // escopa as linhas ao painel "Leads esperando soltar" (há .rep-row em outros lugares)
    let repPanel: Element | null = null;
    root.querySelectorAll(".panel-box").forEach((p) => { const h = p.querySelector("h3"); if (h && /esperando soltar/i.test(h.textContent || "")) repPanel = p; });
    const reps = repPanel ? (repPanel as Element).querySelectorAll(".rep-row") : root.querySelectorAll(".rep-row");
    const setRep = (el: Element | undefined, n: number, label: string, btn: string) => {
      if (!el) return;
      const b = el.querySelector("b"); if (b) b.textContent = `${n} ${label}`;
      const bt = el.querySelector(".act-btn"); if (bt) bt.textContent = `${btn} (${n})`;
    };
    setRep(reps[0], represados, "segurados", "Soltar");
    setRep(reps[1], semDono, "sem dono", "Direcionar");
    // o botão "Soltar" solta de verdade (represados_acao) — necessário p/ a Antonia
    const sBtn = reps[0]?.querySelector(".act-btn");
    if (sBtn) sBtn.setAttribute("onclick", "event.stopPropagation();window.__soltarRepresados&&window.__soltarRepresados()");
    const dBtn = reps[1]?.querySelector(".act-btn");
    if (dBtn) dBtn.setAttribute("onclick", "event.stopPropagation();window.__direcionarSemDono&&window.__direcionarSemDono()");
    // prévia "se soltar agora" — LISTA os corretores presentes que vão receber (quem está no rodízio)
    let presentes: string[] = [];
    if (represados) {
      let bq = sb.from("profiles").select("first_name,last_seen_at,roleta_entrou_em,lead_assignment_enabled")
        .eq("role", "BROKER").eq("is_active", true);
      if (scopeManager) bq = bq.eq("manager_id", scopeManager);
      const { data: bs } = await bq;
      const online = Date.now() - 15 * 60_000;
      const inicioHoje = new Date(de).getTime();
      presentes = (bs ?? [])
        .filter((b: any) => b.lead_assignment_enabled !== false &&
          ((b.roleta_entrou_em && new Date(b.roleta_entrou_em).getTime() >= inicioHoje) ||
           (b.last_seen_at && new Date(b.last_seen_at).getTime() > online)))
        .map((b: any) => (b.first_name || "corretor"));
    }
    const r1 = root.querySelector("#rec-r1");
    if (r1) r1.innerHTML = `<span class="mini-lbl">${represados
      ? (presentes.length
          ? `Se soltar agora, os ${represados} represados vão, em rodízio, para: <b>${presentes.map(esc).join(", ")}</b> (${presentes.length} no plantão).`
          : `Os ${represados} estão segurados — <b>ninguém da equipe fez check-in / está online</b> agora. Quando alguém entrar no plantão, o rodízio começa.`)
      : "Nenhum lead represado no momento."}</span>`;
    const r2 = root.querySelector("#rec-r2");
    if (r2) r2.innerHTML = `<span class="mini-lbl">${semDono ? `Os ${semDono} sem dono vão para a fila exclusiva do formulário.` : "Nenhum lead sem dono no momento."}</span>`;

    // selos das abas: Hoje = "p/ resolver" (represados + sem dono); Mídia não tem contagem real → oculta
    const tabB = root.querySelectorAll<HTMLElement>(".lead-tab-btn .tab-badge");
    if (tabB[0]) tabB[0].textContent = `${represados + semDono} p/ resolver`;
    if (tabB[2]) tabB[2].style.display = "none";

    // Entrada de hoje por região (real)
    const panels = root.querySelectorAll(".panel-box");
    let entP: Element | null = null;
    panels.forEach((p) => { const h = p.querySelector("h3"); if (h && /entrada de hoje/i.test(h.textContent || "")) entP = p; });
    if (entP) {
      const sub = entP.querySelector(".panel-header span");
      if (sub) sub.textContent = `${entraram} entraram · ${distribuidos} distribuídos`;
      // Agrupa por REGIÃO real; quando não há região (o form não pergunta), pelo NOME DO FORMULÁRIO.
      // Nunca mostra "Sim/Não" (isso é resposta de pergunta do form, não região).
      const JUNK = new Set(["sim", "não", "nao", "yes", "no", "true", "false", "-", "n/a"]);
      const formIds = Array.from(new Set(ls.map((l: any) => l.fb_form_id).filter(Boolean)));
      const nomeForm: Record<string, string> = {};
      if (formIds.length) {
        const { data: cf } = await sb.from("formularios_catalogo").select("form_id,nome,nome_fonte").in("form_id", formIds as string[]);
        (cf ?? []).forEach((f: any) => { nomeForm[f.form_id] = f.nome || f.nome_fonte || ""; });
      }
      const rotulo = (l: any) => {
        const r = (l.regiao_interesse || "").trim();
        if (r && !JUNK.has(r.toLowerCase())) return r;
        return nomeForm[l.fb_form_id] || (l.campanha_nome || "").trim() || "Sem formulário";
      };
      const porReg: Record<string, number> = {};
      ls.forEach((l) => { const k = rotulo(l); porReg[k] = (porReg[k] || 0) + 1; });
      const ord = Object.entries(porReg).sort((a, b) => b[1] - a[1]).slice(0, 6);
      const max = ord.length ? ord[0][1] : 1;
      const body = entP.querySelector(".panel-header")?.nextElementSibling as HTMLElement | null;
      if (body) {
        body.innerHTML = ord.length
          ? ord.map(([r, n]) => `<div class="bar-row"><span class="nm">${esc(r)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round((n / max) * 100)}%"></div></div><span class="vl">${n}</span></div>`).join("")
          : `<div style="padding:14px;color:var(--text-dim)">Nenhum lead hoje ainda.</div>`;
      }
    }
  }, [scopeManager]);

  // "A distribuição está justa?" — por corretor, hoje (recebeu × respondeu de verdade × situação)
  const justica = useCallback(async () => {
    const root = box.current; if (!root) return;
    const panels = root.querySelectorAll(".panel-box");
    let tbody: HTMLElement | null = null;
    let painel: Element | null = null;
    panels.forEach((p) => { const h = p.querySelector("h3"); if (h && /distribui.*just/i.test(h.textContent || "")) { tbody = p.querySelector("tbody"); painel = p; } });
    if (!tbody) return;
    const setFoot = (html: string) => { const f = painel?.querySelector("p"); if (f) f.innerHTML = html; };
    const [de] = faixa("Hoje");
    let lq = sb.from("leads").select("broker_id,last_broker_whatsapp_at").gte("created_at", de).not("status", "in", "(EXCLUDED,ABANDONED)");
    if (scopeManager) lq = lq.eq("manager_id", scopeManager);
    let pq = sb.from("profiles").select("id,first_name,manager_id").eq("role", "BROKER");
    if (scopeManager) pq = pq.eq("manager_id", scopeManager);
    const [{ data: ld }, { data: pf }] = await Promise.all([lq, pq]);
    const leads = (ld ?? []) as any[];
    const nomeP: Record<string, string> = {}, mgrOf: Record<string, string | null> = {};
    (pf ?? []).forEach((p: any) => { nomeP[p.id] = p.first_name || "corretor"; mgrOf[p.id] = p.manager_id || null; });
    const g: Record<string, { rec: number; resp: number }> = {};
    leads.forEach((l: any) => { if (!l.broker_id) return; const o = g[l.broker_id] || (g[l.broker_id] = { rec: 0, resp: 0 }); o.rec++; if (l.last_broker_whatsapp_at) o.resp++; });
    let rows = Object.entries(g).map(([id, o]) => ({ id, nome: nomeP[id] || "corretor", mgr: mgrOf[id], rec: o.rec, resp: o.resp })).filter((r) => r.rec > 0);
    if (!rows.length) { tbody.innerHTML = `<tr><td colspan="5" style="padding:18px;color:var(--text-dim)">Ninguém recebeu lead ainda hoje.</td></tr>`; setFoot("Ninguém recebeu lead ainda hoje — sem distribuição pra avaliar."); return; }
    const media = rows.reduce((s, r) => s + r.rec, 0) / rows.length;
    const mgrIds = [...new Set(rows.map((r) => r.mgr).filter(Boolean))] as string[];
    const mgrName: Record<string, string> = {};
    if (mgrIds.length) { const { data: mn } = await sb.from("profiles").select("id,first_name").in("id", mgrIds); (mn ?? []).forEach((m: any) => { mgrName[m.id] = m.first_name; }); }
    const cl = (r: typeof rows[0]) => (r.rec >= media + 4 && r.resp < r.rec * 0.5) ? "afog" : (media >= 4 && r.rec <= Math.max(1, Math.floor(media - 4))) ? "pul" : "ok";
    rows.sort((a, b) => (cl(b) === "afog" ? 1 : 0) - (cl(a) === "afog" ? 1 : 0) || b.rec - a.rec);
    tbody.innerHTML = rows.map((r) => {
      const c = cl(r);
      const sit = c === "afog" ? "afogado" : c === "pul" ? "sendo pulado" : "equilibrado";
      const col = c === "afog" ? "var(--rose)" : c === "pul" ? "var(--amber)" : "var(--good)";
      const dot = r.resp < r.rec * 0.5 ? "var(--rose)" : "var(--good)";
      const sub = r.mgr && mgrName[r.mgr] ? ` <span style="color:var(--text-dim)">· ${esc(mgrName[r.mgr])}</span>` : "";
      return `<tr><td><b>${esc(r.nome)}</b>${sub}</td><td class="mono">${r.rec}</td><td><span style="color:${dot};font-weight:700">● ${r.resp}</span></td><td><span style="color:${col};font-weight:700">${sit}</span></td><td></td></tr>`;
    }).join("");
    const afog = rows.filter((r) => cl(r) === "afog"), pul = rows.filter((r) => cl(r) === "pul");
    const pontos = afog.length + pul.length;
    if (pontos) {
      const na = afog.slice(0, 2).map((r) => esc(r.nome)).join(", "), np = pul.slice(0, 2).map((r) => esc(r.nome)).join(", ");
      setFoot(`<b>${pontos} ponto${pontos > 1 ? "s" : ""} de atenção</b> (de ${rows.length} que receberam hoje). ${afog.length ? `${na} afogado${afog.length > 1 ? "s" : ""}; ` : ""}${pul.length ? `${np} sendo pulado${pul.length > 1 ? "s" : ""}. ` : ""}`);
    } else setFoot(`${rows.length} corretor${rows.length > 1 ? "es" : ""} receberam hoje — distribuição equilibrada.`);
  }, [scopeManager]);

  // RESULTADOS — tudo real a partir dos leads do período (tendência, conversão por canal,
  // quem mais transforma, 1ª resposta). Venda/meta/custo marcados (Junix/Facebook).
  const resultados = useCallback(async (nome: string) => {
    const root = box.current; if (!root) return;
    const view = root.querySelector("#view-resultados"); if (!view) return;
    const [de, ate] = faixa(nome), [pde, pate] = faixaAnt(nome);
    const campos = "source,broker_id,last_broker_whatsapp_at,visit_scheduled_at,created_at,primeiro_contato_em,atribuido_em";
    const qAtual = () => { let q = sb.from("leads").select(campos).gte("created_at", de).lt("created_at", ate).not("status", "in", "(EXCLUDED,ABANDONED)").limit(20000); if (scopeManager) q = q.eq("manager_id", scopeManager); return q; };
    const qPrev = () => { let q = sb.from("leads").select("last_broker_whatsapp_at,visit_scheduled_at").gte("created_at", pde).lt("created_at", pate).not("status", "in", "(EXCLUDED,ABANDONED)").limit(20000); if (scopeManager) q = q.eq("manager_id", scopeManager); return q; };
    let pq = sb.from("profiles").select("id,first_name,manager_id").eq("role", "BROKER");
    if (scopeManager) pq = pq.eq("manager_id", scopeManager);
    const [{ data: dA }, { data: dP }, { data: pf }] = await Promise.all([qAtual(), qPrev(), pq]);
    const ls = (dA ?? []) as any[], prev = (dP ?? []) as any[];
    const nmP: Record<string, string> = {}, mgrOf: Record<string, string | null> = {};
    (pf ?? []).forEach((p: any) => { nmP[p.id] = p.first_name || "corretor"; mgrOf[p.id] = p.manager_id || null; });
    const pctN = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
    const deltaN = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : 0);
    const find = (re: RegExp) => { let r: Element | null = null; view.querySelectorAll(".panel-box").forEach((p) => { const h = p.querySelector("h3"); if (h && re.test(h.textContent || "")) r = p; }); return r; };

    const total = ls.length, resp = ls.filter((l) => l.last_broker_whatsapp_at).length, vis = ls.filter((l) => l.visit_scheduled_at).length;
    const pTotal = prev.length, pResp = prev.filter((l) => l.last_broker_whatsapp_at).length, pVis = prev.filter((l) => l.visit_scheduled_at).length;

    // TENDÊNCIA
    const tp = find(/tend/i);
    if (tp) {
      const rows = tp.querySelectorAll<HTMLElement>(".trend-row");
      const setRow = (el: HTMLElement | undefined, val: string, up: boolean | null, delta: string) => {
        if (!el) return;
        const bb = el.querySelector("b"); if (bb) bb.textContent = val;
        const tr = el.querySelector(".tr"); if (tr) { tr.textContent = delta; (tr as HTMLElement).className = "tr " + (up == null ? "" : up ? "up" : "down"); }
      };
      setRow(rows[0], total.toLocaleString("pt-BR"), total >= pTotal, `${total >= pTotal ? "↑" : "↓"} ${Math.abs(deltaN(total, pTotal))}%`);
      setRow(rows[1], pctN(resp, total) + "%", pctN(resp, total) >= pctN(pResp, pTotal), `${pctN(resp, total) >= pctN(pResp, pTotal) ? "↑" : "↓"} ${Math.abs(pctN(resp, total) - pctN(pResp, pTotal))}pp`);
      setRow(rows[2], String(vis), vis >= pVis, `${vis >= pVis ? "↑" : "↓"} ${Math.abs(deltaN(vis, pVis))}%`);
      setRow(rows[3], "—", null, "Vendas");
      const rod = tp.querySelector("p"); if (rod) rod.textContent = pctN(resp, total) < pctN(pResp, pTotal) ? "A % de resposta caiu — time atendendo pior, não lead pior." : "A % de resposta está estável ou subindo.";
    }

    // DO LEAD ATÉ A VENDA — onde cai (Leads/Responderam/Visita reais; Pasta/Venda = Junix)
    const fp = find(/do lead|onde cai/i);
    if (fp) {
      const steps = fp.querySelectorAll<HTMLElement>(".fstep b");
      if (steps[0]) steps[0].textContent = total.toLocaleString("pt-BR");
      if (steps[1]) steps[1].innerHTML = `${resp} <i>${pctN(resp, total)}%</i>`;
      if (steps[2]) steps[2].innerHTML = `${vis} <i>${pctN(vis, total)}%</i>`;
      if (steps[3]) steps[3].innerHTML = `— <i>Vendas</i>`;
      if (steps[4]) steps[4].innerHTML = `— <i>Vendas</i>`;
      const fpp = fp.querySelector("p"); if (fpp) fpp.innerHTML = `O maior tombo é de <b>lead → resposta</b> (${100 - pctN(resp, total)}% não respondem). É onde o SLA de 1ª resposta mais pesa.`;
    }

    // CONVERSÃO POR CANAL
    const canalDe = (s: string) => (({ facebook_make: "📣 Anúncio (Meta)", lista: "🎣 Pescaria (repesca)", resgate: "♻️ Resgate", disparo: "📢 Disparo WhatsApp", whatsapp: "📢 Disparo WhatsApp", discador: "📞 Discador (ligações)", plantao: "🏪 Plantão (estande)", checkin: "🏪 Plantão (estande)", indicacao: "🤝 Indicação" } as any)[s] || (s || "Outros"));
    const porCanal: Record<string, { n: number; r: number; v: number }> = {};
    ls.forEach((l) => { const c = canalDe(l.source); const o = porCanal[c] || (porCanal[c] = { n: 0, r: 0, v: 0 }); o.n++; if (l.last_broker_whatsapp_at) o.r++; if (l.visit_scheduled_at) o.v++; });
    const cp = find(/convers.*canal/i);
    if (cp) { const tb = cp.querySelector("tbody"); if (tb) { const arr = Object.entries(porCanal).sort((a, b) => b[1].n - a[1].n);
      tb.innerHTML = arr.length ? arr.map(([c, o]) => { const rp = pctN(o.r, o.n), vp = pctN(o.v, o.n); const bom = rp >= 25, ruim = rp < 15; const ver = bom ? "melhor retorno" : ruim ? "o que menos converte" : "volume, qualidade média"; const col = bom ? "var(--good)" : ruim ? "var(--rose)" : "var(--amber)"; return `<tr><td><b>${esc(c)}</b></td><td class="mono">${o.n}</td><td class="mono" style="color:${col}">${rp}%</td><td class="mono">${vp}%</td><td class="mono" style="color:var(--text-dim)">—</td><td><span style="color:${col};font-weight:700">${ver}</span></td></tr>`; }).join("") : `<tr><td colspan="6" style="padding:16px;color:var(--text-dim)">Sem leads no período.</td></tr>`;
    }}

    // QUEM MAIS TRANSFORMA
    const porB: Record<string, { n: number; v: number }> = {};
    ls.forEach((l) => { if (!l.broker_id) return; const o = porB[l.broker_id] || (porB[l.broker_id] = { n: 0, v: 0 }); o.n++; if (l.visit_scheduled_at) o.v++; });
    const qt = find(/quem mais transforma/i);
    if (qt) { const tb = qt.querySelector("tbody"); if (tb) {
      const arr = Object.entries(porB).filter(([, o]) => o.n >= 5).map(([id, o]) => ({ id, n: o.n, taxa: o.v / o.n })).sort((a, b) => b.taxa - a.taxa).slice(0, 8);
      const mgrIds = [...new Set(arr.map((r) => mgrOf[r.id]).filter(Boolean))] as string[];
      const mgrN: Record<string, string> = {};
      if (mgrIds.length) { const { data: mn } = await sb.from("profiles").select("id,first_name").in("id", mgrIds); (mn ?? []).forEach((m: any) => { mgrN[m.id] = m.first_name; }); }
      tb.innerHTML = arr.length ? arr.map((r) => { const mg = mgrOf[r.id] && mgrN[mgrOf[r.id]!] ? ` <span style="color:var(--text-dim)">· ${esc(mgrN[mgrOf[r.id]!])}</span>` : ""; return `<tr><td><b>${esc(nmP[r.id] || "corretor")}</b>${mg}</td><td class="mono">${r.n} leads</td><td><span style="color:var(--good);font-weight:700">${Math.round(r.taxa * 100)}% viram visita</span></td></tr>`; }).join("") : `<tr><td colspan="3" style="padding:16px;color:var(--text-dim)">Ainda sem dados suficientes.</td></tr>`;
    }}

    // 1ª RESPOSTA — VELOCIDADE
    const difs = ls.filter((l) => l.primeiro_contato_em && l.atribuido_em).map((l) => (new Date(l.primeiro_contato_em).getTime() - new Date(l.atribuido_em).getTime()) / 60000).filter((x) => x >= 0 && x < 60 * 72);
    const vpnl = find(/resposta.*velocidade|1ª resposta/i);
    if (vpnl) { const body = vpnl.querySelector(".panel-header")?.nextElementSibling as HTMLElement | null; const big = body?.firstElementChild as HTMLElement | null;
      if (big) big.textContent = difs.length ? (() => { const med = difs.reduce((s, x) => s + x, 0) / difs.length; return med < 60 ? `${Math.round(med)} min` : `${(med / 60).toFixed(1)} h`; })() : "—";
    }

    // per-note + neutraliza meta/custo (Junix/Facebook)
    const note = view.querySelector<HTMLElement>(".per-note");
    if (note) note.innerHTML = `📊 O que está dando resultado — período <b>${esc(nome)}</b>. Troque o período lá em cima pra recalcular.`;
    view.querySelectorAll<HTMLElement>(".panel-box").forEach((p) => {
      const h = p.querySelector("h3")?.textContent || "";
      if (/meta de/i.test(h) || /custo/i.test(h)) {
        if (!p.querySelector(".em-breve")) {
          const body = p.querySelector(".panel-header")?.nextElementSibling as HTMLElement | null;
          const nota = `<div class="em-breve" style="padding:18px;color:var(--text-dim);font-size:13px;line-height:1.5">Dado real em breve — depende de vendas/pastas e gasto de mídia (Facebook).</div>`;
          if (body) body.outerHTML = nota; else p.insertAdjacentHTML("beforeend", nota);
        }
      }
    });
  }, [scopeManager]);

  // MÍDIA & FILAS — cards do mockup populados com as filas REAIS (formularios_catalogo + distribution_queues)
  const filas = useCallback(async () => {
    const root = box.current; if (!root) return;
    const grid = root.querySelector("#view-filas .queues-grid");
    const sel = root.querySelector<HTMLSelectElement>("#view-filas select");
    if (!grid && !sel) return;
    let arvore: string[] | null = null;
    if (scopeManager) {
      const { data } = await sb.rpc("ids_da_arvore", { p: scopeManager });
      arvore = (data ?? []).map((r: any) => (typeof r === "string" ? r : r.ids_da_arvore));
    }
    // Formulário "[GERENTE] …" ativo em página de um chefe (super) aparece pro gerente mesmo sem fila.
    let chefesSet: Set<string> | null = null;
    let leaderNames: string[] = [];
    if (scopeManager) {
      const [{ data: ac }, { data: lid }] = await Promise.all([
        sb.rpc("ids_acima", { p: scopeManager }),
        sb.from("profiles").select("first_name,role").in("id", arvore ?? []),
      ]);
      chefesSet = new Set((ac ?? []).map((r: any) => (typeof r === "string" ? r : r.ids_acima)));
      const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
      leaderNames = (lid ?? []).filter((p: any) => ["MANAGER", "SUPERINTENDENT", "DIRECTOR"].includes(p.role)).map((p: any) => norm(p.first_name || "")).filter((n: string) => n.length > 2);
    }
    const nomeDoDono = (nome: string) => { const n = (nome || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); return leaderNames.some((ln) => n.includes(ln)); };
    const [de] = faixa("Hoje");
    // "leads hoje" por formulário = contagem REAL do formulário (ele é desta estrutura), sem filtrar por manager_id —
    // leads do form da Antonia que foram pra ela como corretora ficam com manager_id do super e sumiam da conta.
    const lq = sb.from("leads").select("fb_form_id").gte("created_at", de).not("status", "in", "(EXCLUDED,ABANDONED)").not("fb_form_id", "is", null).limit(20000);
    let pq = sb.from("profiles").select("id,first_name").eq("role", "BROKER");
    if (scopeManager) pq = pq.eq("manager_id", scopeManager);
    const [{ data: cat }, { data: qs }, { data: lf }, { data: pf }] = await Promise.all([
      sb.from("formularios_catalogo").select("form_id,page_id,nome,nome_fonte,leads_7d,anuncio_ativo,owner_id"),
      sb.from("distribution_queues").select("match_value,broker_ids,roleta_de,criado_por").eq("match_field", "form_id").eq("is_active", true),
      lq, pq,
    ]);
    const arvSet = arvore ? new Set(arvore) : null;
    const inArv = (id: any) => !arvSet || (!!id && arvSet.has(id));
    const overlaps = (ids: any[]) => !arvSet || (ids || []).some((b) => arvSet!.has(b));
    const hojePorForm: Record<string, number> = {};
    (lf ?? []).forEach((l: any) => { if (l.fb_form_id) hojePorForm[l.fb_form_id] = (hojePorForm[l.fb_form_id] || 0) + 1; });
    // Visibilidade da fila = quem é DONO da fila (roleta_de / criado_por na árvore, ou corretor da árvore),
    // NÃO o owner_id do catálogo (que é chute de robô). Isolamento igual ao resto do app (hierarquia).
    const qByForm: Record<string, string[]> = {};
    (qs ?? []).forEach((q: any) => {
      if (!(inArv(q.roleta_de) || inArv(q.criado_por) || overlaps(q.broker_ids))) return;
      qByForm[q.match_value] = (q.broker_ids as string[]) || []; // 1 fila ativa por form (backend colapsa duplicadas)
    });
    const catByForm: Record<string, any> = {};
    (cat ?? []).forEach((f: any) => { catByForm[f.form_id] = f; });
    // forms visíveis: TODOS os formulários da conta de anúncio desta estrutura (owner na árvore) + os que têm fila da estrutura.
    // Assim a gestora vê a conta dela inteira (ativos e pausados), não só os com anúncio rodando.
    const idsForm = new Set<string>(Object.keys(qByForm));
    (cat ?? []).forEach((f: any) => {
      if (inArv(f.owner_id)) { idsForm.add(f.form_id); return; }
      // ativo e com nome do gerente, em página de um chefe (super) → aparece pro gerente
      if (f.anuncio_ativo && (!f.owner_id || (chefesSet && chefesSet.has(f.owner_id))) && nomeDoDono(f.nome || "")) idsForm.add(f.form_id);
    });
    const nm: Record<string, string> = {};
    (pf ?? []).forEach((p: any) => { nm[p.id] = p.first_name || "corretor"; });
    const mostrar = Array.from(idsForm).map((fid) => {
      const f = catByForm[fid] || {};
      return { form_id: fid, page_id: f.page_id || "", nome: f.nome || "", nome_fonte: f.nome_fonte || "", leads_7d: f.leads_7d ?? 0, anuncio: !!f.anuncio_ativo };
    }).filter((f) => f.anuncio || qByForm[f.form_id]).sort((a, b) => (Number(b.anuncio) - Number(a.anuncio)) || ((qByForm[b.form_id] ? 1 : 0) - (qByForm[a.form_id] ? 1 : 0)) || (b.leads_7d - a.leads_7d));
    const optsBrokers = Object.entries(nm).sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("");
    if (sel) sel.innerHTML = mostrar.length
      ? mostrar.map((f) => `<option value="${esc(f.form_id)}">Formulário — ${esc(f.nome || f.nome_fonte || f.form_id)}</option>`).join("")
      : `<option>Nenhum formulário ativo</option>`;
    if (grid) {
      grid.innerHTML = mostrar.length ? mostrar.slice(0, 24).map((f) => {
        const brokers = qByForm[f.form_id] || [];
        const ativa = brokers.length > 0;
        const chips = brokers.length
          ? brokers.slice(0, 12).map((id) => `<span class="broker-chip"><span class="dot"></span> ${esc(nm[id] || "corretor")} <button class="chip-x" title="remover" onclick="window.__filaRemover&&window.__filaRemover('${esc(f.form_id)}','${id}')">×</button></span>`).join("")
          : `<span style="color:var(--text-dim)">— sem corretores dedicados —</span>`;
        const hoje = hojePorForm[f.form_id] || 0;
        return `<div class="queue-form-card" data-form="${esc(f.form_id)}" data-page="${esc(f.page_id || "")}" data-nome="${esc(f.nome || f.nome_fonte || "")}" data-brokers='${esc(JSON.stringify(brokers))}'>
          <div class="queue-form-top"><div>
            <span class="queue-form-title">${esc(f.nome || f.nome_fonte || "Formulário")}</span>
            <span class="queue-form-sub">${ativa ? "rodízio exclusivo" : "sem fila · roleta do plantão"}</span>
          </div><span class="sit-badge ${ativa ? "retorno" : "vacuo"}">${ativa ? "🟢 Ativa" : "⚠️ Sem fila"}</span></div>
          <div style="margin-top:8px"><span>👥 ${brokers.length} corretores na roleta · <b>${hoje} leads hoje</b></span>
          <div class="queue-brokers-chips editing" style="margin-top:8px">${chips}</div></div>
          <div style="margin-top:8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <select class="fila-add-sel" style="background:var(--surface-subtle);border:1px solid var(--border);border-radius:8px;padding:6px 8px;color:var(--text-main);font-size:12px;max-width:170px"><option value="">+ corretor…</option>${optsBrokers}</select>
            <button class="act-btn ver" onclick="window.__filaAdd&&window.__filaAdd(this)">Adicionar</button>
            ${ativa ? `<button class="act-btn cobrar" title="Tira todos os corretores e deixa na roleta do plantão" onclick="window.__filaRoleta&&window.__filaRoleta('${esc(f.form_id)}')">🔄 Só roleta</button>` : ""}
          </div>
          <div style="margin-top:6px;color:var(--text-dim);font-size:11.5px">Tirando todos os corretores, os leads deste formulário voltam para a <b>roleta do plantão</b>.</div>
          ${f.anuncio ? "" : `<div style="margin-top:8px;color:var(--amber,#F59E0B);font-size:12px">anúncio pausado</div>`}
        </div>`;
      }).join("") : `<div style="padding:16px;color:var(--text-dim)">Nenhum formulário ativo com fila nesta estrutura.</div>`;
    }
    // botão "Criar fila" (topo) — liga a roleta da equipe pro formulário selecionado
    const criarBtn = Array.from(root.querySelectorAll<HTMLButtonElement>("#view-filas button")).find((b) => (b.textContent || "").trim() === "Criar fila");
    if (criarBtn) criarBtn.setAttribute("onclick", "window.__filaCriar&&window.__filaCriar()");
  }, [scopeManager]);

  // ANÚNCIOS (META) — por DATA do período (edge fb-conta-gerente, ao vivo da conta) + "Ver" lista os leads da campanha
  const anuncios = useCallback(async (nome: string) => {
    const root = box.current; if (!root) return;
    const sub = root.querySelector("#sub-anuncios"); if (!sub) return;
    const dono = scopeManager;
    const tb = sub.querySelector(".leads-table tbody");
    const note = sub.querySelector<HTMLElement>(".per-note");
    const brl = (n: number) => "R$ " + (n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    const setCard = (cls: string, show: boolean, titulo?: string, texto?: string) => {
      const card = sub.querySelector<HTMLElement>("." + cls); if (!card) return;
      card.style.display = show ? "" : "none";
      if (show) { const h = card.querySelector("h4"); if (h && titulo) h.textContent = titulo; const p = card.querySelector("p"); if (p && texto) p.innerHTML = texto; }
    };
    const semAlerta = () => ["lead-caro", "aumentar-verba", "trocar-criativo", "leads-queimados"].forEach((c) => setCard(c, false));
    if (!dono) { if (tb) tb.innerHTML = `<tr><td colspan="7" style="padding:16px;color:var(--text-dim)">Entre na página de um gerente pra ver os anúncios da conta dele.</td></tr>`; semAlerta(); return; }
    const [de0, ate0] = faixa(nome);
    const ymd = (iso: string, a: boolean) => new Date(new Date(iso).getTime() - 3 * 3600 * 1000 - (a ? 1000 : 0)).toISOString().slice(0, 10);
    const de = ymd(de0, false), ate = ymd(ate0, true);
    if (tb) tb.innerHTML = `<tr><td colspan="7" style="padding:16px;color:var(--text-dim)">Lendo as campanhas no Facebook (${esc(nome)})… pode levar alguns segundos.</td></tr>`;
    if (note) note.innerHTML = `📅 Gasto, leads e CPL da Meta no período <b>${esc(nome)}</b> dos anúncios que alimentam seus formulários (inclui os direcionados por um diretor/super). <b>Só leitura</b> — pra você apontar ajustes ao dono da campanha. Visita/venda entram com as vendas confirmadas.`;
    let lq = sb.from("leads").select("id,name,phone,fb_campaign_id,fb_form_id,campanha_nome,broker_id,created_at,status")
      .gte("created_at", de0).lt("created_at", ate0).not("status", "in", "(EXCLUDED,ABANDONED)").limit(20000);
    if (dono) lq = lq.eq("manager_id", dono);
    const norm = (s: any) => (s || "").toString().trim().toLowerCase();
    // árvore do gestor — pra saber quais forms são DELE (ele recebe os leads), mesmo que a CONTA seja do diretor
    let arvSet: Set<string> | null = null;
    if (dono) { const { data: arvD } = await sb.rpc("ids_da_arvore", { p: dono }); arvSet = new Set((arvD ?? []).map((r: any) => (typeof r === "string" ? r : r.ids_da_arvore))); }
    const inArv = (id: any) => !arvSet || (!!id && arvSet.has(id));
    const overlap = (ids: any[]) => !arvSet || (ids || []).some((b: string) => arvSet!.has(b));
    const [{ data: qs }, { data: cat }, { data: ld }] = await Promise.all([
      sb.from("distribution_queues").select("match_value,roleta_de,criado_por,broker_ids").eq("match_field", "form_id").eq("is_active", true),
      sb.from("formularios_catalogo").select("form_id,nome,anuncios,owner_id"),
      lq,
    ]);
    anunLeadsRef.current = (ld ?? []) as any[];
    // forms direcionados a este gestor (ele RECEBE) ou que a conta dele possui
    const meusForms = new Set<string>();
    (qs ?? []).forEach((q: any) => { if (inArv(q.roleta_de) || inArv(q.criado_por) || overlap(q.broker_ids)) meusForms.add(q.match_value); });
    (cat ?? []).forEach((f: any) => { if (inArv(f.owner_id)) meusForms.add(f.form_id); });
    // contas a ler = a do gestor + a de quem é DONO dos forms dele (ex.: o diretor que direcionou o form)
    const donos = new Set<string>(); if (dono) donos.add(dono);
    (cat ?? []).forEach((f: any) => { if (meusForms.has(f.form_id) && f.owner_id) donos.add(f.owner_id); });
    const contas = (await Promise.all([...donos].map((d) => lerContasDoDono(d, de, ate)))).flat();
    // os leads são por FORMULÁRIO; o catálogo liga cada nome de campanha ao seu form (anuncios = "camp1 · camp2 · …")
    const campToForm: Record<string, string> = {};
    (cat ?? []).forEach((f: any) => {
      if (f.nome) campToForm[norm(f.nome)] = f.form_id;
      String(f.anuncios || "").split("·").forEach((a: string) => { const k = norm(a); if (k) campToForm[k] = f.form_id; });
    });
    const porForm: Record<string, number> = {};
    (ld ?? []).forEach((l: any) => { const k = String(l.fb_form_id || l.fb_campaign_id || ""); if (k) porForm[k] = (porForm[k] || 0) + 1; });
    let camps: any[] = [];
    (contas || []).forEach((c: any) => (c.campanhas || []).forEach((cp: any) => camps.push(cp)));
    // só as campanhas cujo FORMULÁRIO é da estrutura do gestor (não expõe as outras campanhas do diretor)
    if (arvSet) camps = camps.filter((c: any) => { const fid = campToForm[norm(c.nome)]; return !!fid && meusForms.has(fid); });
    const cpl = (c: any) => { const n = c.leads || 0; return n > 0 ? (c.gasto || 0) / n : 0; };
    if (!tb) return;
    if (!camps.length) { tb.innerHTML = `<tr><td colspan="7" style="padding:16px;color:var(--text-dim)">Nenhuma campanha com gasto no período <b>${esc(nome)}</b> (ou a conta não respondeu agora).</td></tr>`; semAlerta(); return; }
    const arr = camps.slice().sort((a, b) => (b.ativa ? 1 : 0) - (a.ativa ? 1 : 0) || (b.gasto || 0) - (a.gasto || 0)).slice(0, 40);
    tb.innerHTML = arr.map((c: any) => {
      const n = c.leads || 0, formId = campToForm[norm(c.nome)] || "";
      const crm = formId ? (porForm[formId] ?? 0) : null;
      return `<tr>
        <td><b>${esc(c.nome || "Campanha")}</b><span style="display:block;color:var(--text-dim);font-size:12px">Meta Ads${c.ativa ? "" : " · pausada"}</span></td>
        <td class="mono">${brl(c.gasto || 0)}</td>
        <td class="mono">${n > 0 ? brl(cpl(c)) : "—"}</td>
        <td class="mono">${n} leads${crm != null ? ` <span style="color:var(--text-dim)">· ${crm} no CRM</span>` : ""}</td>
        <td class="mono" style="color:var(--text-dim)">—</td>
        <td class="mono" style="color:var(--text-dim)">—</td>
        <td><div class="action-btn-group"><button class="act-btn ver" onclick="window.__verCampanha&&window.__verCampanha('${esc(formId)}','${arg(c.nome || "Campanha")}')">👁️ Ver</button></div></td>
      </tr>`;
    }).join("");
    const comCpl = camps.filter((c: any) => (c.leads || 0) > 0).sort((a: any, b: any) => cpl(b) - cpl(a));
    const media = comCpl.length ? comCpl.reduce((s: number, c: any) => s + cpl(c), 0) / comCpl.length : 0;
    if (comCpl.length) {
      const caro = comCpl[0], barato = comCpl[comCpl.length - 1];
      setCard("lead-caro", true, `${caro.nome} — CPL ${brl(cpl(caro))}`, `Custo por lead ${cpl(caro) > media ? `acima da média (${brl(media)})` : "na média"} no período. Gasto ${brl(caro.gasto)} → ${caro.leads} leads.`);
      setCard("aumentar-verba", true, `${barato.nome} — CPL ${brl(cpl(barato))}`, `Melhor custo por lead do período. Gasto ${brl(barato.gasto)} → ${barato.leads} leads — dá pra escalar.`);
    } else { setCard("lead-caro", false); setCard("aumentar-verba", false); }
    setCard("trocar-criativo", false); setCard("leads-queimados", false);
  }, [scopeManager]);

  loadFonts();

  // sempre aponta para as funções atuais (evita closure velho no seletor de período)
  const periodFns = useRef({ carregar, resultados, anuncios });
  periodFns.current = { carregar, resultados, anuncios };

  // injeta o JS do mockup uma vez e religa o seletor de período p/ recarregar dado real
  useEffect(() => {
    if (injetado.current) return;
    injetado.current = true;
    const s = document.createElement("script");
    s.id = "mlr-script"; s.textContent = JS;
    document.body.appendChild(s);
    const orig = (window as any).selecionarPeriodo;
    (window as any).selecionarPeriodo = (nomeP: string, el: any) => {
      try { if (orig) orig(nomeP, el); } catch { /* ok */ }
      periodoRef.current = nomeP;
      if (nomeP.startsWith("Dia:")) {
        const d = nomeP.slice(4).split("-");
        const desc = box.current?.querySelector("#periodo-descricao-txt");
        if (desc) desc.innerHTML = `📅 Mostrando os leads de <b>${d[2]}/${d[1]}/${d[0]}</b>`;
        box.current?.querySelectorAll(".per-chip").forEach((c) => c.classList.remove("active"));
      }
      periodFns.current.carregar(nomeP);
      periodFns.current.resultados(nomeP);
      periodFns.current.anuncios(nomeP);
    };
    // controle real da tabela: pílulas, etapas do funil, busca e corretor
    (window as any).filterPill = (type: string, el: any) => {
      if (el) { box.current?.querySelectorAll(".pill-health").forEach((p) => p.classList.remove("active")); el.classList.add("active"); }
      filtroRef.current.seg = type; filtroRef.current.page = 1; renderRef.current();
    };
    (window as any).selectFunnelStage = (n: number, el: any) => {
      box.current?.querySelectorAll(".funnel-stage-card").forEach((c) => c.classList.remove("active")); if (el) el.classList.add("active");
      // 1=Leads(todos) · 2=1ª resposta(avanço) · 3=Visita · 4=Pastas / 5=Vendas = Junix (não são leads desta tabela)
      const map = ["todos", "todos", "avanco", "visita", "junix", "junix"];
      filtroRef.current.seg = map[n] || "todos"; filtroRef.current.page = 1; renderRef.current();
    };
    const si = box.current?.querySelector<HTMLInputElement>("#search-leads-input");
    if (si) si.addEventListener("input", () => { filtroRef.current.q = si.value; filtroRef.current.page = 1; renderRef.current(); });
    const scSel = box.current?.querySelector<HTMLSelectElement>("#select-corretor");
    if (scSel) scSel.addEventListener("change", () => { filtroRef.current.cor = scSel.value; filtroRef.current.page = 1; renderRef.current(); });
    const soSel = box.current?.querySelector<HTMLSelectElement>("#select-origem");
    if (soSel) soSel.addEventListener("change", () => { filtroRef.current.og = soSel.value; filtroRef.current.page = 1; renderRef.current(); });
    // clicar numa origem da quebra ("✍️ 15 manual") filtra a tabela por ela
    (window as any).__filtraOrigem = (og: string) => {
      filtroRef.current.og = og; filtroRef.current.page = 1;
      const s = box.current?.querySelector<HTMLSelectElement>("#select-origem"); if (s) s.value = og;
      renderRef.current();
    };
    return () => { const e = document.getElementById("mlr-script"); if (e) e.remove(); };
  }, [carregar, resultados]);

  // (re)carrega quando o escopo/role muda
  useEffect(() => {
    if (!role) return;
    const root = box.current;
    // abre sempre no HOJE (o gerente troca se quiser)
    if (root) {
      const chips = root.querySelectorAll(".per-chip");
      let hoje: Element | null = null;
      chips.forEach((c) => { c.classList.remove("active"); if ((c.textContent || "").trim() === "Hoje") hoje = c; });
      if (hoje) (hoje as HTMLElement).classList.add("active");
      const desc = root.querySelector("#periodo-descricao-txt");
      if (desc) desc.innerHTML = "📅 Mostrando os leads de <b>Hoje</b>";
    }
    carregar("Hoje");
    resultados("Hoje");
    pulso();
    justica();
    filas();
    anuncios("Hoje");
    // refresca junto o funil/tabela do período atual (preservando filtro), pra não divergir do "entraram" do Hoje
    const t = setInterval(() => { pulso(); justica(); carregar(periodoRef.current, true); }, 60_000);
    return () => clearInterval(t);
  }, [role, scopeManager, carregar, pulso, justica, resultados, filas, anuncios]);

  // botão "Soltar" (represados) solta de verdade via RPC represados_acao
  useEffect(() => {
    (window as any).__soltarRepresados = async () => {
      try {
        const { data, error } = await sb.rpc("represados_acao", { p_como: manParam || null, p_executar: true });
        if (error) throw error;
        const d = data as any;
        const n = d?.total ?? 0, pend = d?.pendentes ?? 0;
        if (n > 0) {
          const nomes = (d?.divisao || []).map((x: any) => `${x.nome} (${x.qtd})`).join(", ");
          toast.success(`${n} represado(s) solto(s)${nomes ? ` para: ${nomes}` : ""} — corretores avisados.`);
        } else if (pend > 0) {
          const forcar = async () => {
            try {
              let lq2 = sb.from("leads").select("id").not("represa_at", "is", null).is("broker_id", null).not("status", "in", "(EXCLUDED,CONCLUDED,ABANDONED)");
              if (scopeManager) lq2 = lq2.eq("represa_equipe", scopeManager);
              const { data: ls2 } = await lq2;
              const ids2 = (ls2 ?? []).map((l: any) => l.id);
              if (!ids2.length) { toast.info("Nenhum represado."); return; }
              let pq2 = sb.from("profiles").select("id").eq("role", "BROKER").eq("is_active", true).neq("lead_assignment_enabled", false);
              if (scopeManager) pq2 = pq2.eq("manager_id", scopeManager);
              const { data: pf2 } = await pq2;
              const alvo2 = (pf2 ?? []).map((p: any) => p.id);
              if (!alvo2.length) { toast.error("Sem corretor ativo na equipe pra receber."); return; }
              const { data: r2, error: e2 } = await sb.rpc("redistribuir_lote", { p_leads: ids2, p_para: alvo2, p_como: manParam || null, p_motivo: "Soltar represados (forçado pelo gerente) — Central de Leads" });
              if (e2) throw e2;
              toast.success(`${(r2 as any)?.feitos ?? ids2.length} represado(s) distribuído(s) para a equipe.`);
              pulso(); justica();
            } catch (err: any) { toast.error(err?.message || "Não consegui distribuir."); }
          };
          toast.warning(`Ninguém da equipe está no plantão (check-in) nem online agora — os ${pend} leads ficam segurados e saem quando alguém entrar.`, {
            duration: 12000,
            action: { label: "Distribuir mesmo assim", onClick: forcar },
          });
        } else {
          toast.info("Nenhum lead represado pra soltar no momento.");
        }
        pulso(); justica();
      } catch (e: any) {
        const m = String(e?.message || "");
        toast.error(m.includes("entrar_como") ? "Saia do 'Entrar como' pra soltar." : m.includes("sem_permissao") ? "Sem permissão pra soltar aqui." : "Não consegui soltar os represados.");
      }
    };
    // "Direcionar" (sem dono): distribui os órfãos aos corretores presentes da própria estrutura (real)
    (window as any).__direcionarSemDono = async () => {
      try {
        const [de] = faixa("Hoje");
        let lq = sb.from("leads").select("id").is("broker_id", null).is("represa_at", null).gte("created_at", de).not("status", "in", "(EXCLUDED,ABANDONED)");
        if (scopeManager) lq = lq.eq("manager_id", scopeManager);
        const { data: ld } = await lq;
        const ids = (ld ?? []).map((l: any) => l.id);
        if (!ids.length) { toast.info("Nenhum lead sem dono pra direcionar."); return; }
        let pq = sb.from("profiles").select("id").eq("role", "BROKER").eq("is_active", true).neq("lead_assignment_enabled", false);
        if (scopeManager) pq = pq.eq("manager_id", scopeManager);
        const { data: pf } = await pq;
        const alvo = (pf ?? []).map((p: any) => p.id);
        if (!alvo.length) { toast.error("Sem corretor elegível pra receber."); return; }
        const { data, error } = await sb.rpc("redistribuir_lote", { p_leads: ids, p_para: alvo, p_como: manParam || null, p_motivo: "Direcionar sem dono — Central de Leads" });
        if (error) throw error;
        toast.success(`${(data as any)?.feitos ?? ids.length} lead(s) direcionado(s) aos corretores presentes.`);
        pulso(); justica(); carregar("Hoje");
      } catch (e: any) { toast.error(e?.message || "Não consegui direcionar os sem dono."); }
    };
    // Gera o CSV de um período (independente do que está na tela)
    const gerarCsv = async (de: string, ate: string) => {
      try {
        const { data, error } = await sb.rpc("leads_origem", { p_como: scopeManager || null, p_de: de, p_ate: ate });
        if (error) throw error;
        const ls = ((data as any)?.leads ?? []) as any[];
        if (!ls.length) { toast.error("Nenhum lead nesse período."); return; }
        const dh = (v: any) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
        const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
        const cab = ["data de entrada", "nome", "telefone", "email", "região", "renda", "tipo de origem", "página", "campanha", "formulário", "anúncio", "corretor", "equipe", "como chegou", "situação", "motivo de descarte", "último contato"];
        const linhas = ls.map((l: any) => [dh(l.entrou), l.nome, l.telefone, l.email, l.regiao, l.renda, l.tipo, l.pagina_nome ?? l.pagina, l.campanha, l.formulario, l.anuncio, l.corretor_nome, l.equipe_nome, l.como, l.status, l.motivo_descarte, dh(l.ultimo_contato)].map(esc).join(";"));
        const csv = "﻿" + [cab.join(";"), ...linhas].join("\n");
        try { await sb.rpc("registrar_csv", { p_filtros: { de, ate }, p_quantos: ls.length }); } catch { /* ok */ }
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a"); a.href = url; a.download = `leads_${de}_a_${ate}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast.success(`${ls.length} leads no CSV (${de} a ${ate}).`);
      } catch (e: any) { toast.error(e?.message || "Não consegui gerar o CSV."); }
    };
    // Botão "Baixar CSV": abre um seletor de datas PRÓPRIO (não mexe no período da tela)
    (window as any).__baixarCsvLeads = () => {
      const [pde, pate] = faixa(periodoRef.current || "Hoje");   // só pré-preenche com o da tela
      const host = box.current || document.body;
      const ov = document.createElement("div");
      ov.style.cssText = "position:fixed;inset:0;background:rgba(10,20,36,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px";
      ov.innerHTML = `<div style="background:var(--surface,#fff);color:var(--text-main,#132338);border-radius:16px;max-width:380px;width:100%;padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.3);font-family:inherit">
        <h3 style="margin:0 0 4px;font-size:16px;font-weight:800">⬇ Baixar leads em CSV</h3>
        <p style="margin:0 0 14px;font-size:12.5px;color:var(--text-soft,#5d6b80)">Escolha o período só do arquivo. <b>Não muda</b> o que está na tela.</p>
        <label style="display:block;font-size:12px;font-weight:700;color:var(--text-soft,#5d6b80);margin-bottom:4px">De</label>
        <input id="__csv_de" type="date" value="${pde}" style="width:100%;box-sizing:border-box;border:1px solid var(--border,#dce3ec);background:var(--surface,#fff);color:var(--text-main,#132338);border-radius:9px;padding:9px 11px;font:inherit;margin-bottom:10px">
        <label style="display:block;font-size:12px;font-weight:700;color:var(--text-soft,#5d6b80);margin-bottom:4px">Até</label>
        <input id="__csv_ate" type="date" value="${pate}" style="width:100%;box-sizing:border-box;border:1px solid var(--border,#dce3ec);background:var(--surface,#fff);color:var(--text-main,#132338);border-radius:9px;padding:9px 11px;font:inherit;margin-bottom:16px">
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button id="__csv_cancel" style="border:1px solid var(--border,#dce3ec);background:var(--surface,#fff);color:var(--text-soft,#3a4a63);font:inherit;font-weight:700;padding:9px 14px;border-radius:9px;cursor:pointer">Cancelar</button>
          <button id="__csv_ok" style="border:0;background:var(--accent,#1766d6);color:#fff;font:inherit;font-weight:800;padding:9px 16px;border-radius:9px;cursor:pointer">Baixar CSV</button>
        </div></div>`;
      host.appendChild(ov);
      const fechar = () => ov.remove();
      ov.addEventListener("click", (e) => { if (e.target === ov) fechar(); });
      (ov.querySelector("#__csv_cancel") as HTMLElement).onclick = fechar;
      (ov.querySelector("#__csv_ok") as HTMLElement).onclick = async () => {
        const de = (ov.querySelector("#__csv_de") as HTMLInputElement).value;
        const ate = (ov.querySelector("#__csv_ate") as HTMLInputElement).value;
        if (!de || !ate || de > ate) { toast.error("Escolha De e Até (De não pode ser depois de Até)."); return; }
        fechar(); await gerarCsv(de, ate);
      };
    };
    return () => { try { delete (window as any).__soltarRepresados; delete (window as any).__direcionarSemDono; delete (window as any).__baixarCsvLeads; } catch { /* ok */ } };
  }, [manParam, scopeManager, pulso, justica, carregar]);

  // filas (Mídia & Filas): add/remover corretor e criar fila de verdade (RPCs reais)
  useEffect(() => {
    (window as any).__filaRemover = async (formId: string, brokerId: string) => {
      try {
        const card = box.current?.querySelector<HTMLElement>(`[data-form="${formId}"]`);
        let brokers: string[] = []; try { brokers = JSON.parse(card?.dataset.brokers || "[]"); } catch { /* */ }
        brokers = brokers.filter((b) => b !== brokerId);
        if (!brokers.length) { const { error } = await sb.rpc("tirar_fila_formulario", { p_form_id: formId }); if (error) throw error; toast.success("Sem corretor dedicado — o formulário ficou na roleta do plantão."); }
        else { const { error } = await sb.rpc("salvar_fila_formulario", { p_form_id: formId, p_page_id: card?.dataset.page || null, p_nome: card?.dataset.nome || "", p_broker_ids: brokers }); if (error) throw error; toast.success("Corretor removido da fila."); }
        filas();
      } catch (e: any) { toast.error(e?.message || "Não consegui atualizar a fila."); }
    };
    (window as any).__filaAdd = async (btn: HTMLElement) => {
      try {
        const card = btn.closest<HTMLElement>("[data-form]"); if (!card) return;
        const selEl = card.querySelector<HTMLSelectElement>(".fila-add-sel"); const id = selEl?.value;
        if (!id) { toast.info("Escolha um corretor."); return; }
        let brokers: string[] = []; try { brokers = JSON.parse(card.dataset.brokers || "[]"); } catch { /* */ }
        if (brokers.includes(id)) { toast.info("Esse corretor já está na fila."); return; }
        brokers.push(id);
        const { error } = await sb.rpc("salvar_fila_formulario", { p_form_id: card.dataset.form, p_page_id: card.dataset.page || null, p_nome: card.dataset.nome || "", p_broker_ids: brokers });
        if (error) throw error; toast.success("Corretor adicionado à fila."); filas();
      } catch (e: any) { toast.error(e?.message || "Não consegui adicionar."); }
    };
    // "Só roleta" por card: tira todos os corretores e deixa na roleta do plantão
    (window as any).__filaRoleta = async (formId: string) => {
      try {
        const { error } = await sb.rpc("tirar_fila_formulario", { p_form_id: formId });
        if (error) throw error; toast.success("Formulário na roleta do plantão (sem corretor dedicado)."); filas();
      } catch (e: any) { toast.error(e?.message || "Não consegui."); }
    };
    // overlay simples pro picker de "corretores específicos"
    const overlayF = (inner: string) => {
      const ov = document.createElement("div"); ov.className = "mlr"; ov.setAttribute("data-theme", box.current?.getAttribute("data-theme") || "light");
      ov.style.cssText = "position:fixed;inset:0;z-index:4000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
      ov.innerHTML = `<div style="background:var(--surface,#fff);color:var(--text-main,#111);border:1px solid var(--border,#ddd);border-radius:14px;max-width:420px;width:100%;padding:18px;max-height:80vh;overflow:auto">${inner}</div>`;
      ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); }); (box.current || document.body).appendChild(ov); return ov;
    };
    (window as any).__filaCriar = async () => {
      try {
        const selEl = box.current?.querySelector<HTMLSelectElement>("#view-filas select"); const form = selEl?.value;
        if (!form) { toast.info("Escolha um formulário."); return; }
        const nomeForm = selEl?.options[selEl.selectedIndex]?.text || form;
        const seg = box.current?.querySelector("#view-filas .seg2 button.on");
        const especifico = !!seg && /espec[ií]fic/i.test(seg.textContent || "");
        if (especifico) {
          let pq = sb.from("profiles").select("id,first_name").eq("role", "BROKER").eq("is_active", true);
          if (scopeManager) pq = pq.eq("manager_id", scopeManager);
          const { data: bs } = await pq;
          const brokers = ((bs ?? []) as any[]).sort((a, b) => (a.first_name || "").localeCompare(b.first_name || ""));
          if (!brokers.length) { toast.error("Sem corretor na equipe."); return; }
          const ov = overlayF(`<b style="font-size:15px">Corretores específicos — ${esc(nomeForm)}</b><p style="color:var(--text-dim);font-size:12.5px;margin:6px 0 10px">Marque quem recebe os leads deste formulário (rodízio exclusivo).</p>${brokers.map((b) => `<label style="display:flex;gap:8px;align-items:center;padding:6px 0"><input type="checkbox" class="fc-chk" value="${b.id}"> ${esc(b.first_name || "corretor")}</label>`).join("")}<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="fc-x" style="padding:8px 14px;border:1px solid var(--border);border-radius:9px;background:none;cursor:pointer;color:var(--text-main)">Cancelar</button><button class="fc-ok" style="padding:8px 14px;border:0;border-radius:9px;background:var(--brand,#2563EB);color:#fff;cursor:pointer;font-weight:600">Criar fila</button></div>`);
          ov.querySelector(".fc-x")?.addEventListener("click", () => ov.remove());
          ov.querySelector(".fc-ok")?.addEventListener("click", async () => {
            const ids = Array.from(ov.querySelectorAll<HTMLInputElement>(".fc-chk:checked")).map((c) => c.value);
            if (!ids.length) { toast.info("Marque pelo menos um corretor."); return; }
            try { const { error } = await sb.rpc("ligar_formulario", { p_form: form, p_modo: "escolhidos", p_destino: null, p_como: manParam || null, p_corretores: ids }); if (error) throw error; toast.success("Fila criada com os corretores escolhidos."); ov.remove(); filas(); } catch (e: any) { toast.error(e?.message || "Não consegui criar."); }
          });
          return;
        }
        const { error } = await sb.rpc("ligar_formulario", { p_form: form, p_modo: "todas", p_destino: null, p_como: manParam || null, p_corretores: null });
        if (error) throw error; toast.success("Fila criada na roleta da equipe."); filas();
      } catch (e: any) { toast.error(e?.message || "Não consegui criar a fila."); }
    };
    // toggle "Roleta da equipe / Corretores específicos" (estava sem função)
    box.current?.querySelectorAll<HTMLButtonElement>("#view-filas .seg2 button").forEach((b) => {
      b.onclick = () => { b.parentElement?.querySelectorAll("button").forEach((x) => x.classList.remove("on")); b.classList.add("on"); };
    });
    return () => { try { ["__filaRemover", "__filaAdd", "__filaCriar", "__filaRoleta"].forEach((k) => delete (window as any)[k]); } catch { /* ok */ } };
  }, [filas, manParam, scopeManager]);

  // Ações REAIS da tabela "Todos os leads": Repassar (troca corretor DA EQUIPE), Cobrar (WhatsApp real), Ver (ficha real)
  useEffect(() => {
    const eu = session?.user?.id || null;
    const como = manParam || null;
    const acha = (id: string) => leadsRef.current.find((l) => l.id === id);
    const overlay = (inner: string) => {
      const ov = document.createElement("div");
      ov.className = "mlr"; ov.setAttribute("data-theme", box.current?.getAttribute("data-theme") || "light");
      ov.style.cssText = "position:fixed;inset:0;z-index:4000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
      ov.innerHTML = `<div style="background:var(--surface,#fff);color:var(--text-main,#111);border:1px solid var(--border,#ddd);border-radius:14px;max-width:420px;width:100%;padding:18px;font-family:inherit">${inner}</div>`;
      ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); });
      (box.current || document.body).appendChild(ov);
      return ov;
    };

    (window as any).__cobrarLead = async (id: string) => {
      const l = acha(id); if (!l) return;
      if (!l.broker_id) { toast.info("Esse lead está sem corretor — use Repassar pra dar a alguém."); return; }
      try {
        const r: any = await cobrarFila([id], eu, "central-leads");
        const ok = (r?.corretores || []).filter((c: any) => c.avisado_no_whats).length;
        toast.success(ok ? "Cobrança enviada ao corretor no WhatsApp." : "Cobrança registrada (corretor sem chat ativo agora).");
      } catch (e: any) { toast.error(e?.message || "Não consegui cobrar."); }
    };

    (window as any).__verLead = (id: string) => {
      const l = acha(id); if (!l) return;
      const nm = nmTabRef.current; const [, badge] = situ(l);
      const linha = (k: string, v: string) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid var(--border,#eee)"><span style="color:var(--text-dim)">${k}</span><b style="text-align:right">${esc(v)}</b></div>`;
      const ov = overlay(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <b style="font-size:16px">${esc(l.name || "Sem nome")}</b>
          <button class="lc-x" style="background:none;border:0;font-size:20px;cursor:pointer;color:var(--text-dim)">×</button></div>
        ${linha("Telefone", fone(l.phone))}
        ${linha("Origem", origemTxt(l))}
        ${linha("Corretor", l.broker_id ? (nm[l.broker_id] || "corretor") : "— sem corretor —")}
        ${linha("Situação", badge)}
        ${linha("Entrou", tempoTxt(l))}
        ${linha("Falou no WhatsApp", l.last_broker_whatsapp_at ? "sim" : "ainda não")}
        ${linha("Visita", l.visit_scheduled_at ? new Date(l.visit_scheduled_at).toLocaleString("pt-BR") : "não agendada")}`);
      ov.querySelector(".lc-x")?.addEventListener("click", () => ov.remove());
    };

    (window as any).__repassarLead = async (id: string) => {
      const l = acha(id); if (!l) return;
      // lista TODOS os corretores da equipe (o gerente decide dar pra quem está ou não na roleta),
      // ordenados: no plantão (roleta) → online no sistema → demais
      let pq = sb.from("profiles").select("id,first_name,last_seen_at,roleta_entrou_em").eq("role", "BROKER").eq("is_active", true);
      if (scopeManager) pq = pq.eq("manager_id", scopeManager);
      const { data: pf } = await pq;
      const brokers = ((pf ?? []) as any[]).filter((b) => b.id !== l.broker_id);
      if (!brokers.length) { toast.error("Sem corretor da equipe pra receber."); return; }
      const inicioHoje = new Date(faixa("Hoje")[0]).getTime();
      const onlineT = Date.now() - 15 * 60_000;
      const grupo = (b: any) => (b.roleta_entrou_em && new Date(b.roleta_entrou_em).getTime() >= inicioHoje) ? 0
        : (b.last_seen_at && new Date(b.last_seen_at).getTime() > onlineT) ? 1 : 2;
      brokers.sort((a, b) => grupo(a) - grupo(b) || (a.first_name || "").localeCompare(b.first_name || ""));
      const og = (titulo: string, g: number) => { const arr = brokers.filter((b) => grupo(b) === g); return arr.length ? `<optgroup label="${titulo}">${arr.map((b) => `<option value="${b.id}">${esc(b.first_name || "corretor")}</option>`).join("")}</optgroup>` : ""; };
      const opts = og("🟢 No plantão (roleta)", 0) + og("🔵 Online no sistema", 1) + og("Demais corretores", 2);
      const atual = l.broker_id ? (nmTabRef.current[l.broker_id] || "corretor") : "sem corretor";
      const ov = overlay(`
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <b style="font-size:16px">Repassar — ${esc(l.name || "Sem nome")}</b>
          <button class="lc-x" style="background:none;border:0;font-size:20px;cursor:pointer;color:var(--text-dim)">×</button></div>
        <p style="color:var(--text-dim);font-size:13px;margin:0 0 10px">Atual: <b>${esc(atual)}</b>. Escolha quem recebe (<b>só a sua equipe</b>):</p>
        <select class="lc-sel" style="width:100%;padding:9px;border:1px solid var(--border,#ccc);border-radius:9px;background:var(--surface-subtle,#f6f6f6);color:var(--text-main);font-size:14px"><option value="">Escolher corretor…</option>${opts}</select>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
          <button class="lc-x" style="padding:8px 14px;border:1px solid var(--border,#ccc);border-radius:9px;background:none;cursor:pointer;color:var(--text-main)">Cancelar</button>
          <button class="lc-ok" style="padding:8px 14px;border:0;border-radius:9px;background:var(--brand,#2563EB);color:#fff;cursor:pointer;font-weight:600">Repassar</button></div>`);
      ov.querySelectorAll(".lc-x").forEach((b) => b.addEventListener("click", () => ov.remove()));
      ov.querySelector(".lc-ok")?.addEventListener("click", async () => {
        const sel = ov.querySelector<HTMLSelectElement>(".lc-sel"); const para = sel?.value;
        if (!para) { toast.info("Escolha um corretor."); return; }
        try {
          const { error } = await sb.rpc("redistribuir_lote", { p_leads: [id], p_para: [para], p_como: como, p_motivo: "Repassado na Central de Leads" });
          if (error) throw error;
          toast.success(`Lead repassado para ${sel!.options[sel!.selectedIndex].text}.`);
          ov.remove(); carregar(periodoRef.current, true); pulso();
        } catch (e: any) { toast.error(e?.message || "Não consegui repassar."); }
      });
    };

    (window as any).__verCampanha = (formId: string, nome: string) => {
      const leads = formId ? anunLeadsRef.current.filter((l) => String(l.fb_form_id || l.fb_campaign_id) === String(formId)) : [];
      const nm = nmTabRef.current;
      const linhas = leads.length
        ? leads.slice(0, 300).map((l) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-top:1px solid var(--border,#eee)"><span><b>${esc(l.name || "Sem nome")}</b><span class="mono" style="display:block;color:var(--text-dim);font-size:12px">${fone(l.phone)}</span></span><span style="text-align:right;color:var(--text-dim);font-size:12px">${l.broker_id ? esc(nm[l.broker_id] || "corretor") : "sem corretor"}<br>${tempoTxt(l)}</span></div>`).join("")
        : `<p style="color:var(--text-dim);padding:10px 0">Nenhum lead dessa campanha no período (pode ser campanha de conversa/WhatsApp, que não gera lead de formulário).</p>`;
      const ov = overlay(`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:15px">${esc(nome)} — ${leads.length} lead(s)</b><button class="lc-x" style="background:none;border:0;font-size:20px;cursor:pointer;color:var(--text-dim)">×</button></div><div style="max-height:60vh;overflow:auto">${linhas}</div>`);
      ov.querySelector(".lc-x")?.addEventListener("click", () => ov.remove());
    };

    // ----- Barra de LOTE (estava fake) — religa Repassar/Cobrar reais e esconde Descartar (perigoso em massa) -----
    const idsSelecionados = () => Array.from(box.current?.querySelectorAll<HTMLInputElement>(".lead-chk:checked") || []).map((c) => c.dataset.id).filter(Boolean) as string[];
    (window as any).__loteRepassar = async () => {
      const ids = idsSelecionados();
      if (!ids.length) { toast.info("Selecione pelo menos um lead."); return; }
      let pq = sb.from("profiles").select("id,roleta_entrou_em,last_seen_at").eq("role", "BROKER").eq("is_active", true).neq("lead_assignment_enabled", false);
      if (scopeManager) pq = pq.eq("manager_id", scopeManager);
      const { data: pf } = await pq;
      const inicioHoje = new Date(faixa("Hoje")[0]).getTime(), onlineT = Date.now() - 15 * 60_000;
      let alvo = (pf ?? []).filter((b: any) => (b.roleta_entrou_em && new Date(b.roleta_entrou_em).getTime() >= inicioHoje) || (b.last_seen_at && new Date(b.last_seen_at).getTime() > onlineT)).map((b: any) => b.id);
      if (!alvo.length) alvo = (pf ?? []).map((b: any) => b.id);
      if (!alvo.length) { toast.error("Sem corretor ativo na equipe pra receber."); return; }
      try {
        const { data, error } = await sb.rpc("redistribuir_lote", { p_leads: ids, p_para: alvo, p_como: manParam || null, p_motivo: "Repasse em lote — Central de Leads" });
        if (error) throw error;
        toast.success(`${(data as any)?.feitos ?? ids.length} lead(s) repassado(s) ao plantão da equipe.`);
        carregar(periodoRef.current, true); pulso();
      } catch (e: any) { toast.error(e?.message || "Não consegui repassar em lote."); }
    };
    (window as any).__loteCobrar = async () => {
      const ids = idsSelecionados();
      if (!ids.length) { toast.info("Selecione pelo menos um lead."); return; }
      try {
        const r: any = await cobrarFila(ids, session?.user?.id || null, "central-lote");
        const ok = (r?.corretores || []).filter((c: any) => c.avisado_no_whats).length;
        toast.success(`Cobrança enviada${ok ? ` (${ok} corretor(es) no WhatsApp)` : ""}.`);
      } catch (e: any) { toast.error(e?.message || "Não consegui cobrar."); }
    };
    const bar = box.current?.querySelector("#sticky-batch-bar");
    if (bar) {
      const bs = bar.querySelectorAll<HTMLButtonElement>("button");
      bs[0]?.setAttribute("onclick", "window.__loteRepassar&&window.__loteRepassar()");
      bs[1]?.setAttribute("onclick", "window.__loteCobrar&&window.__loteCobrar()");
      if (bs[2]) bs[2].style.display = "none";
    }
    // remove o painel "copiloto (ver as 4)" com dados de exemplo (Rios/R$ 9.570 etc.) — a barra de copiloto real fica
    box.current?.querySelector("#copilot-panel")?.remove();
    box.current?.querySelectorAll<HTMLElement>(".cb-toggle").forEach((t) => (t.style.display = "none"));

    return () => { try { ["__repassarLead", "__cobrarLead", "__verLead", "__verCampanha", "__loteRepassar", "__loteCobrar"].forEach((k) => delete (window as any)[k]); } catch { /* ok */ } };
  }, [session, scopeManager, manParam, carregar, pulso]);

  // Modo embutido: sem a casca (mgr10 app2) nem o rail próprio — só o conteúdo.
  // Usado dentro de outro painel que já tem rail/casca (ex.: a aba Leads do super).
  if (embutido) {
    return (
      <>
        <style>{CSS}</style>
        <style>{STY}</style>
        <div ref={box} className="mlr" data-theme={mode} dangerouslySetInnerHTML={{ __html: HTML }} />
      </>
    );
  }
  return (
    <div className="mgr10 app2">
      <RailV10 atual={"leads" as any} mode={mode} toggle={toggle} />
      <style>{CSS}</style>
      <style>{STY}</style>
      <div ref={box} className="mlr" data-theme={mode} dangerouslySetInnerHTML={{ __html: HTML }} />
    </div>
  );
}
