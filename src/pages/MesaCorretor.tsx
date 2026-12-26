/**
 * Mesa do corretor (26/12) — protótipo aprovado: https://claude.ai/artifact/UJfNU3X53QrNJyhb8QuUQF
 * Uma tela só para computador e celular, no tema do painel do gerente.
 *  · Hoje: cartões do mês + Novos → Te responderam → Hoje (retornos, visitas) → Atrasados → Mais tarde hoje.
 *    Cada cliente sai da lista quando ganha um próximo passo; o próximo abre sozinho.
 *  · Lead: etapas clicáveis, "a visita já passou?", mensagem sugerida editável (vira "a sua"), WhatsApp/Ligar
 *    (contam como tentativa), "Como foi?" por situação, Agendar com hora, Excluir com motivo, histórico.
 *  · Em breve, Carteira, Pescar, Discador, Disparar, Placar.
 * Regras da fila e os dados são os mesmos do painel anterior (painel-corretor/fila.ts, lead_notes, tasks),
 * então os números batem com o gerente. Nada é enviado ao cliente pelo sistema.
 * O painel anterior continua em /painel-antigo (e /painel-completo no computador).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/integrations/supabase/client";
import { addLeadNote, fetchLeadNotes, waLink } from "@/integrations/supabase/atender";
import { registerContactAttempt, updateLeadStatus, setLeadNegotiating, setLeadReturnDate } from "@/integrations/supabase/leads";
import { createTask } from "@/integrations/supabase/tasks";
import { DisparoCorretor } from "@/components/broker/DisparoCorretor";
import AgendarVisita from "@/components/broker/AgendarVisita";
import LeadForm from "@/components/broker/LeadForm";
import PescarMesa from "@/components/painel-corretor/PescarMesa";
import MeuPlacar from "@/components/painel-corretor/MeuPlacar";
import DiscadorSessao from "@/components/painel-corretor/DiscadorSessao";
import CheckinAviso from "@/components/painel-corretor/CheckinAviso";
import PlantaoCheckin from "@/components/painel-corretor/PlantaoCheckin";
import BrindeLead from "@/components/painel-corretor/BrindeLead";
import AvisoLeadPush from "@/components/painel-corretor/AvisoLeadPush";
import { useLeadsPC, useTarefasAbertas, tarefaPorLead, grupoDe, ativo } from "@/components/painel-corretor/fila";
import {
  type LeadPC, diaSP, horaSP, dataCurta, primeiroNome, mascarar, formatarFone, origem, rendaCurta, TRABALHO, ha, casaBusca, diasUteis,
} from "@/components/painel-corretor/util";
import { LOST_REASON_LABEL, type LostReason } from "@/types/lead";
import { daEmpresa } from "@/lib/empresa";
import { loadFonts } from "@/components/manager-v10/RailV10";
import "@/styles/mesa-corretor.css";

type View = "hoje" | "breve" | "carteira" | "pescar" | "discador" | "disparar" | "placar" | "mais";
type Sec = "novo" | "resp" | "hoje" | "atras" | "tarde";
type Sheet = null | "como" | "como2" | "desc" | "ag" | "ck" | "fim";
type Item = { l: LeadPC; sec: Sec; motivo: string; urg: boolean; hora?: string; pos?: boolean };

const H = 3.6e6;
const POR_VENDA = { visitas: 5, docs: 3 };
const PREFIXO_TENTATIVA = "Tentativa de contato";
const CONVERSA = ["IN_PROGRESS", "NEGOTIATING", "FOLLOW_UP_AUTO", "REACTIVATED"];
// etapas na tela → status no banco (o rótulo da nota "Fase · X" é o mesmo do painel anterior: a conta do mês lê "Fase · Veio"/"Fase · Docs")
const ETAPAS: { k: string; rot: string; nota: string; st: string[] }[] = [
  { k: "NEW", rot: "Novo", nota: "Novo", st: ["NEW"] },
  { k: "NEGOTIATING", rot: "Conversando", nota: "Conversando", st: CONVERSA },
  { k: "VISIT_SCHEDULED", rot: "Visita agendada", nota: "Visita", st: ["VISIT_SCHEDULED"] },
  { k: "VISITA_REALIZADA", rot: "Visitou", nota: "Veio", st: ["VISITA_REALIZADA"] },
  { k: "DOCS_REQUESTED", rot: "Pasta", nota: "Docs", st: ["DOCS_REQUESTED"] },
  { k: "CONCLUDED", rot: "Vendido", nota: "Venda", st: ["CONCLUDED"] },
];
const etapaDe = (st: string) => Math.max(0, ETAPAS.findIndex((e) => e.st.includes(st)));
const MOTIVOS: NonNullable<LostReason>[] = ["SEM_PERFIL", "NUMERO_ERRADO", "DESISTIU", "SEM_RETORNO", "CLIENTE_BLOQUEOU", "JA_COMPROU", "RENDA_FORA_FAIXA",
  "JA_TEM_IMOVEL", "JA_USOU_PROGRAMA", "RESTRICAO_CPF", "NAO_COMPARECEU", "FOI_CONCORRENTE", "LOCALIZACAO"];
const DOCS = [{ key: "rg", t: "RG / CNH" }, { key: "fgts", t: "Extrato FGTS" }, { key: "holerite", t: "Holerite" }, { key: "endereco", t: "Comprovante de endereço" }];
const TAGS: [string, string][] = [["2dorms", "Quer 2 dorms"], ["fgts", "Usa FGTS"], ["renda", "Compõe renda"], ["spc", "Restrição SPC"]];
const QUANDO = ["Hoje 19h", "Amanhã 9h", "Amanhã 19h", "Sábado 10h"];
const FILTROS: [string, string, string[] | null][] = [
  ["todos", "Todos", null], ["conv", "Conversando", ["NEW", ...CONVERSA]], ["vis", "Visita agendada", ["VISIT_SCHEDULED"]],
  ["veio", "Visitou", ["VISITA_REALIZADA", "DOCS_REQUESTED", "CONCLUDED"]], ["pasta", "Pasta", ["DOCS_REQUESTED", "CONCLUDED"]], ["venda", "Vendidos", ["CONCLUDED"]],
];

const ICON: Record<string, string> = {
  hoje: "M4 12l3 3 7-7M4 5h16M4 19h10", breve: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", carteira: "M3 7h18v13H3zM8 7V4h8v3",
  pescar: "M4 20c4-1 6-4 6-8V4m0 0l-3 3m3-3l3 3M14 14c2 0 4 2 4 4s-2 2-4 2", discador: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  disparar: "M21 3L10 14M21 3l-7 18-4-7-7-4z", placar: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4",
  mais: "M5 12h.01M12 12h.01M19 12h.01", sair: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10", tema: "M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z",
};
const Ic = ({ k }: { k: string }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[k]} /></svg>;

const lerLS = (k: string, d = "") => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const gravarLS = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };

/** "Hoje 19h", "Amanhã 9h", "Em 2 dias", "Sábado 10h" ou "AAAA-MM-DDTHH:MM" (campo livre) → ISO no horário de SP */
function quandoIso(op: string): string {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(op)) return new Date(`${op}:00-03:00`).toISOString();
  const hoje = diaSP(Date.now());
  const base = (dias: number, hora: number) => {
    const d = new Date(Date.parse(hoje + "T12:00:00Z") + dias * 864e5).toISOString().slice(0, 10);
    return new Date(`${d}T${String(hora).padStart(2, "0")}:00:00-03:00`).toISOString();
  };
  const m = op.match(/(\d{1,2})h/); const h = m ? Number(m[1]) : 10;
  if (op.startsWith("Hoje")) return base(0, h);
  if (op.startsWith("Amanhã")) return base(1, h);
  if (op.startsWith("Em 2 dias")) return base(2, h);
  if (op.startsWith("Sábado")) { const wd = new Date(hoje + "T12:00:00Z").getUTCDay(); return base(((6 - wd + 7) % 7) || 7, h); }
  return base(1, h);
}
const diaRotulo = (iso: string) => {
  const d = diaSP(iso), hoje = diaSP(Date.now()), am = diaSP(Date.now() + 864e5);
  if (d === hoje) return "Hoje"; if (d === am) return "Amanhã";
  if (Date.parse(iso) - Date.now() < 6 * 864e5) return new Date(iso).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "America/Sao_Paulo" }).replace(/^./, (c) => c.toUpperCase());
  return "Próximos dias";
};
const tipoNota = (c: string) => /^Tentativa/.test(c) ? "Tentativa" : /^Fase/.test(c) ? "Etapa" : /^(Combinado|Agendou)/.test(c) ? "Agenda"
  : /^Excluído|^Descart/.test(c) ? "Exclusão" : /^(Respondeu|Conversamos|Você falou)/.test(c) ? "Resultado" : /^Pasta|document/i.test(c) ? "Pasta" : "Nota";

export default function MesaCorretor() {
  const { user, signOut } = useAuth();
  const uid = user?.id || "";
  const qc = useQueryClient();
  useEffect(() => { loadFonts(); if (window.location.pathname === "/mesa") gravarLS("pc_versao", ""); }, []);

  const [view, setView] = useState<View>("hoje");
  const [claro, setClaro] = useState(() => lerLS("mesa_tema") === "claro");
  const [selId, setSelId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [revelados, setRevelados] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [sortK, setSortK] = useState("ultimo"); const [sortD, setSortD] = useState(1);
  const [opt, setOpt] = useState(0); const [draft, setDraft] = useState<string | null>(null);
  const [agTipo, setAgTipo] = useState("Ligar"); const [agQuando, setAgQuando] = useState("Amanhã 9h"); const [agLivre, setAgLivre] = useState(""); const [agNota, setAgNota] = useState("");
  const [visita, setVisita] = useState<string | null>(null);
  const [novoCliente, setNovoCliente] = useState(false);
  const [nota, setNota] = useState("");
  const voltarDe = useRef<string | null>(null);

  // ── dados (as mesmas chaves do painel anterior: o cache é um só) ───────────────
  const { data: leads = [] } = useLeadsPC(uid);
  const { data: tarefasAbertas = [] } = useTarefasAbertas();
  const tarefaDe = useMemo(() => tarefaPorLead(tarefasAbertas, uid), [tarefasAbertas, uid]);
  const { data: trilha } = useQuery<any>({ queryKey: ["pcTrilha", uid], enabled: !!uid, refetchInterval: 120_000,
    queryFn: async () => { const { data } = await (supabase as any).rpc("trilha_corretor"); return data || {}; } });
  const mesIni = useMemo(() => diaSP(Date.now()).slice(0, 8) + "01", []);
  const { data: metaP } = useQuery<any>({ queryKey: ["metas-painel", mesIni, "eu"], enabled: !!uid, staleTime: 60_000,
    queryFn: async () => { const { data } = await supabase.rpc("metas_painel" as any, { p_mes: mesIni, p_dono: null }); return data; } });
  const { data: perfil } = useQuery<any>({ queryKey: ["pcPerfil", uid], enabled: !!uid, queryFn: async () => {
    const { data: p } = await supabase.from("profiles").select("first_name, disparo_enabled, disparo_cota_diaria, manager_id").eq("id", uid).maybeSingle();
    let numero = null, gerente = "";
    if (p?.manager_id) {
      const { data } = await supabase.from("whatsapp_config").select("id, label, display_number, waba_id").eq("owner_id", p.manager_id).eq("is_active", true).limit(1);
      numero = data?.[0] || null;
      const { data: g } = await supabase.from("profiles").select("first_name").eq("id", p.manager_id).maybeSingle();
      gerente = primeiroNome(g?.first_name);
    }
    return { ...p, numero, gerente };
  } });
  const { data: dia } = useQuery<any>({ queryKey: ["plantaoDia", uid], enabled: !!uid, refetchInterval: 60_000, refetchOnWindowFocus: true,
    queryFn: async () => { const { data } = await (supabase as any).rpc("plantao_meu_dia"); return data; } });
  const eu = primeiroNome(perfil?.first_name);

  const atualizar = () => { qc.invalidateQueries({ queryKey: ["pcLeads"] }); qc.invalidateQueries({ queryKey: ["pcTarefas"] }); qc.invalidateQueries({ queryKey: ["pcTrilha"] });
    qc.invalidateQueries({ queryKey: ["pcNotasLista"] }); if (selId) qc.invalidateQueries({ queryKey: ["pcNotas", selId] }); };

  // ── link do aviso (/l/<código>) e ?lead= ─────────────────────────────────────
  useEffect(() => {
    if (!uid) return;
    const cod = lerLS("pc_lead_pendente"); const q = new URLSearchParams(window.location.search).get("lead") || "";
    if (!cod && !q) return;
    (async () => {
      let id = q;
      if (cod) { const { data } = await (supabase as any).rpc("lead_por_codigo", { p_codigo: cod }); id = data || ""; try { localStorage.removeItem("pc_lead_pendente"); } catch { /* */ } }
      if (id) { setView("hoje"); setSelId(id); } else if (cod) toast.error("Esse cliente não está mais com você. Fale com seu gerente.");
    })();
  }, [uid]);

  // ── fila de hoje ─────────────────────────────────────────────────────────────
  const itens = useMemo<Item[]>(() => {
    const out: Item[] = []; const hoje = diaSP(Date.now()); const agora = Date.now();
    for (const l of leads) {
      if (!ativo(l)) continue;
      // a visita já passou e ninguém disse se ele veio
      if (l.status === "VISIT_SCHEDULED" && l.visit_scheduled_at && Date.parse(l.visit_scheduled_at) < agora - H && Date.parse(l.visit_scheduled_at) > agora - 7 * 864e5) {
        out.push({ l, sec: "hoje", pos: true, urg: true, hora: horaSP(l.visit_scheduled_at), motivo: `Visita era ${diaSP(l.visit_scheduled_at) === hoje ? "hoje" : dataCurta(l.visit_scheduled_at)} às ${horaSP(l.visit_scheduled_at)} · veio?` });
        continue;
      }
      const g = grupoDe(l, tarefaDe, hoje); if (!g) continue;
      const t = tarefaDe.get(l.id);
      if (g === "novo") out.push({ l, sec: "novo", urg: Date.parse(l.created_at) < agora - 15 * 60_000, motivo: `Chegou há ${ha(l.created_at)} · faça o 1º contato` });
      else if (g === "resp") out.push({ l, sec: "resp", urg: Date.parse(l.last_lead_response_at!) < agora - H, motivo: `Respondeu há ${ha(l.last_lead_response_at!)} e está esperando você` });
      else if (g === "ret") {
        const quando = t?.dueAt || l.next_action_date!; const tarde = Date.parse(quando) > agora;
        const oque = t ? t.title : "Retorno combinado";
        out.push({ l, sec: tarde ? "tarde" : "hoje", urg: !tarde && diaSP(quando) < hoje, hora: horaSP(quando),
          motivo: `${oque} · ${diaSP(quando) < hoje ? `era ${dataCurta(quando)}` : horaSP(quando)}${t?.notes ? ` · ${t.notes}` : ""}` });
      }
      else if (g === "vis") out.push({ l, sec: "hoje", urg: false, hora: horaSP(l.visit_scheduled_at!), motivo: `Visita hoje às ${horaSP(l.visit_scheduled_at!)}${l.visita_local ? ` · ${l.visita_local}` : ""} · confirme` });
      else if (g === "pes") out.push({ l, sec: "atras", urg: false, motivo: "Pescado · falta o toque de hoje" });
      else if (g === "par") out.push({ l, sec: "atras", urg: false, motivo: `Conversando, mas sem contato há ${ha(l.last_broker_whatsapp_at || l.last_interaction_at || l.created_at)}` });
      else if (g === "nunca") out.push({ l, sec: "atras", urg: true, motivo: `Chegou há ${ha(l.created_at)} e nunca foi chamado` });
    }
    const ordem = (i: Item) => (i.sec === "novo" ? i.l.created_at : i.sec === "resp" ? i.l.last_lead_response_at || "" : i.hora || "");
    out.sort((a, b) => (a.sec === "novo" || a.sec === "resp" ? ordem(b).localeCompare(ordem(a)) : ordem(a).localeCompare(ordem(b))));
    // nunca chamados: no máximo 10 por dia (mesma regra do painel anterior)
    let n = 0; return out.filter((i) => !(i.motivo.includes("nunca foi chamado") && ++n > 10));
  }, [leads, tarefaDe]);
  const ORD: Sec[] = ["novo", "resp", "hoje", "atras"];
  const fila = useMemo(() => ORD.flatMap((s) => itens.filter((i) => i.sec === s && !feitos.has(i.l.id))), [itens, feitos]);
  const tarde = itens.filter((i) => i.sec === "tarde" && !feitos.has(i.l.id));
  const total = fila.length + feitos.size;
  const sel = leads.find((l) => l.id === selId) || null;
  const selItem = itens.find((i) => i.l.id === selId);
  const lid = sel?.id || "";
  const { data: notasSel = [] } = useQuery({ queryKey: ["pcNotas", lid], enabled: !!lid, queryFn: () => fetchLeadNotes(lid) });
  const { data: docs = {} } = useQuery<Record<string, boolean>>({ queryKey: ["pcDocs", lid], enabled: !!lid, queryFn: async () => {
    const { data } = await supabase.from("lead_documentos").select("documento, entregue").eq("lead_id", lid);
    const m: Record<string, boolean> = {}; (data || []).forEach((r: any) => { m[r.documento] = r.entregue; }); return m; } });
  const { data: tags = [] } = useQuery<string[]>({ queryKey: ["etiquetas", lid], enabled: !!lid, queryFn: async () => {
    const { data } = await supabase.from("lead_etiquetas").select("etiqueta").eq("lead_id", lid); return (data || []).map((r: any) => r.etiqueta); } });

  // ── mês ─────────────────────────────────────────────────────────────────────
  const metaVendas = Number(metaP?.dono?.meta) > 0 ? Number(metaP.dono.meta) : 1;
  const vendas = Number(metaP?.dono?.realizado) || 0;
  const visMes = Number(trilha?.visitas_mes) || 0, docsMes = Number(trilha?.docs_mes) || 0;
  const agendMes = leads.filter((l) => l.visit_scheduled_at && diaSP(l.visit_scheduled_at).slice(0, 7) === mesIni.slice(0, 7)).length;
  const faltaVis = Math.max(0, POR_VENDA.visitas * metaVendas - visMes), faltaDoc = Math.max(0, POR_VENDA.docs * metaVendas - docsMes);
  const metaTxt = vendas >= metaVendas ? `Meta do mês batida: ${vendas} venda${vendas > 1 ? "s" : ""}.`
    : !faltaVis && !faltaDoc ? "Conta do mês fechada. Agora é virar pasta em venda."
    : `${faltaVis + faltaDoc === 1 ? "Falta" : "Faltam"} ${[faltaVis ? `${faltaVis} visita${faltaVis > 1 ? "s" : ""}` : "", faltaDoc ? `${faltaDoc} pasta${faltaDoc > 1 ? "s" : ""}` : ""].filter(Boolean).join(" e ")} para a meta de ${metaVendas} venda${metaVendas > 1 ? "s" : ""}. Dia ${Math.min(diasUteis().hojeN, diasUteis().total)} de ${diasUteis().total}.`;

  // ── ações ───────────────────────────────────────────────────────────────────
  const avancar = (id: string) => {
    const lista = fila.map((i) => i.l.id); const pos = lista.indexOf(id);
    if (pos >= 0) setFeitos((f) => new Set(f).add(id));
    const resto = lista.filter((x) => x !== id);
    const prox = pos >= 0 && resto.length ? resto[Math.min(pos, resto.length - 1)] : null;
    setSheet(null); setOpt(0); setDraft(null); setAgNota(""); setAgLivre("");
    if (view === "hoje") setSelId(prox); else setSelId(null);
    return pos >= 0 ? (prox ? " · abrindo o próximo" : " · lista zerada") : "";
  };
  const marcarConversa = async (l: LeadPC) => {
    const agora = new Date().toISOString();
    await supabase.from("leads").update({ last_broker_whatsapp_at: agora, last_interaction_at: agora }).eq("id", l.id);
    if (["NEW", "IN_PROGRESS", "FOLLOW_UP_AUTO", "REACTIVATED"].includes(l.status)) await setLeadNegotiating(l.id).catch(() => {});
  };
  const retorno = async (l: LeadPC, op: string, tipo = "Mensagem", obs = "") => {
    const iso = quandoIso(op);
    await setLeadReturnDate(l.id, iso);
    await createTask({ userId: uid, leadId: l.id, type: tipo === "Ligar" ? "CALL" : "WHATSAPP_TEXT", title: tipo === "Ligar" ? "Ligar" : "Mensagem", notes: obs || null, dueAt: iso }).catch(() => {});
    await addLeadNote(l.id, uid, `Combinado retorno em ${dataCurta(iso)} ${horaSP(iso)} · ${tipo.toLowerCase()}${obs ? ` · ${obs}` : ""}`).catch(() => {});
    return iso;
  };
  const resultado = async (l: LeadPC, o: { nota: string; conversa?: boolean; ret?: [string, string, string?]; fase?: string; msg: string }) => {
    try {
      await addLeadNote(l.id, uid, o.nota);
      if (o.conversa) await marcarConversa(l);
      if (o.fase) await mudarFase(l, o.fase, true);
      if (o.ret) await retorno(l, o.ret[0], o.ret[1], o.ret[2]);
      atualizar(); toast.success(`${primeiroNome(l.name)}: ${o.msg}${avancar(l.id)}`);
    } catch { toast.error("Não consegui registrar. Tente de novo."); }
  };
  const mudarFase = async (l: LeadPC, k: string, calado = false) => {
    const e = ETAPAS.find((x) => x.k === k); if (!e || e.st.includes(l.status)) return;
    if (k === "VISIT_SCHEDULED") { setVisita(l.id); return; }
    try {
      if (k === "NEGOTIATING") await setLeadNegotiating(l.id); else await updateLeadStatus(l.id, k as any);
      await addLeadNote(l.id, uid, `Fase · ${e.nota}`).catch(() => {});
      if (!calado) { atualizar(); toast.success(`Etapa: ${e.rot}`); }
    } catch { if (!calado) toast.error("Não consegui mudar a etapa"); else throw new Error("fase"); }
  };
  const excluir = async (l: LeadPC, m: NonNullable<LostReason>) => {
    try { await updateLeadStatus(l.id, "ABANDONED", null, m); atualizar(); toast.success(`${primeiroNome(l.name)}: excluído · ${LOST_REASON_LABEL[m]}${avancar(l.id)}`); }
    catch { toast.error("Não consegui excluir"); }
  };
  const chamar = async (l: LeadPC, canal: "WhatsApp" | "Ligação", msg?: string) => {
    setRevelados((s) => new Set(s).add(l.id));
    // abre primeiro: o navegador do celular bloqueia janela aberta depois de await
    if (canal === "WhatsApp") window.open(waLink(l.phone, msg || undefined), "_blank", "noopener"); else window.location.href = `tel:${(l.phone || "").replace(/\D/g, "")}`;
    voltarDe.current = l.id;
    try {
      await registerContactAttempt(l.id);
      await addLeadNote(l.id, uid, `${PREFIXO_TENTATIVA} · ${canal}`);
      if (l.status === "NEW") await updateLeadStatus(l.id, "IN_PROGRESS").catch(() => {});
      atualizar();
    } catch { toast.error("Não consegui registrar o toque. Registre em \"Já falei\"."); }
  };
  // Esc fecha a janela aberta
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(null); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  // voltou do WhatsApp/ligação → "Como foi?"
  useEffect(() => {
    const vis = () => { if (document.visibilityState === "visible" && voltarDe.current) { setSelId(voltarDe.current); setSheet("como"); voltarDe.current = null; } };
    document.addEventListener("visibilitychange", vis); window.addEventListener("focus", vis);
    return () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("focus", vis); };
  }, []);

  // ── mensagem sugerida (o corretor edita; a editada vira "a sua" para aquela situação) ──
  const situacao = (l: LeadPC) => selItem?.pos ? "posvisita" : selItem?.sec === "resp" ? "respondeu" : selItem?.sec === "novo" ? "novo"
    : l.status === "DOCS_REQUESTED" ? "pasta" : l.status === "VISITA_REALIZADA" ? "visitou" : l.status === "VISIT_SCHEDULED" ? "visita"
    : l.source === "cold_pool" ? "pescado" : selItem?.sec === "atras" ? "parado" : l.status === "CONCLUDED" ? "vendido" : "conversando";
  const textos = (l: LeadPC): [string, string, string[]] => {
    const p = primeiroNome(l.name) || "tudo bem"; const quem = eu ? `aqui é ${eu}` : "aqui é do atendimento";
    const reg = l.regiao_interesse || "a região que você procurou";
    const M: Record<string, [string, string, string[]]> = {
      novo: ["Primeiro contato em até 5 minutos", "Quem chama primeiro fica com o cliente.", [
        `Oi ${p}! ${quem.charAt(0).toUpperCase() + quem.slice(1)}, ${daEmpresa()}. Vi seu cadastro para ${reg}. Posso te mandar uma simulação?`,
        `Oi ${p}, tudo bem? Separei uma condição em ${reg} com entrada facilitada. Te mando os valores?`,
        `Oi ${p}! Você procura apartamento para morar ou para investir?`]],
      respondeu: ["Responder enquanto ele está online", "Quem respondeu há pouco ainda está com o celular na mão.", [
        `${p}, que bom falar com você! Para eu te passar o valor certo: qual sua renda mensal, mais ou menos?`,
        `${p}, consigo te mostrar a unidade e a simulação hoje. Prefere ver pessoalmente ou por vídeo?`,
        `${p}, para eu te ajudar melhor: você trabalha registrado?`]],
      posvisita: ["Saber se ele veio e o próximo passo", "Quem visitou e não monta a pasta em 48h esfria.", [
        `${p}, que bom que você veio! Para garantir a unidade, me manda os documentos ainda hoje?`,
        `${p}, o que você achou do apartamento? Já vou deixando sua pasta pronta.`,
        `${p}, ficou alguma dúvida da visita?`]],
      visita: ["Confirmar a visita", "Visita confirmada na véspera tem muito mais comparecimento.", [
        `${p}, tudo certo para a sua visita? Te espero no horário combinado.`,
        `${p}, vou separar a unidade para você ver. Confirma a visita?`,
        `${p}, posso confirmar seu horário?`]],
      visitou: ["Pedir os documentos da pasta", "A pasta é o que vira venda.", [
        `${p}, para seguir com sua aprovação preciso de: RG ou CNH, holerites, extrato do FGTS e comprovante de endereço. Consegue me mandar hoje?`,
        `${p}, falta pouco para a sua aprovação. Me manda os documentos?`,
        `${p}, qual documento falta para a gente seguir?`]],
      pasta: ["Cobrar a análise e manter o cliente aquecido", "Pasta parada esfria o cliente.", [
        `${p}, sua pasta está em análise. Assim que tiver retorno, te aviso. Alguma dúvida até lá?`,
        `${p}, estou acompanhando sua análise de perto. Precisa de algo?`,
        `${p}, tudo bem por aí?`]],
      pescado: ["Toque do dia", "Lead pescado precisa de contato todo dia nos primeiros dias.", [
        `Oi ${p}! Você se cadastrou um tempo atrás procurando apartamento. Saiu condição nova em ${reg}. Ainda tem interesse?`,
        `${p}, consigo uma entrada facilitada este mês. Quer ver?`,
        `${p}, ainda está procurando apartamento?`]],
      parado: ["Retomar a conversa", "Conversa parada há dias: uma pergunta simples reabre.", [
        `${p}, conseguiu pensar na proposta? Posso te mandar outra opção.`,
        `${p}, saiu uma condição nova este mês. Quer ver?`,
        `${p}, ainda tem interesse no apartamento?`]],
      vendido: ["Pedir indicação", "Cliente feliz indica.", [`${p}, parabéns pelo apartamento! Se algum amigo ou parente também estiver procurando, me indica?`, "", ""]],
      conversando: ["Mover para a visita", "A visita é o que mais aproxima da venda.", [
        `${p}, que tal vir conhecer o apartamento? Tenho horário sábado de manhã.`,
        `${p}, consigo te mostrar o decorado esta semana. Qual dia fica melhor?`,
        `${p}, quer agendar uma visita?`]],
    };
    return M[situacao(l)] || M.conversando;
  };
  const meus: Record<string, string> = useMemo(() => { try { return JSON.parse(lerLS("mesa_meus_textos", "{}")); } catch { return {}; } }, [sheet, selId]);

  // ── listas derivadas ─────────────────────────────────────────────────────────
  const q = busca.trim();
  const buscados = q ? leads.filter((l) => casaBusca(l, q)).slice(0, 30) : [];
  const ultimoC = (l: LeadPC) => l.last_broker_whatsapp_at || l.primeiro_contato_em || l.last_interaction_at || l.created_at;
  const proximoPasso = (l: LeadPC) => {
    const t = tarefaDe.get(l.id);
    const vis = l.status === "VISIT_SCHEDULED" && l.visit_scheduled_at && Date.parse(l.visit_scheduled_at) > Date.now() - H ? l.visit_scheduled_at : null;
    const op: [string, string][] = [];
    if (t) op.push([t.title, t.dueAt]);
    if (vis) op.push(["Visita", vis]);
    if (!t && l.next_action_date) op.push(["Retorno", l.next_action_date]);
    const [rot, quando] = op.sort((a, b) => a[1].localeCompare(b[1]))[0] || ["", ""];
    return quando ? `${rot} ${diaRotulo(quando).toLowerCase()} ${horaSP(quando)}` : "—";
  };
  const fset = FILTROS.find((f) => f[0] === filtro)?.[2] || null;
  const carteira = leads.filter((l) => (fset ? fset.includes(l.status) : true)).filter((l) => casaBusca(l, q))
    .map((l) => ({ l, etapa: ETAPAS[etapaDe(l.status)].rot, chegou: l.created_at, ultimo: ultimoC(l), prox: proximoPasso(l), origem: origem(l) || "—" }))
    .sort((a: any, b: any) => (String(a[sortK]).localeCompare(String(b[sortK]), "pt-BR")) * (sortK === "ultimo" || sortK === "chegou" ? -sortD : sortD));
  const breve = useMemo(() => {
    const ev: { quando: string; tipo: string; l: LeadPC; nota: string }[] = [];
    for (const l of leads) {
      if (!ativo(l)) continue;
      const t = tarefaDe.get(l.id);
      if (t && Date.parse(t.dueAt) > Date.now()) ev.push({ quando: t.dueAt, tipo: t.title, l, nota: t.notes || "" });
      else if (l.next_action_date && Date.parse(l.next_action_date) > Date.now()) ev.push({ quando: l.next_action_date, tipo: "Retorno", l, nota: "" });
      if (l.status === "VISIT_SCHEDULED" && l.visit_scheduled_at && Date.parse(l.visit_scheduled_at) > Date.now()) ev.push({ quando: l.visit_scheduled_at, tipo: "Visita", l, nota: l.visita_local || "" });
    }
    ev.sort((a, b) => a.quando.localeCompare(b.quando));
    const g: { dia: string; itens: typeof ev }[] = [];
    for (const e of ev) { const d = diaRotulo(e.quando); const x = g.find((y) => y.dia === d); if (x) x.itens.push(e); else g.push({ dia: d, itens: [e] }); }
    return { g, n: ev.length };
  }, [leads, tarefaDe]);

  // ── check-in ────────────────────────────────────────────────────────────────
  const sit: string = dia?.situacao || "";
  const naRoleta = sit === "roleta" || sit === "visita";
  const ckTxt = !dia ? "" : sit === "roleta" ? `No plantão ${dia.plantao?.nome || ""} · na roleta` : sit === "visita" ? `Em visita · continua na roleta`
    : sit === "aguardando" ? "Esperando o gerente liberar o check-in" : sit === "vencido" ? "Pedido de liberação venceu" : "Fora do plantão · não recebe leads da roleta";

  // ── render helpers ──────────────────────────────────────────────────────────
  const abrir = (id: string) => { setSelId(id); setOpt(0); setDraft(null); setNota(""); };
  const card = (i: Item) => (
    <button key={i.l.id} type="button" className={`card${selId === i.l.id ? " sel" : ""}${i.urg ? " urg" : i.sec === "novo" || i.sec === "resp" ? " ac" : ""}`} onClick={() => abrir(i.l.id)}>
      <span className="l1"><span>{i.l.name || "Sem nome"}</span><small>{i.hora || (i.sec === "novo" ? ha(i.l.created_at) : "")}</small></span>
      <span className={`l2${i.urg ? " urgt" : ""}`}>{i.motivo}</span>
    </button>
  );
  const ROT: Record<Sec, string> = { novo: "NOVOS", resp: "TE RESPONDERAM", hoje: "HOJE: RETORNOS E VISITAS", atras: "ATRASADOS", tarde: "MAIS TARDE HOJE" };
  const MENU: [View, string, number][] = [["hoje", "Hoje", fila.length], ["breve", "Em breve", 0], ["carteira", "Carteira", 0], ["pescar", "Pescar", 0], ["discador", "Discador", 0], ["disparar", "Disparar", 0], ["placar", "Placar", 0]];
  const NAV: [View, string, number][] = [["hoje", "Hoje", fila.length], ["breve", "Em breve", 0], ["carteira", "Carteira", 0], ["pescar", "Pescar", 0], ["mais", "Mais", 0]];
  const irPara = (v: View) => { setView(v); setSelId(null); setSheet(null); };
  const deskSemLista = ["pescar", "discador", "disparar", "placar", "mais"].includes(view);

  // ── painel do lead ──────────────────────────────────────────────────────────
  const painelLead = (l: LeadPC) => {
    const [obj, porque, vars] = textos(l); const sit = situacao(l);
    const ops = [...(meus[sit] ? [{ rot: "A sua", txt: meus[sit].split("{nome}").join(primeiroNome(l.name)) }] : []),
      { rot: "Direta", txt: vars[0] }, ...(vars[1] ? [{ rot: "Com gancho", txt: vars[1] }] : []), ...(vars[2] ? [{ rot: "Pergunta", txt: vars[2] }] : []), { rot: "Escrever a minha", txt: "" }];
    const texto = draft ?? ops[Math.min(opt, ops.length - 1)].txt;
    const ei = etapaDe(l.status);
    const togDoc = async (k: string) => { await supabase.from("lead_documentos").upsert({ lead_id: l.id, documento: k, entregue: !docs[k], broker_id: uid, updated_at: new Date().toISOString() }, { onConflict: "lead_id,documento" });
      qc.invalidateQueries({ queryKey: ["pcDocs", l.id] }); };
    const togTag = async (k: string) => { if (tags.includes(k)) await supabase.from("lead_etiquetas").delete().eq("lead_id", l.id).eq("etiqueta", k);
      else await supabase.from("lead_etiquetas").insert({ lead_id: l.id, etiqueta: k, broker_id: uid } as any); qc.invalidateQueries({ queryKey: ["etiquetas", l.id] }); };
    const anotar = async () => { if (!nota.trim()) return; try { await addLeadNote(l.id, uid, nota.trim()); setNota(""); atualizar(); toast.success("Anotado"); } catch { toast.error("Não consegui salvar"); } };
    const abrirWhats = () => {
      if (draft && draft.trim().length > 10) {
        const molde = draft.split(primeiroNome(l.name)).join("{nome}");
        gravarLS("mesa_meus_textos", JSON.stringify({ ...meus, [sit]: molde }));
      }
      chamar(l, "WhatsApp", texto.trim());
    };
    const outras = Object.entries(l.form_respostas || {}).filter(([k, v]) => v && !/regi|bairro|zona|renda|salari|trabalh|nome|telefone|phone|email/i.test(k));
    return (
      <div>
        <div className="lt">
          <div>
            <button type="button" className="btn sm soMob" onClick={() => setSelId(null)} style={{ marginBottom: 10 }}>← Voltar</button>
            <h2>{l.name || "Sem nome"}</h2>
            <div className="meta">{[l.regiao_interesse, rendaCurta(l.renda_declarada) && `renda ${rendaCurta(l.renda_declarada)}`, TRABALHO(l.tipo_trabalho), origem(l)].filter(Boolean).join(" · ")}</div>
            <div className="meta mask">{revelados.has(l.id) ? formatarFone(l.phone) : `${mascarar(l.phone)} · o número aparece ao chamar`}</div>
          </div>
          <div className="acoes"><button type="button" className="btn sm red" onClick={() => setSheet("desc")}>Excluir lead</button></div>
        </div>

        <div className="etapas" role="group" aria-label="Etapa do cliente">
          {ETAPAS.map((e, i) => <button key={e.k} type="button" className={i === ei ? "on" : i < ei ? "feito" : ""} aria-pressed={i === ei} onClick={() => mudarFase(l, e.k)}>{e.rot}</button>)}
        </div>
        {l.visit_scheduled_at && l.status === "VISIT_SCHEDULED" && !selItem?.pos && <div className="dica">Visita {dataCurta(l.visit_scheduled_at)} às {horaSP(l.visit_scheduled_at)}{l.visita_local ? ` · ${l.visita_local}` : ""}</div>}

        {selItem?.pos ? (
          <div className="bloco alerta">
            <span className="rot" style={{ color: "var(--rdt)" }}>A VISITA JÁ PASSOU</span>
            <span className="obj">{primeiroNome(l.name)} veio na visita?</span>
            <div className="acoes">
              <button type="button" className="btn pri" onClick={() => resultado(l, { nota: "Veio na visita", fase: "VISITA_REALIZADA", msg: "visitou · peça os documentos" })}>Veio</button>
              <button type="button" className="btn" onClick={async () => { await addLeadNote(l.id, uid, "Não veio na visita").catch(() => {}); await setLeadNegotiating(l.id).catch(() => {}); atualizar(); setVisita(l.id); }}>Não veio · remarcar</button>
              <button type="button" className="btn" onClick={() => setVisita(l.id)}>Remarcar</button>
            </div>
          </div>
        ) : (
          <div className="bloco">
            <span className="rot">O QUE A MENSAGEM PRECISA CONSEGUIR</span>
            <span className="obj">{obj}</span>
            <span className="dica">{porque}</span>
            <div className="chips">{ops.map((o, i) => <button key={o.rot} type="button" className={draft === null && i === Math.min(opt, ops.length - 1) ? "on" : ""} onClick={() => { setOpt(i); setDraft(null); }}>{o.rot}</button>)}</div>
            <textarea className="inp" rows={4} value={texto} placeholder="Escreva do seu jeito…" aria-label="Mensagem" onChange={(e) => setDraft(e.target.value)} />
            <span className="dica">Mude o que quiser. A mensagem que você editar vira "A sua" para os próximos clientes nessa situação.</span>
            <div className="acoes">
              <button type="button" className="btn pri" onClick={abrirWhats}>Abrir no WhatsApp</button>
              <button type="button" className="btn" onClick={() => chamar(l, "Ligação")}>Ligar</button>
              <button type="button" className="btn" onClick={() => setSheet("como")}>Já falei · registrar</button>
              <button type="button" className="btn" onClick={() => setSheet("ag")}>Agendar…</button>
            </div>
          </div>
        )}

        <div className="bloco">
          <span className="rot">DADOS DO CLIENTE</span>
          <div>
            <div className="gl"><span>Chegou</span><span>{dataCurta(l.created_at)} às {horaSP(l.created_at)} · há {ha(l.created_at)}</span></div>
            <div className="gl"><span>Próximo passo</span><span>{proximoPasso(l)}</span></div>
            {outras.map(([k, v]) => <div key={k} className="gl"><span>{k.replace(/_/g, " ").replace(/\?$/, "")}</span><span>{String(v).replace(/_/g, " ")}</span></div>)}
          </div>
          <div className="chips">{TAGS.map(([k, r]) => <button key={k} type="button" className={tags.includes(k) ? "on" : ""} aria-pressed={tags.includes(k)} onClick={() => togTag(k)}>{tags.includes(k) ? "✓ " : "+ "}{r}</button>)}</div>
          <a className="btn sm" style={{ textDecoration: "none", justifySelf: "start" }} href={`/painel-completo?lead=${l.id}`}>Simulador e Fecha a Conta ↗</a>
        </div>

        {["VISITA_REALIZADA", "DOCS_REQUESTED", "VISIT_SCHEDULED"].includes(l.status) && (
          <div className="bloco">
            <span className="rot">PASTA · {DOCS.filter((d) => docs[d.key]).length} DE {DOCS.length} DOCUMENTOS</span>
            {DOCS.map((d) => <button key={d.key} type="button" className={`doc${docs[d.key] ? " ok" : ""}`} onClick={() => togDoc(d.key)}><span>{d.t}</span><span>{docs[d.key] ? "recebido" : "falta"}</span></button>)}
          </div>
        )}

        <div className="bloco">
          <span className="rot">HISTÓRICO</span>
          <div style={{ display: "flex", gap: 8 }}>
            <input className="inp" style={{ flex: 1 }} placeholder="Anotar a conversa…" value={nota} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") anotar(); }} aria-label="Anotar a conversa" />
            <button type="button" className="btn" onClick={anotar} disabled={!nota.trim()}>Salvar</button>
          </div>
          <div className="hist">
            {(notasSel as any[]).map((n) => <div key={n.id}><span>{dataCurta(n.createdAt)} {horaSP(n.createdAt)}</span><span>{n.content}</span><span className="tp">{tipoNota(n.content)}</span></div>)}
            <div><span>{dataCurta(l.created_at)} {horaSP(l.created_at)}</span><span>Chegou{origem(l) ? ` · ${origem(l)}` : ""}</span><span className="tp">Entrada</span></div>
          </div>
        </div>
        <div className="fixo soMob">
          <button type="button" className="btn pri" onClick={abrirWhats}>WhatsApp</button>
          <button type="button" className="btn" onClick={() => setSheet("como")}>Já falei</button>
          <button type="button" className="btn" onClick={() => setSheet("ag")}>Agendar</button>
        </div>
      </div>
    );
  };

  // ── diálogos ────────────────────────────────────────────────────────────────
  const dlg = () => {
    if (!sheet) return null;
    const fechar = () => setSheet(null);
    const l = sel; const p = primeiroNome(l?.name);
    let tit = "", sub = "", ops: { t: string; go: () => void; k?: "pri" | "red" }[] = [];
    if (sheet === "ck") return (
      <div className="dim" onClick={fechar}><div className="dlg" role="dialog" aria-modal="true" aria-label="Plantão" onClick={(e) => e.stopPropagation()}>
        <h3>Plantão</h3><PlantaoCheckin uid={uid} c={{ titulo: "rot", meta: "dica", btn: "btn", pri: "btn pri", inp: "inp" }} />
        <button type="button" className="btn" onClick={fechar}>Fechar</button></div></div>);
    if (sheet === "fim") {
      const n = fila.length;
      tit = `Ficaram ${n} cliente${n === 1 ? "" : "s"} sem próximo passo`; sub = "Ninguém dorme esquecido. Agende todos para amanhã cedo ou resolva um por um.";
      ops = [{ t: "Agendar todos para amanhã 9h", k: "pri", go: async () => {
        const ids = fila.map((i) => i.l);
        try { for (const x of ids) await retorno(x, "Amanhã 9h", "Mensagem", "ficou de hoje"); setFeitos((f) => { const s = new Set(f); ids.forEach((x) => s.add(x.id)); return s; });
          setSheet(null); setSelId(null); atualizar(); toast.success(`${ids.length} clientes agendados para amanhã 9h. Dia fechado.`); }
        catch { toast.error("Não consegui agendar todos. Tente de novo."); } } },
      { t: "Ver um por um", go: () => { setSheet(null); setView("hoje"); setSelId(fila[0]?.l.id || null); } }];
    }
    if (!l && sheet !== "fim") return null;
    if (l && sheet === "como") {
      if (l.status === "DOCS_REQUESTED") {
        tit = `Alguma novidade da pasta de ${p}?`; sub = "Um toque e o próximo passo fica marcado.";
        ops = [{ t: "Aprovou", k: "pri", go: () => resultado(l, { nota: "Pasta aprovada", conversa: true, msg: "aprovado! Marque a assinatura" }) },
          { t: "Pendência de documento", go: () => resultado(l, { nota: "Pasta com pendência de documento", conversa: true, ret: ["Amanhã 9h", "Mensagem", "documento pendente"], msg: "lembrete amanhã 9h para pedir o documento" }) },
          { t: "Reprovou", k: "red", go: () => setSheet("desc") },
          { t: "Sem novidade", go: () => resultado(l, { nota: "Sem novidade da análise", ret: ["Em 2 dias 10h", "Ligar", "cobrar análise"], msg: "volta em 2 dias para cobrar" }) }];
      } else if (l.status === "VISITA_REALIZADA") {
        tit = `${p} mandou os documentos?`; sub = "Visitou e ainda não montou a pasta: é aqui que a venda esfria.";
        ops = [{ t: "Mandou tudo", k: "pri", go: () => resultado(l, { nota: "Mandou os documentos", conversa: true, fase: "DOCS_REQUESTED", msg: "documentos recebidos · monte a pasta" }) },
          { t: "Mandou uma parte", go: () => resultado(l, { nota: "Mandou parte dos documentos", conversa: true, ret: ["Amanhã 9h", "Mensagem", "faltam documentos"], msg: "lembrete amanhã para cobrar o resto" }) },
          { t: "Vai mandar amanhã", go: () => resultado(l, { nota: "Disse que manda os documentos amanhã", conversa: true, ret: ["Amanhã 9h", "Mensagem", "cobrar documentos"], msg: "lembrete amanhã 9h" }) },
          { t: "Desistiu", k: "red", go: () => setSheet("desc") }];
      } else {
        tit = `Como foi com ${p}?`; sub = "Um toque e ele sai da sua lista com o próximo passo certo.";
        ops = [{ t: "Respondeu", k: "pri", go: () => setSheet("como2") },
          { t: "Não atendeu", go: () => resultado(l, { nota: "Tentou · não atendeu", ret: ["Amanhã 9h", "Ligar", "não atendeu"], msg: "nova tentativa amanhã 9h" }) },
          { t: "Marcou visita", k: "pri", go: () => { setSheet(null); setVisita(l.id); } },
          { t: "Agendar…", go: () => setSheet("ag") },
          { t: "Excluir lead", k: "red", go: () => setSheet("desc") }];
      }
    }
    if (l && sheet === "como2") {
      tit = `O que ${p} disse?`; sub = "Escolha o mais parecido. O próximo passo já fica marcado.";
      ops = [{ t: "Tem interesse", k: "pri", go: () => resultado(l, { nota: "Respondeu: tem interesse", conversa: true, ret: ["Amanhã 10h", "Mensagem", "se não responder"], msg: "mande a simulação · volta amanhã se ficar quieto" }) },
        { t: "Quer visitar", k: "pri", go: async () => { await addLeadNote(l.id, uid, "Respondeu: quer visitar").catch(() => {}); await marcarConversa(l).catch(() => {}); setSheet(null); setVisita(l.id); } },
        { t: "Vai pensar", go: () => resultado(l, { nota: "Respondeu: vai pensar", conversa: true, ret: ["Em 2 dias 10h", "Mensagem", "vai pensar"], msg: "volta em 2 dias" }) },
        { t: "Achou a entrada alta", go: () => resultado(l, { nota: "Respondeu: achou a entrada alta", conversa: true, ret: ["Amanhã 19h", "Ligar", "mostrar entrada parcelada"], msg: "ligar amanhã 19h com a entrada parcelada" }) },
        { t: "Pediu para falar depois", go: async () => { await addLeadNote(l.id, uid, "Respondeu: pediu para falar depois").catch(() => {}); await marcarConversa(l).catch(() => {}); setAgTipo("Ligar"); setAgQuando("Amanhã 19h"); setAgNota("pediu para falar depois"); setSheet("ag"); } },
        { t: "Renda não dá", k: "red", go: () => excluir(l, "RENDA_FORA_FAIXA") }];
    }
    if (l && sheet === "desc") {
      tit = `Excluir ${p}: por quê?`; sub = "O motivo vai para o gerente medir a qualidade do anúncio.";
      ops = MOTIVOS.map((m) => ({ t: LOST_REASON_LABEL[m], go: () => excluir(l, m) }));
    }
    if (l && sheet === "ag") return (
      <div className="dim" onClick={fechar}><div className="dlg" role="dialog" aria-modal="true" aria-label={`Agendar com ${p}`} onClick={(e) => e.stopPropagation()}>
        <h3>Agendar com {p}</h3>
        <span className="rot">O QUÊ</span>
        <div className="ops tres">{["Ligar", "Mensagem", "Visita"].map((t) => <button key={t} type="button" className={agTipo === t ? "on" : ""} aria-pressed={agTipo === t} onClick={() => { if (t === "Visita") { setSheet(null); setVisita(l.id); } else setAgTipo(t); }}>{t}</button>)}</div>
        <span className="rot">QUANDO</span>
        <div className="ops">{QUANDO.map((qq) => <button key={qq} type="button" className={!agLivre && agQuando === qq ? "on" : ""} aria-pressed={!agLivre && agQuando === qq} onClick={() => { setAgQuando(qq); setAgLivre(""); }}>{qq}</button>)}</div>
        <input className="inp" type="datetime-local" value={agLivre} onChange={(e) => setAgLivre(e.target.value)} aria-label="Outro dia e hora" />
        <span className="rot">LEMBRETE (OPCIONAL)</span>
        <input className="inp" value={agNota} onChange={(e) => setAgNota(e.target.value)} placeholder="ex.: sai do trabalho às 18h" aria-label="Lembrete" />
        <p>Você recebe um aviso na hora. Se o cliente responder antes, ele sobe para Te responderam.</p>
        <div className="acoes"><button type="button" className="btn pri" style={{ flex: 1 }} onClick={async () => {
          try { const iso = await retorno(l, agLivre || agQuando, agTipo, agNota.trim());
            if (l.status === "NEW") await updateLeadStatus(l.id, "IN_PROGRESS").catch(() => {});
            atualizar(); toast.success(`${p}: ${agTipo.toLowerCase()} ${diaRotulo(iso).toLowerCase()} às ${horaSP(iso)}${avancar(l.id)}`); }
          catch { toast.error("Não consegui agendar"); } }}>Agendar</button>
          <button type="button" className="btn" onClick={fechar}>Cancelar</button></div>
      </div></div>);
    return (
      <div className="dim" onClick={fechar}><div className="dlg" role="dialog" aria-modal="true" aria-label={tit} onClick={(e) => e.stopPropagation()}>
        <h3>{tit}</h3><p>{sub}</p>
        <div className="ops">{ops.map((o) => <button key={o.t} type="button" className={o.k || ""} onClick={o.go}>{o.t}</button>)}</div>
        <button type="button" className="btn" style={{ justifySelf: "end" }} onClick={fechar}>Cancelar</button>
      </div></div>);
  };

  // ── telas ───────────────────────────────────────────────────────────────────
  const titulo: Record<View, string> = { hoje: "Hoje", breve: `Em breve · ${breve.n} agendados`, carteira: `Carteira · ${leads.length} clientes`, pescar: "Pescar", discador: "Discador", disparar: "Disparar", placar: "Meu Placar", mais: "Mais" };
  const mesV = () => (<>
    <div className="mes">
      {([["vis", "visitas agendadas", agendMes], ["veio", "compareceram", visMes], ["pasta", "pastas", docsMes], ["venda", vendas === 1 ? "venda" : "vendas", vendas]] as [string, string, number][]).map(([f, r, n]) =>
        <button key={f} type="button" onClick={() => { setFiltro(f); irPara("carteira"); }} aria-label={`${n} ${r} no mês: ver clientes`}><b className="num">{n}</b><span>{r} no mês</span></button>)}
    </div>
    <div className="metatxt">{metaTxt}</div>
  </>);
  const hojeV = () => (<>
    {!naRoleta && dia && <div className="faixa"><span>{ckTxt}. Leads novos vão para quem fez check-in.</span><button type="button" className="btn sm pri" onClick={() => setSheet("ck")}>Fazer check-in</button></div>}
    {mesV()}
    {q ? (<><div className="sec">BUSCA <span className="n">{buscados.length}</span></div>
      {buscados.map((l) => <button key={l.id} type="button" className={`card${selId === l.id ? " sel" : ""}`} onClick={() => abrir(l.id)}><span className="l1"><span>{l.name}</span><small>{ETAPAS[etapaDe(l.status)].rot}</small></span><span className="l2">{proximoPasso(l)}</span></button>)}
      {!buscados.length && <div className="vazio">Ninguém com esse nome ou telefone.</div>}</>)
    : (<>
      {ORD.map((s) => { const xs = fila.filter((i) => i.sec === s); return xs.length ? <div key={s}><div className="sec">{ROT[s]} <span className="n">{xs.length}</span></div>{xs.map((i) => card(i))}</div> : null; })}
      {!fila.length && <div className="vazio" style={{ marginTop: 14 }}><b>Lista de hoje zerada.</b><br />Todo cliente tem próximo passo. Que tal pescar alguns?</div>}
      {tarde.length > 0 && <><div className="sec">{ROT.tarde} <span className="n">{tarde.length}</span></div>{tarde.map((i) => card(i))}</>}
      <div className="acoes" style={{ marginTop: 16 }}><button type="button" className="btn ghost" onClick={() => (fila.length ? setSheet("fim") : toast.success("Dia fechado. Todo cliente tem próximo passo."))}>Fechar o dia</button></div>
    </>)}
  </>);
  const breveV = () => (<>
    {breve.g.map((g) => <div key={g.dia}><div className="sec">{g.dia.toUpperCase()} <span className="n">{g.itens.length}</span></div>
      {g.itens.map((e, i) => <button key={e.l.id + i} type="button" className={`card${selId === e.l.id ? " sel" : ""}`} onClick={() => abrir(e.l.id)}>
        <span className="l1"><span>{e.l.name}</span><small className="num">{horaSP(e.quando)}</small></span><span className="l2">{e.tipo}{e.nota ? ` · ${e.nota}` : ""}</span></button>)}</div>)}
    {!breve.n && <div className="vazio">Nada agendado. Use "Agendar" num cliente.</div>}
  </>);
  const carteiraV = () => (<>
    <div style={{ display: "flex", gap: 8, marginBottom: 10 }}><input className="inp" style={{ flex: 1 }} type="search" placeholder="Buscar por nome, telefone ou código" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar cliente" />
      <button type="button" className="btn pri" onClick={() => setNovoCliente(true)} aria-label="Novo cliente">+ Novo</button></div>
    <div className="chips" style={{ marginBottom: 12 }}>{FILTROS.map(([k, r]) => <button key={k} type="button" className={filtro === k ? "on" : ""} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{r}</button>)}</div>
    <table className="tbl-desk"><thead><tr>
      {([["nome", "NOME"], ["etapa", "ETAPA"], ["chegou", "CHEGOU"], ["ultimo", "ÚLTIMO CONTATO"], ["prox", "PRÓXIMO PASSO"], ["origem", "ORIGEM"]] as [string, string][]).map(([k, r]) =>
        <th key={k} aria-sort={sortK === k ? (sortD > 0 ? "ascending" : "descending") : "none"}><button type="button" onClick={() => { setSortD(sortK === k ? -sortD : 1); setSortK(k); }}>{r} {sortK === k ? (sortD > 0 ? "↑" : "↓") : ""}</button></th>)}
    </tr></thead><tbody>
      {carteira.slice(0, 400).map((r) => <tr key={r.l.id} className="lk" onClick={() => { abrir(r.l.id); setView("hoje"); }}>
        <td><b>{r.l.name}</b></td><td>{r.etapa}</td><td>{dataCurta(r.chegou)}</td><td>{ha(r.ultimo)}</td><td>{r.prox}</td><td>{r.origem}</td></tr>)}
    </tbody></table>
    <div className="tbl-mob">{carteira.slice(0, 200).map((r) => <button key={r.l.id} type="button" className="card" onClick={() => abrir(r.l.id)}>
      <span className="l1"><span>{r.l.name}</span><small>{r.etapa}</small></span><span className="l2">Último contato há {ha(r.ultimo)} · {r.prox}</span></button>)}</div>
    {!carteira.length && <div className="vazio">Nenhum cliente nesse filtro.</div>}
  </>);
  const dispararV = () => perfil?.disparo_enabled && perfil?.numero
    ? <DisparoCorretor managerId={perfil.manager_id} configId={perfil.numero.id} wabaId={perfil.numero.waba_id} cota={perfil.disparo_cota_diaria || 0} brokerId={uid} brokerNome={perfil.first_name} />
    : <div className="vazio"><b>Disparo ainda não liberado para você</b><br />{perfil?.numero ? "Seu gerente libera a cota de disparos." : "Sua equipe ainda não tem número oficial de WhatsApp."} O disparo sai pelo número oficial da equipe, nunca pelo seu.<br /><br />
      <button type="button" className="btn pri" onClick={async () => {
        if (!perfil?.manager_id) { toast.error("Você não tem gerente definido. Fale com o admin."); return; }
        const { error } = await supabase.from("internal_notifications").insert({ to_id: perfil.manager_id, from_id: uid, type: "DISPARO_LIBERACAO_PEDIDO", message: `🙋 ${perfil.first_name || "Um corretor"} pediu liberação para disparar. Libere em Disparar › Corretores.` });
        if (error) toast.error("Não consegui enviar o pedido."); else toast.success("Pedido enviado ao seu gerente");
      }}>Pedir liberação ao gerente</button></div>;

  const listaView = view === "hoje" || view === "breve";
  return (
    <div className={`mesa${claro ? " claro" : ""}`}>
      <BrindeLead uid={uid} />
      <CheckinAviso uid={uid} c={{ titulo: "rot", meta: "dica", btn: "btn", pri: "btn pri", inp: "inp" }} fundo={claro ? "#fff" : "#131E33"} />
      <nav className="rail" aria-label="Menu principal">
        <div className="logo">C</div>
        {MENU.map(([k, r, n]) => <button key={k} type="button" className={`it${view === k ? " on" : ""}`} aria-current={view === k ? "page" : undefined} onClick={() => irPara(k)}><Ic k={k} />{r}{n > 0 && <span className="b">{n}</span>}</button>)}
        <div className="fim">
          <button type="button" className="it" onClick={() => { setClaro(!claro); gravarLS("mesa_tema", claro ? "escuro" : "claro"); }}><Ic k="tema" />Tema</button>
          <button type="button" className="it" onClick={() => signOut()}><Ic k="sair" />Sair</button>
        </div>
      </nav>
      <div className="main">
        <header className="top">
          <div><div className="ola">{eu ? `Olá, ${eu}` : "Olá"}</div>
            <div className="ck" style={{ color: naRoleta ? "var(--ac)" : "var(--rdt)" }}>{ckTxt} <button type="button" className="btn sm" style={{ marginLeft: 6 }} onClick={() => setSheet("ck")}>{naRoleta ? "Plantão" : "Fazer check-in"}</button></div></div>
          <div className="grow" />
          <div className="prog esconde"><span><b className="num">{feitos.size}</b> de {total} feitos</span><span className="bar"><i style={{ width: `${total ? (100 * feitos.size) / total : 0}%` }} /></span></div>
          {view !== "carteira" && <input className="inp esconde" type="search" placeholder="Buscar cliente…" value={busca} onChange={(e) => { setBusca(e.target.value); if (view !== "hoje") setView("hoje"); }} aria-label="Buscar cliente" style={{ width: 220 }} />}
          <button type="button" className="btn sm esconde" onClick={() => setNovoCliente(true)}>+ Novo cliente</button>
          <a className="btn sm ghost esconde" href="/painel-antigo" onClick={() => gravarLS("pc_versao", "antiga")} style={{ textDecoration: "none" }}>Versão anterior</a>
        </header>
        <div className="body">
          {listaView ? <>
            <div className="col lista"><h1 className="titv">{titulo[view]}</h1>{view === "hoje" ? hojeV() : breveV()}</div>
            {sel ? <div className="painel">{painelLead(sel)}</div>
              : <div className="painel esconde"><div className="vazio" style={{ marginTop: 60 }}>{fila.length ? "Escolha um cliente na lista. Comece pelos novos." : "Nada pendente agora."}</div></div>}
          </> : <div className="col">
            <h1 className="titv">{titulo[view]}</h1>
            {view === "carteira" && carteiraV()}
            {view === "pescar" && uid && <PescarMesa userId={uid} onPegou={(id) => { setView("hoje"); abrir(id); }} />}
            {view === "discador" && <DiscadorSessao leads={leads as any} />}
            {view === "disparar" && dispararV()}
            {view === "placar" && uid && <><MeuPlacar uid={uid} onAbrir={(id) => { setView("hoje"); abrir(id); }} onFiltro={() => irPara("carteira")} /><div style={{ marginTop: 16 }}><AvisoLeadPush uid={uid} sempre /></div></>}
            {view === "mais" && <div style={{ display: "grid", gap: 8 }}>
              {([["discador", "Discador"], ["disparar", "Disparar"], ["placar", "Meu Placar"]] as [View, string][]).map(([k, r]) => <button key={k} type="button" className="card" onClick={() => irPara(k)}><span className="l1">{r}</span></button>)}
              <button type="button" className="card" onClick={() => setNovoCliente(true)}><span className="l1">Novo cliente</span></button>
              <button type="button" className="card" onClick={() => { setClaro(!claro); gravarLS("mesa_tema", claro ? "escuro" : "claro"); }}><span className="l1">Tema {claro ? "escuro" : "claro"}</span></button>
              <a className="card" href="/painel-antigo" onClick={() => gravarLS("pc_versao", "antiga")} style={{ textDecoration: "none", color: "inherit" }}><span className="l1">Usar a versão anterior</span></a>
              <button type="button" className="card" onClick={() => signOut()}><span className="l1">Sair</span></button>
            </div>}
            {view === "carteira" && sel && <div className="painel soMob">{painelLead(sel)}</div>}
          </div>}
        </div>
      </div>
      <nav className="nav" aria-label="Menu">
        {NAV.map(([k, r, n]) => <button key={k} type="button" className={view === k ? "on" : ""} aria-current={view === k ? "page" : undefined} onClick={() => irPara(k)}><Ic k={k} />{r}{n > 0 && <span className="b">{n}</span>}</button>)}
      </nav>
      {dlg()}
      {visita && sel && <AgendarVisita leadId={visita} nome={sel.name} brokerId={uid} onFechar={() => setVisita(null)} onFeito={(resumo) => { const id = visita; setVisita(null); atualizar(); toast.success(`${resumo}${avancar(id)}`); }} />}
      {novoCliente && uid && <LeadForm onOpenChange={setNovoCliente} brokerId={uid} managerId={perfil?.manager_id ?? null} onCriado={(id: string) => { setNovoCliente(false); setView("hoje"); abrir(id); }} />}
    </div>
  );
}
