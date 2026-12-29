/**
 * DiscadorSessao — aba "Discador" do corretor. Cockpit v2 (design do Junior) portado nativo.
 *
 * Power dialer ÀS CEGAS: o corretor aperta Iniciar uma vez; o Comandra liga um atrás do outro,
 * pula quem não atende e SÓ revela o cliente quando a pessoa ATENDE (nenhum nome da fila à vista,
 * nenhum nome durante a discagem). Ao desligar, marca o desfecho em 1 toque → liga o próximo.
 * Tema claro/escuro segue o painel. Motor real: WebRTCDialerEngine (SIP.js → :7443).
 * Atalhos: Espaço (iniciar/desligar) · M (mudo) · 1–5 (desfecho).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Zap, ShieldCheck, Users, PhoneCall, TrendingUp, CalendarCheck, PhoneOutgoing, Play, Phone, SkipForward, Square, Mic, MicOff, PhoneOff, Activity, Clock, ThumbsUp, Voicemail, UserX, Pause, Trophy, Sparkles, Target, Pencil, Lock, Check, Copy, AlertCircle, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { registerContactAttempt, updateLeadStatus, setLeadNegotiating, setLeadReturnDate } from "@/integrations/supabase/leads";
import { LOST_REASON_LABEL, type Lead, type LostReason } from "@/types/lead";
import { ouvirCaixa } from "@/components/discador/detectorCaixa";
import type { CallStatus, CallTarget } from "@/components/discador/DiscadorWidget";
import { WebRTCDialerEngine, type SipConfig } from "@/components/discador/WebRTCDialerEngine";
import "@/styles/discador-sessao.css";

const soDig = (s?: string) => (s || "").replace(/\D/g, "");
const fmtFone = (t?: string) => { const d = soDig(t).replace(/^55/, ""); return d.length === 11 ? `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}` : (t || ""); };
const ini = (n?: string) => (n || "?").trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "?";
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const fmtRenda = (v: any) => { const n = Number(soDig(String(v ?? ""))); return n > 0 ? "R$ " + n.toLocaleString("pt-BR") : (v ? String(v) : "—"); };
const ATIVOS = new Set(["NEW", "IN_PROGRESS", "NEGOTIATING", "VISIT_SCHEDULED", "VISITA_REALIZADA", "DOCS_REQUESTED", "REACTIVATED"]);
const LABEL: Record<string, string> = { interesse: "Atendeu com interesse", agendou: "Agendou visita", ligar_depois: "Ligar depois", caixa: "Caixa postal", sem_interesse: "Sem interesse" };
const TAGS = ["Tem FGTS", "Compõe renda", "Quer 2 dorms", "Nome limpo"];
const MOTIVOS: NonNullable<LostReason>[] = ["SEM_PERFIL", "NUMERO_ERRADO", "DESISTIU", "RENDA_FORA_FAIXA", "JA_COMPROU", "JA_TEM_IMOVEL", "JA_USOU_PROGRAMA", "RESTRICAO_CPF", "FOI_CONCORRENTE", "LOCALIZACAO", "SEM_RETORNO", "CLIENTE_BLOQUEOU"];
const ETAPA: Record<string, string> = { NEW: "Novo", IN_PROGRESS: "Tentando contato", NEGOTIATING: "Conversando", VISIT_SCHEDULED: "Visita marcada", VISITA_REALIZADA: "Visitou", DOCS_REQUESTED: "Documentos", REACTIVATED: "Reativado" };
const haQuanto = (iso?: string | null) => { if (!iso) return "—"; const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)}h` : `há ${Math.round(m / 1440)} dias`; };
const quando = (dias: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); return d; };
const sabado10 = () => { const d = new Date(); const add = (6 - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + add); d.setHours(10, 0, 0, 0); return d; };
const opcoesRetorno = () => [
  { t: "Hoje 18h", d: quando(0, 18) }, { t: "Amanhã 10h", d: quando(1, 10) }, { t: "Amanhã 18h", d: quando(1, 18) }, { t: "Sábado 10h", d: sabado10() },
].filter((o) => o.d.getTime() > Date.now() + 15 * 60000);

function roteiro(l?: Lead | null): string {
  if (!l) return "Confirme com quem fala, descubra renda e tipo de trabalho pra achar a faixa do MCMV e já convide pra uma visita.";
  const regiao = l.regiao_interesse || (l as any).regiao;
  const renda = (l as any).renda_declarada, trab = (l as any).tipo_trabalho;
  if (renda && trab) return `Renda ${fmtRenda(renda)} + ${trab}: confira a faixa do MCMV, ofereça um empreendimento${regiao ? " em " + regiao : " na região dela"} e convide pra visita neste fim de semana.`;
  if (regiao) return `Cliente de ${regiao}. Confirme renda e tipo de trabalho pra achar a faixa do MCMV e já marque uma visita.`;
  return "Confirme renda e tipo de trabalho pra achar a faixa do MCMV e convide pra uma visita neste fim de semana.";
}

function useTemaClaro() {
  const ler = () => {
    if (typeof document === "undefined") return false;
    const mesa = document.querySelector(".mesa");
    if (mesa) return mesa.classList.contains("claro");
    const pc = document.querySelector(".pc");
    if (pc) return pc.classList.contains("claro");
    return !document.documentElement.classList.contains("dark");
  };
  const [claro, setClaro] = useState(ler);
  useEffect(() => {
    const upd = () => setClaro(ler());
    const mo = new MutationObserver(upd);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const pc = document.querySelector(".mesa") || document.querySelector(".pc"); if (pc) mo.observe(pc, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return claro;
}

export default function DiscadorSessao({ leads }: { leads: Lead[] }) {
  const claro = useTemaClaro();
  const { data: lic, isLoading } = useQuery({
    queryKey: ["disc-lic"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id || "";
      const [{ data: prof }, cfg, membro] = await Promise.all([
        supabase.from("profiles").select("manager_id, first_name").eq("id", uid).maybeSingle(),
        supabase.functions.invoke("discador-sip-config", { body: {} }),
        supabase.rpc("discador_sou_membro"),
      ]);
      const poolMembro = !!(membro.data as any)?.membro;                 // está no bolo de linhas da equipe
      const liberado = poolMembro || (!cfg.error && !!(cfg.data as any)?.server);
      return { uid, liberado, poolMembro, config: (cfg.data as SipConfig) || null, managerId: (prof as any)?.manager_id ?? null, nome: (prof as any)?.first_name ?? null, licencaPropria: !!(cfg.data as any)?.licenca_propria };
    },
    staleTime: 5 * 60 * 1000,
  });
  const fila = useMemo(() => leads.filter((l) => soDig(l.phone).length >= 10 && ATIVOS.has(String(l.status))), [leads]);

  return (
    <div className={"disc" + (claro ? " claro" : "")}>
      {isLoading ? (
        <div className="disc-glass disc-gate"><div className="disc-spin" /><p>Carregando o discador…</p></div>
      ) : !lic?.liberado ? (
        <GateLiberacao uid={lic?.uid} managerId={lic?.managerId} nome={lic?.nome} />
      ) : (
        <Dialer fila={fila} uid={lic.uid} config={lic.config} poolMembro={lic.poolMembro} brokerNome={lic.nome} licencaPropria={lic.licencaPropria} />
      )}
    </div>
  );
}

function GateLiberacao({ uid, managerId, nome }: { uid?: string; managerId?: string | null; nome?: string | null }) {
  const [pedido, setPedido] = useState(false);
  async function pedir() {
    if (!managerId) { toast.error("Você não tem gerente definido — fale com o admin."); return; }
    const { error } = await supabase.from("internal_notifications").insert({
      to_id: managerId, from_id: uid, type: "DISCADOR_LIBERACAO_PEDIDO",
      message: `📞 ${nome || "Um corretor"} pediu pra liberar o Discador. Configure o linha de ligação dele em Configurar.`,
    });
    if (error) { toast.error("Não consegui enviar o pedido."); return; }
    setPedido(true); toast.success("Pedido enviado ao seu gerente ✅");
  }
  return (
    <div className="disc-glass disc-gate">
      <div className="ic"><Lock size={30} /></div>
      <h2>Discador ainda não liberado pra você</h2>
      <p>O Discador liga pelos seus clientes direto do navegador — sem precisar do celular. Seu gerente precisa liberar e configurar seu linha de ligação. Peça a liberação aqui que ele recebe o aviso.</p>
      {pedido
        ? <span className="ok"><Check size={17} /> Pedido enviado — assim que ele liberar, o discador abre aqui.</span>
        : <button className="disc-cta" style={{ marginTop: 20 }} onClick={pedir}><Phone size={18} /> Pedir liberação ao gerente</button>}
    </div>
  );
}

type Fase = "idle" | "previa" | "discando" | "conectado" | "desfecho" | "vitoria" | "carregar";

function Dialer({ fila, uid, config, poolMembro, brokerNome, licencaPropria }: { fila: Lead[]; uid: string; config: SipConfig | null; poolMembro?: boolean; brokerNome?: string | null; licencaPropria?: boolean }) {
  // Pool member: a credencial SIP vem de uma LINHA emprestada pelo porteiro (não do ramal fixo).
  const cfgRef = useRef<SipConfig | null>(poolMembro ? null : config);
  const linhaIdRef = useRef<string | null>(null);
  const hbTimer = useRef<number | null>(null);
  const esperaTimer = useRef<number | null>(null);
  const [aguardando, setAguardando] = useState(false);
  const [qtdLinhas, setQtdLinhas] = useState(1);
  const [espInfo, setEspInfo] = useState<{ posicao?: number; rodizio?: number | null }>({});
  const [cederInfo, setCederInfo] = useState<{ esperando: number; prazo?: string; quem?: string; ceder?: boolean } | null>(null);
  const engine = useMemo(() => new WebRTCDialerEngine(async () => {
    const c = cfgRef.current; if (!c) throw new Error("sem linha"); return c;
  }), []);
  const [fase, setFase] = useState<Fase>("idle");
  const [atual, setAtual] = useState<Lead | null>(null);
  const [avulso, setAvulso] = useState<CallTarget | null>(null);
  const [poolAtual, setPoolAtual] = useState<{ id: string; nome: string; telefone: string; regiao?: string } | null>(null);
  const [fonte, setFonte] = useState<"meus" | "pool">(fila.length ? "meus" : "pool");
  const [poolQtde, setPoolQtde] = useState<number | null>(null);
  const [bairro, setBairro] = useState<string>("");   // filtro de bairro do pool ("" = todos)
  const [bairros, setBairros] = useState<{ bairro: string; qtde: number }[]>([]);
  const [micOk, setMicOk] = useState(false);                         // microfone liberado
  const [micErro, setMicErro] = useState("");                        // motivo claro quando não dá pra usar o mic
  const [saidas, setSaidas] = useState<MediaDeviceInfo[]>([]);       // saídas de som (fone/caixa)
  const [saidaSel, setSaidaSel] = useState<string>("");
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [stats, setStats] = useState({ discadas: 0, atenderam: 0, agendadas: 0, falado: 0 });
  const [nota, setNota] = useState("");
  const [nomeDesfecho, setNomeDesfecho] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [pula, setPula] = useState(0);   // contagem regressiva p/ pular (0 = sem contagem / segurado)
  const [subFase, setSubFase] = useState<"ligando" | "tocando" | "pulando">("ligando");   // o que mostrar no "discando" p/ o corretor VER o progresso
  const [manual, setManual] = useState("");
  const [mostraManual, setMostraManual] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [subindo, setSubindo] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvResult, setCsvResult] = useState<{ inseridos: number; rejeitados: any[] } | null>(null);
  const [previa, setPrevia] = useState<Lead | null>(null);       // próximo cliente (sem nome: o discador é às cegas)
  const [previaN, setPreviaN] = useState(0);
  const [passo2, setPasso2] = useState<null | "ligar_depois" | "sem_interesse">(null);

  const sessaoRef = useRef(false);
  const feitos = useRef<Set<string>>(new Set()).current;
  const conectouRef = useRef(false);
  const avancandoRef = useRef(false);
  const ringTimer = useRef<number | null>(null);
  const pulaTimer = useRef<number | null>(null);   // intervalo 1s da contagem visível
  const seguroRef = useRef(false);                  // corretor segurou a ligação (atendeu de verdade)
  const secTimer = useRef<number | null>(null);
  const faseRef = useRef<Fase>(fase); faseRef.current = fase;
  const mutedRef = useRef(muted); mutedRef.current = muted;
  const fonteRef = useRef(fonte); fonteRef.current = fonte;
  const bairroRef = useRef(bairro); bairroRef.current = bairro;
  const poolAtualRef = useRef(poolAtual); poolAtualRef.current = poolAtual;
  const poolBatch = useRef<any[]>([]);
  const waveRef = useRef<HTMLDivElement>(null);
  const atualRef = useRef<Lead | null>(null); atualRef.current = atual;
  const previaTimer = useRef<number | null>(null);
  const detRef = useRef<ReturnType<typeof ouvirCaixa> | null>(null);

  // detector de caixa postal (modo silencioso): grava o palpite × o que o corretor marcou, para medir o acerto
  function registrarDetector(desfecho: string, dur: number, leadId?: string | null) {
    const d = detRef.current; detRef.current = null;
    if (!d) return;
    try {
      const r = d.parar();
      supabase.from("discador_amd" as any).insert({ lead_id: leadId || null, palpite: r.palpite, ms: r.ms, voz_ms: r.voz_ms, desfecho, duracao: dur, detalhe: r.detalhe } as any).then(() => {}, () => {});
    } catch { /* nunca atrapalha a ligação */ }
  }
  // toda ligação entra no histórico do lead, mesmo sem atender
  function registrarSemAtender(lead: Lead | null, texto: string) {
    if (!lead) return;
    registerContactAttempt(lead.id).catch(() => {});
    supabase.from("lead_notes").insert({ lead_id: lead.id, content: `📞 Ligação · ${texto}` }).then(() => {}, () => {});
  }

  useEffect(() => { supabase.rpc("discador_pool_qtde").then(({ data }) => setPoolQtde(typeof data === "number" ? data : null)).catch(() => {}); }, []);
  useEffect(() => { supabase.rpc("discador_pool_bairros").then(({ data }) => setBairros(Array.isArray(data) ? (data as any) : [])).catch(() => {}); }, []);
  // trocar de bairro zera o lote carregado p/ a próxima busca já vir filtrada
  useEffect(() => { poolBatch.current = []; }, [bairro]);

  const restamLeads = fila.filter((l) => !feitos.has(l.id)).length;
  const continuando = fonte === "meus" && feitos.size > 0 && restamLeads > 0;
  const poolNaLista = bairro ? (bairros.find((b) => b.bairro === bairro)?.qtde ?? 0) : (poolQtde ?? 0);
  const naFonte = fonte === "pool" ? poolNaLista : restamLeads;
  const total = (fonte === "pool" ? (poolQtde || 1) : fila.length) || 1;
  const naTela = atual ? { nome: atual.name, telefone: atual.phone } : (avulso || poolAtual);
  const taxa = stats.discadas ? Math.round((stats.atenderam / stats.discadas) * 100) : 0;

  function pararPulo() { if (pulaTimer.current) { clearInterval(pulaTimer.current); pulaTimer.current = null; } }
  function limparTimers() { if (previaTimer.current) { clearInterval(previaTimer.current); previaTimer.current = null; } if (ringTimer.current) { clearTimeout(ringTimer.current); ringTimer.current = null; } if (secTimer.current) { clearInterval(secTimer.current); secTimer.current = null; } pararPulo(); setPula(0); }
  function cronometro() { setSeconds(0); secTimer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000); }

  // Arma o pulo automático de 25s: SEMPRE avança no fim, a menos que o corretor
  // tenha segurado a ligação (atendeu). NÃO é cancelado pelo "connected", porque
  // o tronco da Nvoip às vezes reporta "atendido" no ringback — e aí a ligação
  // ficava parada pra sempre. Mostra a contagem na tela.
  function armarPulo() {
    seguroRef.current = false;
    pararPulo();
    if (ringTimer.current) clearTimeout(ringTimer.current);
    ringTimer.current = window.setTimeout(() => { if (!avancandoRef.current && !seguroRef.current) apiRef.current.pularSemResposta(); }, 25000);
    setPula(25);
    pulaTimer.current = window.setInterval(() => setPula((p) => (p <= 1 ? 0 : p - 1)), 1000);
  }
  // Corretor confirmou que é uma ligação de verdade → não pula.
  function segurar() {
    if (seguroRef.current) return;
    seguroRef.current = true;
    pararPulo(); setPula(0);
    if (ringTimer.current) { clearTimeout(ringTimer.current); ringTimer.current = null; }
  }

  function onStatus(s: CallStatus) {
    if (s === "dialing") { setSubFase("ligando"); return; }
    if (s === "ringing") { setSubFase("tocando"); return; }
    if (s === "connected") {
      conectouRef.current = true;
      setFase("conectado");
      setStats((p) => ({ ...p, atenderam: p.atenderam + 1 }));
      cronometro();
      // NÃO limpa o timer de 25s: se for ringback (falso atendimento), ele pula.
      // Só para quando o corretor clicar "Estou na ligação" (segurar()).
    } else if ((s === "ended" || s === "failed") && !conectouRef.current && !avancandoRef.current) {
      pularSemResposta();
    }
  }

  function discarAlvo(a: { id: string; nome: string; telefone: string; regiao?: string }, lead?: Lead) {
    if (lead) feitos.add(lead.id);
    conectouRef.current = false; avancandoRef.current = false;
    setAtual(lead || null); setPoolAtual(lead ? null : { id: a.id, nome: a.nome, telefone: a.telefone, regiao: a.regiao }); setAvulso(null);
    setMuted(false); setNota(""); setTags([]);
    setSubFase("ligando");
    setFase("discando");
    setStats((p) => ({ ...p, discadas: p.discadas + 1 }));
    engine.call({ id: a.id, nome: a.nome, telefone: a.telefone }, { onStatus });
    try { detRef.current?.parar(); detRef.current = ouvirCaixa((engine as any).audioRemoto?.() || null); } catch { detRef.current = null; }
    supabase.rpc("discador_log_discagem", { p_telefone: a.telefone }).catch(() => {});   // registra a discagem (prova real no banco)
    armarPulo();
  }

  async function proximo() {
    if (!sessaoRef.current) return;
    if (fonteRef.current === "meus") {
      const prox = fila.find((l) => !feitos.has(l.id));
      if (!prox) { sessaoRef.current = false; limparTimers(); setAtual(null); setPoolAtual(null); setAvulso(null); setFase("vitoria"); return; }
      mostrarPrevia(prox);
    } else {
      if (!poolBatch.current.length) {
        try { const { data } = await supabase.rpc("discador_pool_proximos", { p_limit: 40, p_bairro: bairroRef.current || null }); poolBatch.current = (data as any[]) || []; } catch { poolBatch.current = []; }
      }
      const c = poolBatch.current.shift();
      if (!c) { sessaoRef.current = false; limparTimers(); setPoolAtual(null); setAtual(null); setFase("carregar"); return; }
      discarAlvo({ id: c.id, nome: c.nome, telefone: c.telefone, regiao: c.regiao });
    }
  }

  // 3 s antes de ligar: mostra o contexto do próximo SEM o nome (às cegas). Espaço liga já, P pausa.
  function mostrarPrevia(prox: Lead) {
    if (previaTimer.current) clearInterval(previaTimer.current);
    setAtual(null); setPoolAtual(null); setAvulso(null);
    setPrevia(prox); setPreviaN(3); setFase("previa");
    let n = 3;
    previaTimer.current = window.setInterval(() => {
      n -= 1; setPreviaN(n);
      if (n <= 0) { if (previaTimer.current) clearInterval(previaTimer.current); previaTimer.current = null; ligarPrevia(prox); }
    }, 1000);
  }
  function ligarPrevia(prox?: Lead | null) {
    const l = prox || previa; if (!l || !sessaoRef.current) return;
    if (previaTimer.current) { clearInterval(previaTimer.current); previaTimer.current = null; }
    setPrevia(null);
    discarAlvo({ id: l.id, nome: l.name, telefone: l.phone }, l);
  }

  async function pularSemResposta() {
    avancandoRef.current = true;
    limparTimers();
    setSubFase("pulando");   // flash visível "Ninguém atendeu — próxima" antes de rediscar
    const pa = poolAtualRef.current;
    if (fonteRef.current === "pool" && pa) supabase.rpc("discador_ligou", { p_id: pa.id, p_resultado: "nao_atendeu", p_duracao: 0 }).catch(() => {});
    registrarDetector("nao_atendeu", 0, atualRef.current?.id);
    registrarSemAtender(atualRef.current, "não atendeu (tocou até cair)");
    // hangup num toque (chamada não atendida) às vezes não resolve e travava o avanço.
    // Corre com um teto de 1,5s: desliga se der, mas segue pro próximo de qualquer jeito.
    await Promise.race([engine.hangup().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    setFase("discando");
    window.setTimeout(() => apiRef.current.proximo(), 700);   // sempre a versão FRESCA de proximo (igual ao "Pular agora" manual, que funciona)
  }

  async function desligar() {
    limparTimers();
    setStats((p) => ({ ...p, falado: p.falado + seconds }));
    await Promise.race([engine.hangup().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    if (atual || poolAtual) setFase("desfecho");
    else encerrar();
  }

  // ---- ANTI-LINHA-MUDA: nenhuma ligação fica aberta sem o corretor olhando ----
  // (secretária eletrônica, distração, troca de aba, hibernação) queimam crédito/minuto.
  useEffect(() => {
    if (fase !== "conectado") return;
    const fim = (motivo: string) => { toast(motivo); apiRef.current?.desligar?.(); };
    const MAX_MS = 5 * 60 * 1000;   // tempo máximo de uma ligação
    const GRACE_MS = 45 * 1000;     // fora da tela por mais que isso = encerra
    const max = window.setTimeout(() => fim("Ligação encerrada: passou do tempo máximo (5 min)."), MAX_MS);
    let hide: number | undefined;
    const onVis = () => {
      if (document.hidden) { toast("Você saiu da tela — a ligação encerra em 45s se não voltar."); hide = window.setTimeout(() => fim("Ligação encerrada: você ficou fora da tela (linha muda)."), GRACE_MS); }
      else if (hide) { clearTimeout(hide); hide = undefined; toast("De volta à ligação."); }
    };
    const derruba = () => { engine.hangup().catch(() => {}); };   // pagehide/freeze/offline: mata a chamada na hora
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", derruba);
    window.addEventListener("freeze", derruba as any);
    window.addEventListener("offline", derruba);
    return () => { clearTimeout(max); if (hide) clearTimeout(hide); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", derruba); window.removeEventListener("freeze", derruba as any); window.removeEventListener("offline", derruba); };
  }, [fase]);

  // ao abrir o desfecho de um lead da LISTA, pré-preenche o nome (corretor confirma/corrige)
  useEffect(() => { if (fase === "desfecho") setNomeDesfecho(poolAtualRef.current?.nome || ""); }, [fase]);

  // REDE DE SEGURANÇA do auto-dial: se ficar preso em "Ninguém atendeu / indo pra próxima"
  // sem discar o próximo, força o avanço com a versão FRESCA de proximo (o clique manual funciona).
  useEffect(() => {
    if (subFase !== "pulando") return;
    const t = window.setTimeout(() => { if (!seguroRef.current && faseRef.current === "discando") apiRef.current.proximo?.(); }, 2000);
    return () => clearTimeout(t);
  }, [subFase]);

  // ---- PORTEIRO (bolo de linhas da equipe) ----
  function pararHeartbeat() { if (hbTimer.current) { clearInterval(hbTimer.current); hbTimer.current = null; } }
  function pararEspera() { if (esperaTimer.current) { clearTimeout(esperaTimer.current); esperaTimer.current = null; } }
  async function soltarLinha() {
    pararHeartbeat();
    const id = linhaIdRef.current;
    if (!id) return;
    linhaIdRef.current = null; cfgRef.current = null;
    try { await supabase.rpc("discador_linha_soltar", { p_linha: id }); } catch { /* 75s de staleness recupera */ }
    try { await (engine as any).destruir?.(); } catch { /* */ }
  }
  async function tentarLinhaEComecar() {
    try {
      const { data, error } = await supabase.rpc("discador_linha_pegar");
      const d = data as any;
      if (d?.total) setQtdLinhas(d.total);   // nº real de linhas da equipe (p/ a mensagem de espera)
      if (error || !d || d.esperar || !d.linha_id) {   // linhas ocupadas → espera e tenta de novo
        if (d?.esperar) setEspInfo({ posicao: d.posicao, rodizio: d.rodizio_min });
        setAguardando(true);
        esperaTimer.current = window.setTimeout(tentarLinhaEComecar, 5000);
        return;
      }
      pararEspera(); setAguardando(false); setEspInfo({});
      linhaIdRef.current = d.linha_id;
      cfgRef.current = { server: d.server, domain: d.domain, user: d.user, password: d.password };
      try { await (engine as any).destruir?.(); } catch { /* */ }   // re-registra com a credencial da linha emprestada
      try { await engine.registrar(); } catch { /* registra ANTES de discar: senão a 1ª ligação corre com o registro e trava */ }
      hbTimer.current = window.setInterval(async () => {
        const id = linhaIdRef.current; if (!id) return;
        try {
          const { data } = await supabase.rpc("discador_linha_heartbeat", { p_linha: id });
          const h = data as any;
          if (h && h.ok) { setCederInfo(h.esperando > 0 ? h : null); if (h.ceder) cederAgora(); }
        } catch { /* */ }
      }, 25000);
      sessaoRef.current = true;
      proximo();
    } catch {
      setAguardando(true);
      esperaTimer.current = window.setTimeout(tentarLinhaEComecar, 5000);
    }
  }
  function cancelarEspera() { pararEspera(); setAguardando(false); setEspInfo({}); supabase.rpc("discador_espera_sair").catch(() => {}); }

  // RODÍZIO: o dono da linha passa pro próximo da fila (tempo acabou ou "passar agora")
  async function cederAgora() {
    setCederInfo(null);
    toast("Passando a linha pro colega da fila.");
    await desligar();        // encerra a chamada e vai pro desfecho
    await soltarLinha();     // libera a linha → o próximo da fila pega
  }

  // ---- ÁUDIO: pede o microfone NO CLIQUE (senão o navegador bloqueia o pop-up) ----
  async function carregarSaidas() {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const outs = devs.filter((d) => d.kind === "audiooutput");
      setSaidas(outs);
      setSaidaSel((cur) => cur || (outs.find((o) => o.deviceId === "default")?.deviceId ?? outs[0]?.deviceId ?? ""));
    } catch { /* */ }
  }
  async function ensureMic(): Promise<boolean> {
    if (micOk) return true;
    // contexto que nem deixa pedir o microfone (navegador de app, http, navegador velho)
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMicErro("Este navegador não libera o microfone aqui. Abra o discador pelo Google Chrome (NÃO pelo navegador de dentro do WhatsApp/Instagram) e confira que o endereço começa com “https://”.");
      return false;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());   // só queríamos a permissão; o motor pega de novo na ligação
      setMicOk(true); setMicErro("");
      carregarSaidas();
      return true;
    } catch (e: any) {
      const n = e?.name || "";
      setMicErro(
        (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError")
          ? "O microfone está BLOQUEADO para este site. Toque no cadeado 🔒 (ou no ⓘ) ao lado do endereço → Microfone → Permitir → recarregue a página."
        : (n === "NotFoundError" || n === "DevicesNotFoundError")
          ? "Nenhum microfone encontrado no aparelho. Conecte um fone com microfone (ou habilite o microfone do computador) e tente de novo."
          : "Não consegui acessar o microfone. Use o Google Chrome atualizado e permita o microfone quando pedir."
      );
      return false;
    }
  }
  // aplica a saída de som escolhida
  useEffect(() => { if (saidaSel) (engine as any).setOutput?.(saidaSel); }, [saidaSel, engine]);

  async function irParaConfirmar() {
    if (!naFonte) return;
    if (!(await ensureMic())) return;   // pede o microfone já no clique
    setConfirmando(true);
  }
  async function iniciar() {
    setConfirmando(false);
    if (!(await ensureMic())) return;
    if (poolMembro) { tentarLinhaEComecar(); return; }   // pega uma linha livre antes de começar
    sessaoRef.current = true;
    try { await engine.registrar(); } catch { /* registra ANTES de discar: 1ª ligação já sai pronta */ }
    proximo();
  }
  function encerrar() { if (detRef.current) registrarDetector("parou", seconds, atualRef.current?.id); setPrevia(null); setPasso2(null); sessaoRef.current = false; limparTimers(); pararEspera(); setAguardando(false); engine.hangup().catch(() => {}); poolBatch.current = []; setFase("idle"); setAtual(null); setAvulso(null); setPoolAtual(null); if (poolMembro) soltarLinha(); }
  function toggleMute() { segurar(); const m = !muted; setMuted(m); engine.setMuted(m); }
  function toggleTag(t: string) { setTags((p) => p.includes(t) ? p.filter((x) => x !== t) : [...p, t]); }

  async function marcar(desfecho: string, extra: { retorno?: Date; motivo?: NonNullable<LostReason> } = {}) {
    segurar();   // mata o pulo automático antes de registrar o desfecho/avançar
    const lead = atual; const pa = poolAtual; const dur = seconds;
    setPasso2(null);
    registrarDetector(desfecho, dur, lead?.id);
    const ret = extra.retorno ? `retorno combinado ${extra.retorno.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })} ${String(extra.retorno.getHours()).padStart(2, "0")}h` : "";
    const mot = extra.motivo ? `motivo: ${LOST_REASON_LABEL[extra.motivo]}` : "";
    const obs = [ret, mot, nota.trim(), tags.join(", ")].filter(Boolean).join(" · ");
    setFase("discando");
    if (desfecho === "agendou") setStats((p) => ({ ...p, agendadas: p.agendadas + 1 }));
    const sucesso = desfecho === "agendou" || desfecho === "interesse" || desfecho === "ligar_depois";
    if (lead) {
      try {
        await registerContactAttempt(lead.id, "Ligação");
        await supabase.from("lead_notes").insert({ lead_id: lead.id, content: `📞 Ligação (${dur}s) · ${LABEL[desfecho] || desfecho}${obs ? " · " + obs : ""}` });
        if (desfecho === "agendou") await updateLeadStatus(lead.id, "VISIT_SCHEDULED");
        else if (desfecho === "interesse" && ["NEW", "IN_PROGRESS", "REACTIVATED"].includes(String(lead.status))) await setLeadNegotiating(lead.id);
        else if (desfecho === "ligar_depois" && extra.retorno) await setLeadReturnDate(lead.id, extra.retorno.toISOString());
        else if (desfecho === "sem_interesse" && extra.motivo) await updateLeadStatus(lead.id, "ABANDONED", null, extra.motivo);
      } catch { /* não trava */ }
    } else if (pa) {
      try {
        if (sucesso) {
          await supabase.rpc("discador_lead_interesse", { p_contact_id: pa.id, p_nome: (nomeDesfecho || pa.nome || "").trim(), p_telefone: pa.telefone, p_desfecho: desfecho, p_nota: obs, p_duracao: dur });
          toast.success("Lead salvo no seu Atender (origem Ligação) ✅"); setPoolQtde((q) => (q != null ? Math.max(0, q - 1) : q));
        } else {
          await supabase.rpc("discador_ligou", { p_id: pa.id, p_resultado: "nao_atendeu", p_desfecho: desfecho, p_duracao: dur });
        }
      } catch { /* não trava */ }
    }
    setNota(""); setTags([]); setNomeDesfecho("");
    window.setTimeout(() => proximo(), 300);
  }

  function ligarManual() {
    const alvo: CallTarget = { id: "avulso", nome: "Ligação", telefone: manual };
    sessaoRef.current = false; conectouRef.current = false; avancandoRef.current = false;
    setAtual(null); setPoolAtual(null); setAvulso(alvo); setMuted(false); setMostraManual(false);
    setFase("discando");
    engine.call(alvo, { onStatus: (s) => {
      if (s === "connected") { conectouRef.current = true; setFase("conectado"); cronometro(); }
      else if ((s === "ended" || s === "failed") && !conectouRef.current) encerrar();
    } });
    ringTimer.current = window.setTimeout(() => { engine.hangup().catch(() => {}); if (!conectouRef.current) { encerrar(); toast("Ninguém atendeu."); } }, 25000);
  }

  async function lerArquivo(file: File): Promise<string> {
    const buf = await file.arrayBuffer();
    let txt: string;
    try { txt = new TextDecoder("utf-8", { fatal: true }).decode(buf); }   // Excel salva em Windows-1252: tenta UTF-8 e cai p/ 1252
    catch { txt = new TextDecoder("windows-1252").decode(buf); }
    return txt;
  }
  function parseCsv(txt: string): { nome: string; telefone: string }[] {
    const out: { nome: string; telefone: string }[] = [];
    txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((ln, i) => {
      if (i === 0 && /(telefone|celular|fone|nome|phone|name)/i.test(ln) && !/\d{8}/.test(ln)) return;
      const cols = ln.split(/[;,\t]/).map((c) => c.trim());
      let nome = "", tel = "";
      for (const c of cols) { const d = c.replace(/\D/g, ""); if (d.length >= 8 && d.length >= tel.replace(/\D/g, "").length) tel = c; else if (!nome && /[a-zA-ZÀ-ú]/.test(c)) nome = c; }
      if (!tel && cols.length) tel = cols[cols.length - 1];
      if (tel) out.push({ nome, telefone: tel });
    });
    return out;
  }
  function baixaCsv(nome: string, conteudo: string) {
    const blob = new Blob(["﻿" + conteudo], { type: "text/csv;charset=utf-8" });
    const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = nome; a.click(); URL.revokeObjectURL(u);
  }
  async function processarCsv(file: File) {
    setCsvBusy(true); setCsvResult(null);
    try {
      const rows = parseCsv(await lerArquivo(file));
      if (!rows.length) { toast.error("Não achei telefones no arquivo."); setCsvBusy(false); return; }
      const { data, error } = await supabase.rpc("discador_subir_csv", { p: rows });
      if (error || (data as any)?.erro) { toast.error("Não consegui subir a lista."); setCsvBusy(false); return; }
      const res = data as any; setCsvResult({ inseridos: res.inseridos || 0, rejeitados: res.rejeitados || [] });
      if (res.inseridos) { setPoolQtde((q) => (q || 0) + res.inseridos); setFonte("pool"); }
      toast.success(`${res.inseridos || 0} contato(s) na sua lista ✅`);
    } catch { toast.error("Erro ao ler o arquivo."); }
    setCsvBusy(false);
  }

  // cleanup
  useEffect(() => () => { limparTimers(); pararHeartbeat(); pararEspera(); const id = linhaIdRef.current; if (id) supabase.rpc("discador_linha_soltar", { p_linha: id }).catch(() => {}); (engine as any).destruir?.(); }, [engine]);

  // atalhos de teclado (lê pelos refs pra não ficar stale)
  const apiRef = useRef<any>({});
  // "Ligar depois" e "Sem interesse" de cliente da carteira pedem o 2º passo (quando / motivo)
  function escolher(d: string) { if (atual && (d === "ligar_depois" || d === "sem_interesse")) setPasso2(d); else marcar(d); }
  apiRef.current = { desligar, toggleMute, marcar, escolher, passo2, setPasso2, iniciar: () => setConfirmando(true), proximo, pularSemResposta, ligarPrevia: () => ligarPrevia(), encerrar };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      const f = faseRef.current; const a = apiRef.current;
      if (e.code === "Space") { e.preventDefault(); if (f === "conectado") a.desligar(); else if (f === "idle") a.iniciar(); else if (f === "previa") a.ligarPrevia(); }
      else if ((e.key === "p" || e.key === "P") && f === "previa") a.encerrar();
      else if ((e.key === "m" || e.key === "M") && f === "conectado") a.toggleMute();
      else if (f === "desfecho") {
        if (e.key === "Escape") { a.setPasso2(null); return; }
        if (a.passo2 === "ligar_depois") { const o = opcoesRetorno()[Number(e.key) - 1]; if (o) a.marcar("ligar_depois", { retorno: o.d }); return; }
        if (a.passo2) return;
        const m: Record<string, string> = { "1": "agendou", "2": "interesse", "3": "ligar_depois", "4": "caixa", "5": "sem_interesse" };
        if (m[e.key]) a.escolher(m[e.key]);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // waveform
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const bars = waveRef.current ? (Array.from(waveRef.current.children) as HTMLElement[]) : [];
      const on = faseRef.current === "conectado" && !mutedRef.current;
      bars.forEach((b, i) => {
        if (on) { const t = Date.now() / 200; const w = Math.sin(t + i * 0.35) * 16 + 22; b.style.height = Math.min(46, Math.max(6, w + Math.random() * 12)) + "px"; b.style.opacity = "1"; }
        else { b.style.height = "6px"; b.style.opacity = "0.3"; }
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const ambientCor = fase === "discando" ? "color-mix(in srgb,var(--cy) 18%,transparent)" : fase === "desfecho" ? "color-mix(in srgb,var(--am) 16%,transparent)" : fase === "vitoria" ? "color-mix(in srgb,var(--yl) 16%,transparent)" : "var(--glow)";

  return (
    <>
      {/* barra de métricas */}
      <div className="disc-metrics">
        <Metric ic={<ShieldCheck size={18} />} lbl="Linha" val={<><span className="disc-dot" /> Pronta</>} />
        <Metric cls="cy" ic={<Clock size={18} />} lbl="Falado" val={mmss(stats.falado + (fase === "conectado" ? seconds : 0))} />
        <Metric cls="sl" ic={<Users size={18} />} lbl={fonte === "pool" ? "Na lista" : "Fila de hoje"} val={`${naFonte}${fonte === "pool" ? "" : " leads"}`} />
        <Metric cls="sl" ic={<PhoneCall size={18} />} lbl="Discadas" val={`${stats.discadas}`} />
        <Metric ic={<TrendingUp size={18} />} lbl="Atenderam" val={`${stats.atenderam}${stats.discadas ? ` · ${taxa}%` : ""}`} />
        <Metric cls="am" ic={<CalendarCheck size={18} />} lbl="Visitas" val={`${stats.agendadas}`} />
      </div>

      <div className="disc-grid">
        {/* ===== PALCO ===== */}
        <div className="disc-glass disc-palco">
          <div className="disc-ambient" style={{ background: ambientCor }} />

          {cederInfo && (fase === "conectado" || fase === "discando") && (
            <div style={{ position: "relative", zIndex: 3, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: "color-mix(in srgb,var(--am) 16%,transparent)", border: "1px solid color-mix(in srgb,var(--am) 35%,transparent)", borderRadius: 12, padding: "9px 12px", margin: "0 0 10px", fontSize: 13 }}>
              <span>⏳ <b>{cederInfo.quem}</b> está esperando a linha{cederInfo.prazo ? <> — você passa às <b>{new Date(cederInfo.prazo).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b></> : ""}.</span>
              <button className="disc-ghost" style={{ marginLeft: "auto", padding: "6px 12px" }} onClick={cederAgora}>Passar agora</button>
            </div>
          )}

          {/* IDLE */}
          {fase === "idle" && (
            <div className="disc-stage">
              {aguardando ? (
                <>
                  <div className="disc-radar"><span className="w" /><span className="w" /><span className="w" /><div className="core"><Clock size={28} /></div></div>
                  <div style={{ maxWidth: 380 }}>
                    <span className="disc-badge">Fila de linha</span>
                    <h2 className="disc-h2" style={{ marginTop: 10 }}>{qtdLinhas === 1 ? "A linha está em uso" : `As ${qtdLinhas} linhas estão em uso`}</h2>
                    <p className="disc-lead" style={{ marginTop: 8 }}>Sua equipe liga em <b style={{ color: "var(--ink)" }}>{qtdLinhas} ao mesmo tempo</b>. Assim que {qtdLinhas === 1 ? "ela" : "uma"} liberar, você entra automático e começa a discar. Pode deixar aberto nesta tela.</p>
                    {espInfo.posicao ? <p className="disc-lead" style={{ marginTop: 6 }}>Você é o <b style={{ color: "var(--ink)" }}>{espInfo.posicao}º</b> da fila{espInfo.rodizio ? <> · pelo rodízio, a linha libera em até <b style={{ color: "var(--ink)" }}>{espInfo.rodizio} min</b></> : ""}.</p> : null}
                  </div>
                  <button className="disc-ghost" onClick={cancelarEspera}><Square size={16} /> Cancelar</button>
                </>
              ) : subindo ? (
                <>
                  <div className="disc-orb"><div className="halo" style={{ opacity: .15 }} /><div className="core" style={{ color: "var(--cy)" }}><Upload size={42} /></div></div>
                  <div style={{ maxWidth: 420 }}>
                    <span className="disc-badge" style={{ background: "color-mix(in srgb,var(--cy) 12%,transparent)", color: "var(--cy)", borderColor: "color-mix(in srgb,var(--cy) 22%,transparent)" }}>Minha lista</span>
                    <h2 className="disc-h2" style={{ marginTop: 10 }}>Subir minha lista pra ligar</h2>
                    <p className="disc-lead" style={{ marginTop: 8 }}>Planilha CSV com <b style={{ color: "var(--ink)" }}>nome;telefone</b>. O Comandra confere e <b style={{ color: "var(--ink)" }}>só entra o que é válido</b> — tira número errado, sem DDD, repetido e bloqueado, pra você não gastar ligação à toa.</p>
                  </div>
                  {csvResult ? (
                    <>
                      <div className="disc-block" style={{ width: "100%", maxWidth: 420 }}>
                        <div className="bl"><Check size={12} /> Resultado</div>
                        <p><b style={{ color: "var(--em)" }}>{csvResult.inseridos}</b> entraram na sua lista.{csvResult.rejeitados.length > 0 ? <> <b style={{ color: "var(--rose)" }}>{csvResult.rejeitados.length}</b> ficaram de fora (errado / repetido / bloqueado).</> : ""}</p>
                        {csvResult.rejeitados.length > 0 && <button className="disc-link" style={{ marginTop: 8 }} onClick={() => baixaCsv("linhas_com_problema.csv", ["nome;telefone;problema", ...csvResult.rejeitados.map((r: any) => `${r.nome || ""};${r.telefone || ""};${r.motivo}`)].join("\n"))}>baixar as linhas com problema</button>}
                      </div>
                      <button className="disc-ghost" onClick={() => { setSubindo(false); setCsvResult(null); }}>Pronto</button>
                    </>
                  ) : (
                    <>
                      <label className="disc-cta" style={{ cursor: "pointer" }}>
                        {csvBusy ? <><div className="disc-spin" style={{ width: 18, height: 18, margin: 0 }} /> Conferindo…</> : <><Upload size={18} /> Escolher planilha CSV</>}
                        <input type="file" accept=".csv,text/csv" style={{ display: "none" }} disabled={csvBusy} onChange={(e) => { const f = e.target.files?.[0]; if (f) processarCsv(f); (e.target as HTMLInputElement).value = ""; }} />
                      </label>
                      <button className="disc-link" onClick={() => baixaCsv("modelo_lista.csv", "nome;telefone\nMaria Silva;11988887777\nJoão Souza;11977776666\n")}>baixar o modelo CSV</button>
                      <button className="disc-link" style={{ opacity: .7 }} onClick={() => setSubindo(false)}>voltar</button>
                    </>
                  )}
                </>
              ) : confirmando ? (
                <>
                  <div className="disc-orb" onClick={iniciar}><div className="halo" /><div className="core"><PhoneOutgoing size={46} /></div></div>
                  <div style={{ maxWidth: 380 }}>
                    <span className="disc-badge">Confirmar</span>
                    <h2 className="disc-h2" style={{ marginTop: 10 }}>Ligar pros seus clientes?</h2>
                    <p className="disc-lead" style={{ marginTop: 8 }}>O Comandra vai ligar de verdade, um atrás do outro, começando por <b style={{ color: "var(--ink)" }}>{naFonte} {fonte === "pool" ? "contato" : "cliente"}{naFonte === 1 ? "" : "s"}</b>{fonte === "pool" && bairro ? <> do bairro <b style={{ color: "var(--ink)" }}>{bairro}</b></> : ""}. É só falar quando alguém atender.</p>
                  </div>
                  {micOk && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, flexWrap: "wrap", justifyContent: "center" }}>
                      <span style={{ color: "var(--em)", display: "inline-flex", alignItems: "center", gap: 5 }}><Mic size={14} /> Microfone liberado</span>
                      {saidas.length > 1 && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>🔊 Som em:
                          <select value={saidaSel} onChange={(e) => setSaidaSel(e.target.value)} style={{ font: "inherit", fontSize: 13, padding: "4px 8px", borderRadius: 8, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "var(--ink)" }}>
                            {saidas.map((s) => <option key={s.deviceId} value={s.deviceId}>{s.label || "Saída de som"}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                  <button className="disc-cta" onClick={iniciar}><Play size={18} /> Sim, pode ligar</button>
                  <button className="disc-link" onClick={() => setConfirmando(false)}>agora não</button>
                </>
              ) : (
                <>
                  {fila.length > 0 && (poolQtde ?? 0) > 0 && (
                    <div className="disc-pills" style={{ justifyContent: "center" }}>
                      <button className={"disc-spill" + (fonte === "meus" ? " on" : "")} onClick={() => setFonte("meus")}>Meus clientes · {restamLeads}</button>
                      <button className={"disc-spill" + (fonte === "pool" ? " on" : "")} onClick={() => setFonte("pool")}>Lista da equipe · {poolQtde}</button>
                    </div>
                  )}
                  {fonte === "pool" && bairros.length > 0 && (
                    <div style={{ width: "100%", maxWidth: 540 }}>
                      <div className="disc-lead" style={{ fontSize: 12, marginBottom: 6, textAlign: "center" }}>Escolha o bairro pra ligar:</div>
                      <div className="disc-pills" style={{ justifyContent: "center", flexWrap: "wrap", gap: 7, maxHeight: 140, overflowY: "auto", padding: "2px" }}>
                        <button className={"disc-spill" + (bairro === "" ? " on" : "")} onClick={() => setBairro("")}>Todos · {poolQtde ?? 0}</button>
                        {bairros.map((b) => (
                          <button key={b.bairro} className={"disc-spill" + (bairro === b.bairro ? " on" : "")} onClick={() => setBairro(b.bairro)}>{b.bairro} · {b.qtde}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="disc-orb" onClick={irParaConfirmar}><div className="halo" /><div className="core"><PhoneOutgoing size={46} /></div></div>
                  <div style={{ maxWidth: 400 }}>
                    <span className="disc-badge">{fonte === "pool" ? "Lista da equipe" : "Power Dialer Contínuo"}</span>
                    <h2 className="disc-h2" style={{ marginTop: 10 }}>{continuando ? "Continuar a sessão" : "Iniciar sessão de ligações"}</h2>
                    <p className="disc-lead" style={{ marginTop: 8 }}>{continuando ? "Você parou no meio — dá pra seguir de onde parou. Você não escolhe pra quem: só fala quando alguém atende." : fonte === "pool" ? "O Comandra disca a lista da sua equipe sozinho, pula quem não atende, e quando alguém atende e dá certo o contato vira seu cliente na Central. Você não sabe pra quem liga até atender." : "O Comandra disca sozinho pelo navegador, pula quem não atende, e abre o áudio e a ficha do cliente quando alguém atender. Você não sabe pra quem vai ligar até a pessoa atender."}</p>
                  </div>
                  <button className="disc-cta" disabled={!naFonte} onClick={irParaConfirmar}><Play size={18} /> {continuando ? `Continuar · ${naFonte} restantes` : fonte === "pool" ? "Ligar a lista" : "Iniciar sessão automática"}</button>
                  {micErro && (
                    <div style={{ maxWidth: 460, display: "flex", gap: 10, alignItems: "flex-start", background: "color-mix(in srgb,var(--rose) 14%,transparent)", border: "1px solid color-mix(in srgb,var(--rose) 34%,transparent)", borderRadius: 12, padding: "11px 14px", fontSize: 13.5, textAlign: "left", lineHeight: 1.5 }}>
                      <AlertCircle size={18} style={{ color: "var(--rose)", flexShrink: 0, marginTop: 1 }} />
                      <span><b>Microfone:</b> {micErro}</span>
                    </div>
                  )}
                  {licencaPropria && <button className="disc-link" style={{ opacity: .85 }} onClick={() => { setSubindo(true); setCsvResult(null); }}><Upload size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />subir minha lista (CSV)</button>}
                </>
              )}
            </div>
          )}

          {/* PRÉVIA — 3 s antes de ligar: contexto do próximo, sem o nome */}
          {fase === "previa" && previa && (
            <div className="disc-stage">
              <div>
                <div className="disc-eyebrow">Próxima ligação em <b style={{ color: "var(--ink)" }}>{previaN}s</b></div>
                <h2 className="disc-h2" style={{ marginTop: 6 }}>Prepare-se</h2>
                <p className="disc-lead" style={{ marginTop: 8 }}>O nome aparece quando a pessoa atender.</p>
              </div>
              <div className="disc-ficha" style={{ width: "100%", maxWidth: 560 }}>
                <div className="disc-fcard"><span>Etapa</span><b>{ETAPA[String(previa.status)] || "—"}</b></div>
                <div className="disc-fcard"><span>Veio de</span><b className="cy">{(previa as any).campanha_nome || "—"}</b></div>
                <div className="disc-fcard"><span>Tentativas antes</span><b>{(previa as any).contact_attempts || 0}</b></div>
                <div className="disc-fcard"><span>Último contato</span><b>{haQuanto((previa as any).last_broker_whatsapp_at || (previa as any).last_interaction_at)}</b></div>
                {(previa as any).next_action_date && <div className="disc-fcard"><span>Combinado</span><b className="em">retorno {new Date((previa as any).next_action_date).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</b></div>}
                <div className="disc-fcard"><span>Região · renda</span><b>{[(previa as any).regiao_interesse, (previa as any).renda_declarada ? fmtRenda((previa as any).renda_declarada) : ""].filter(Boolean).join(" · ") || "—"}</b></div>
              </div>
              <div className="disc-ctrls" style={{ gap: 12 }}>
                <button className="disc-cta" onClick={() => ligarPrevia()}><PhoneOutgoing size={16} /> Ligar agora <kbd style={{ fontSize: 10, opacity: .7 }}>[Espaço]</kbd></button>
                <button className="disc-ghost danger" onClick={encerrar}><Pause size={16} /> Pausar <kbd style={{ fontSize: 10, opacity: .7 }}>[P]</kbd></button>
              </div>
            </div>
          )}

          {/* DISCANDO — às cegas, sem nome, MAS com o progresso bem visível */}
          {fase === "discando" && (
            <div className="disc-stage">
              <div className="disc-radar" style={subFase === "pulando" ? { filter: "grayscale(.4)", opacity: .85 } : undefined}>
                <span className="w" /><span className="w" /><span className="w" />
                <div className="core">{subFase === "pulando" ? <SkipForward size={30} /> : <PhoneOutgoing size={30} />}</div>
              </div>
              <div>
                <div className="disc-eyebrow">
                  {avulso ? "Ligando" : <>Ligação <b style={{ color: "var(--ink)" }}>{stats.discadas}</b>{fonte === "meus" ? <> de {fila.length}</> : ""}</>}
                </div>
                <h2 className="disc-h2" style={{ marginTop: 6 }}>
                  {avulso ? "Chamando…"
                    : subFase === "pulando" ? "Ninguém atendeu ✗"
                    : subFase === "tocando" ? "Tocando…"
                    : "Discando o número…"}
                </h2>
                <p className="disc-lead" style={{ marginTop: 8 }}>
                  {avulso ? "Assim que atender, o áudio abre aqui."
                    : subFase === "pulando" ? "Já estou chamando o próximo cliente da fila — pode aguardar."
                    : "Quando alguém atender, o cliente aparece aqui com a ficha e o roteiro. Pode deixar — eu ligo um atrás do outro e pulo quem não atende."}
                </p>
                {!avulso && subFase !== "pulando" && pula > 0 && (
                  <div style={{ marginTop: 12, display: "inline-flex", alignItems: "center", gap: 8, background: "color-mix(in srgb,var(--cy) 12%,transparent)", border: "1px solid color-mix(in srgb,var(--cy) 28%,transparent)", borderRadius: 999, padding: "7px 14px", fontSize: 14, fontWeight: 600 }}>
                    <SkipForward size={15} style={{ color: "var(--cy)" }} /> Ninguém atendeu? Pulo pro próximo em <b style={{ color: "var(--cy)" }}>{pula}s</b>
                  </div>
                )}
                {!avulso && subFase === "pulando" && (
                  <div style={{ marginTop: 12, display: "inline-flex", alignItems: "center", gap: 8, background: "color-mix(in srgb,var(--am) 16%,transparent)", border: "1px solid color-mix(in srgb,var(--am) 34%,transparent)", borderRadius: 999, padding: "7px 14px", fontSize: 14, fontWeight: 600 }}>
                    ⏭️ Indo pra próxima ligação…
                  </div>
                )}
              </div>
              <div className="disc-ctrls" style={{ gap: 12 }}>
                {!avulso && <button className="disc-ghost" onClick={() => { avancandoRef.current = true; setSubFase("pulando"); limparTimers(); registrarDetector("pulou", 0, atualRef.current?.id); registrarSemAtender(atualRef.current, "não atendeu (pulou antes de cair)"); engine.hangup().catch(() => {}); window.setTimeout(proximo, 250); }}><SkipForward size={16} /> Pular agora</button>}
                <button className="disc-ghost danger" onClick={encerrar}><Square size={16} /> Parar sessão</button>
              </div>
            </div>
          )}

          {/* CONECTADO */}
          {fase === "conectado" && naTela && (
            <div className="disc-conn">
              <div className="disc-chead">
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div className="disc-av"><div className="in">{ini(naTela.nome)}</div><div className="pip"><i /></div></div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="disc-nome">{naTela.nome}</span>
                      <span className="disc-badge"><span className="disc-dot" /> Conectado</span>
                    </div>
                    <div className="disc-sub">
                      <span className="mono">{fmtFone(naTela.telefone)}</span>
                      {atual?.regiao_interesse && <><span>•</span><span>{atual.regiao_interesse}</span></>}
                      {(atual as any)?.campanha_nome && <><span>•</span><span style={{ color: "var(--em)" }}>{(atual as any).campanha_nome}</span></>}
                      {!atual && poolAtual && <><span>•</span><span style={{ color: "var(--cy)" }}>Da lista{poolAtual.regiao ? " · " + poolAtual.regiao : ""}</span></>}
                    </div>
                  </div>
                </div>
                <div className="disc-timer"><span><Clock size={11} /> Duração</span><b className="mono">{mmss(seconds)}</b></div>
              </div>

              {pula > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: "color-mix(in srgb,var(--am) 14%,transparent)", border: "1px solid color-mix(in srgb,var(--am) 32%,transparent)", borderRadius: 12, padding: "8px 12px", margin: "0 0 10px", fontSize: 13 }}>
                  <span>⏭️ Pula pro próximo em <b>{pula}s</b> se ninguém atender.</span>
                  <button className="disc-cta" style={{ marginLeft: "auto", padding: "8px 14px" }} onClick={segurar}><Check size={15} /> Atendeu — ficar</button>
                </div>
              )}
              <div className="disc-wavebox">
                <div className="disc-waverow"><span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Activity size={13} style={{ color: "var(--em)" }} /> Áudio ao vivo</span><span className="live"><span className="disc-dot" /> {muted ? "Microfone mudo" : "Microfone transmitindo"}</span></div>
                <div className="disc-wave" ref={waveRef}>{Array.from({ length: 32 }).map((_, i) => <i key={i} style={{ height: 6 }} />)}</div>
              </div>

              {atual && (
                <div className="disc-ficha">
                  <div className="disc-fcard"><span>Região</span><b>{atual.regiao_interesse || (atual as any).regiao || "—"}</b></div>
                  <div className="disc-fcard"><span>Renda familiar</span><b className="em">{fmtRenda((atual as any).renda_declarada)}</b></div>
                  <div className="disc-fcard"><span>Vínculo</span><b>{(atual as any).tipo_trabalho || "—"}</b></div>
                  <div className="disc-fcard"><span>Veio de</span><b className="cy">{(atual as any).campanha_nome || "MCMV"}</b></div>
                </div>
              )}
              {!atual && poolAtual && (
                <div className="disc-ficha" style={{ gridTemplateColumns: "repeat(2,1fr)" }}>
                  <div className="disc-fcard"><span>Região</span><b>{poolAtual.regiao || "—"}</b></div>
                  <div className="disc-fcard"><span>Origem</span><b className="cy">Lista da equipe</b></div>
                </div>
              )}

              <div className="disc-ctrls" style={{ marginTop: "auto", paddingTop: 8 }}>
                <button className={"disc-cbtn" + (muted ? " on" : "")} onClick={toggleMute} title="Atalho: M">{muted ? <MicOff size={20} /> : <Mic size={20} />}<span>[M] Mudo</span></button>
                <button className="disc-hang" onClick={desligar}><PhoneOff size={20} /> Desligar <kbd style={{ fontSize: 10, opacity: .7 }}>[Espaço]</kbd></button>
                <button className="disc-cbtn" onClick={() => { avancandoRef.current = true; desligar(); }} title="Próximo"><SkipForward size={20} /><span>Próximo</span></button>
              </div>
            </div>
          )}

          {/* DESFECHO */}
          {fase === "desfecho" && (
            <div className="disc-stage" style={{ justifyContent: "center", gap: 20 }}>
              <div>
                <span className="disc-badge am">Resultado da ligação</span>
                <h2 className="disc-h2" style={{ marginTop: 10 }}>Como foi com <span style={{ color: "var(--em)" }}>{atual?.name || poolAtual?.nome}</span>?</h2>
                <p className="disc-lead" style={{ marginTop: 6 }}>Falou <b className="mono" style={{ color: "var(--ink)" }}>{mmss(seconds)}</b> · escolha o desfecho ou tecle <b>[1–5]</b>. Depois o Comandra liga o próximo sozinho.</p>
              </div>
              {poolAtual && !atual && (
                <div style={{ width: "100%", maxWidth: 420 }}>
                  <input value={nomeDesfecho} onChange={(e) => setNomeDesfecho(e.target.value)} placeholder="Nome do cliente — confirme ou digite antes de marcar"
                    style={{ width: "100%", border: "1px solid rgba(127,127,127,.35)", borderRadius: 12, background: "transparent", color: "var(--ink)", font: "inherit", fontSize: 15, padding: "12px 14px" }} />
                  <p className="disc-lead" style={{ marginTop: 6, fontSize: 12 }}>Com interesse, o lead vai pro seu <b style={{ color: "var(--ink)" }}>Atender</b> (origem Ligação).</p>
                </div>
              )}
              {passo2 === "ligar_depois" ? (
                <div style={{ width: "100%" }}>
                  <p className="disc-lead" style={{ marginBottom: 10 }}>Quando ligar de novo? Entra na sua fila do dia na hora marcada.</p>
                  <div className="disc-desf">
                    {opcoesRetorno().map((o, i) => <Chip key={o.t} cls="am" k={String(i + 1)} ic={<Clock size={18} />} t={o.t} d={o.d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })} onClick={() => marcar("ligar_depois", { retorno: o.d })} />)}
                  </div>
                  <button className="disc-link" style={{ marginTop: 10 }} onClick={() => setPasso2(null)}>voltar [Esc]</button>
                </div>
              ) : passo2 === "sem_interesse" ? (
                <div style={{ width: "100%" }}>
                  <p className="disc-lead" style={{ marginBottom: 10 }}>Por que não tem interesse? O lead sai da sua fila com esse motivo.</p>
                  <div className="disc-pills" style={{ flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
                    {MOTIVOS.map((m) => <button key={m} className="disc-spill" onClick={() => marcar("sem_interesse", { motivo: m })}>{LOST_REASON_LABEL[m]}</button>)}
                  </div>
                  <button className="disc-link" style={{ marginTop: 10 }} onClick={() => setPasso2(null)}>voltar [Esc]</button>
                </div>
              ) : (
              <div className="disc-desf" style={{ width: "100%" }}>
                <Chip cls="ok" k="1" ic={<CalendarCheck size={18} />} t="Agendou visita 🎉" d="Visita confirmada no plantão" onClick={() => marcar("agendou")} />
                <Chip cls="cy" k="2" ic={<ThumbsUp size={18} />} t="Atendeu com interesse" d="Pediu simulação ou retorno" onClick={() => marcar("interesse")} />
                <Chip cls="am" k="3" ic={<Clock size={18} />} t="Ligar depois" d="Pediu pra retornar mais tarde" onClick={() => escolher("ligar_depois")} />
                <Chip cls="sl" k="4" ic={<Voicemail size={18} />} t="Caixa postal / sem resposta" d="Tocou até cair ou deu ocupado" onClick={() => marcar("caixa")} />
                <Chip cls="rose" k="5" ic={<UserX size={18} />} t="Sem interesse" d="Descartar da esteira" onClick={() => escolher("sem_interesse")} />
                <div className="disc-chip info">
                  <div><div className="tt">Fluxo automático</div><p>Ao marcar, o resultado é salvo e o Comandra liga o próximo sozinho.</p></div>
                  <button className="disc-link" style={{ color: "var(--rose)", textAlign: "left", display: "inline-flex", alignItems: "center", gap: 5 }} onClick={encerrar}><Pause size={14} /> Fazer uma pausa</button>
                </div>
              </div>
              )}
            </div>
          )}

          {/* VITÓRIA */}
          {fase === "vitoria" && (
            <div className="disc-stage">
              <div className="disc-trophy"><Trophy size={46} /></div>
              <div style={{ maxWidth: 400 }}>
                <span className="disc-badge" style={{ background: "color-mix(in srgb,var(--yl) 12%,transparent)", color: "var(--yl)", borderColor: "color-mix(in srgb,var(--yl) 22%,transparent)" }}>Sessão concluída</span>
                <h2 className="disc-h2" style={{ marginTop: 10 }}>Boa, corretor! 🎯</h2>
                <p className="disc-lead" style={{ marginTop: 8 }}>Você falou com todo mundo da fila de hoje. Tudo foi registrado no cliente e no seu placar.</p>
              </div>
              <div className="disc-score">
                <div className="disc-scard"><b>{stats.discadas}</b><span>Discadas</span></div>
                <div className="disc-scard em"><b>{stats.atenderam}</b><span>Atenderam</span></div>
                <div className="disc-scard am"><b>{stats.agendadas}</b><span>Visitas</span></div>
              </div>
              <button className="disc-ghost" onClick={() => { feitos.clear(); setStats({ discadas: 0, atenderam: 0, agendadas: 0, falado: 0 }); setFase("idle"); }}>Voltar ao início</button>
            </div>
          )}

          {/* CARREGAR MAIS (pool esgotado) */}
          {fase === "carregar" && (
            <div className="disc-stage">
              <div className="disc-orb"><div className="halo" style={{ opacity: .15 }} /><div className="core" style={{ color: "var(--am)" }}><AlertCircle size={44} /></div></div>
              <div style={{ maxWidth: 400 }}>
                <span className="disc-badge am">Lista no fim</span>
                <h2 className="disc-h2" style={{ marginTop: 10 }}>Já testou todo mundo da lista</h2>
                <p className="disc-lead" style={{ marginTop: 8 }}>Todos os contatos da lista já foram bem tentados. Peça pro seu gerente carregar mais contatos{fila.length ? ", ou ligue pros seus clientes" : ""}.</p>
              </div>
              <div className="disc-ctrls" style={{ gap: 10 }}>
                {fila.length > 0 && <button className="disc-cta" onClick={() => { setFonte("meus"); setFase("idle"); }}><Play size={18} /> Ligar meus clientes</button>}
                <button className="disc-ghost" onClick={() => setFase("idle")}>Voltar</button>
              </div>
            </div>
          )}

          {/* footer progresso */}
          {fase !== "idle" && fase !== "carregar" && (
            <div className="disc-foot">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><span className="disc-dot" /> {fonte === "pool" ? "Ligadas" : "Progresso"}: <b className="mono" style={{ color: "var(--ink)" }}>{fonte === "meus" ? `${stats.discadas} / ${fila.length}` : stats.discadas}</b></span>
              <div className="disc-prog"><i style={{ width: `${Math.min(100, Math.round((stats.discadas / total) * 100))}%` }} /></div>
              <span className="mono">Falado: <b style={{ color: "var(--ink)" }}>{mmss(stats.falado + (fase === "conectado" ? seconds : 0))}</b></span>
            </div>
          )}
        </div>

        {/* ===== LATERAL (copilot + notas) — nunca a fila de nomes ===== */}
        <div className="disc-side">
          <Copilot lead={atual || (poolAtual ? ({ name: poolAtual.nome, regiao_interesse: poolAtual.regiao } as any) : null)} brokerNome={brokerNome} uid={uid} />

          <div className="disc-glass disc-card">
            <div className="ch"><span className="ct" style={{ color: "var(--cy)" }}><span className="ci" style={{ background: "color-mix(in srgb,var(--cy) 14%,transparent)", color: "var(--cy)" }}><Pencil size={14} /></span> Anotações da ligação</span></div>
            <div className="disc-tags">{TAGS.map((t) => <button key={t} className={"disc-tag" + (tags.includes(t) ? " on" : "")} onClick={() => toggleTag(t)} disabled={fase !== "conectado"}>+ {t}</button>)}</div>
            <textarea className="disc-ta" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Escreva o que combinou — vira nota no cliente ao marcar o desfecho." disabled={fase !== "conectado"} />
          </div>
        </div>
      </div>
    </>
  );
}

const primeiroNome = (n?: string | null) => (n || "").trim().split(/\s+/)[0] || "";
const MODELOS = [
  { id: "noticia", nome: "Notícia boa", tpl: "{nome}? Aqui é o {corretor}. Vou ser rápido porque é boa notícia: pela sua renda você já tem subsídio do governo reservado pra sair do aluguel — e a faixa pode mudar mês que vem. Separei umas opções {regiao}. Me dá 2 minutos?" },
  { id: "provoca", nome: "Provocação", tpl: "{nome}, pergunta rápida e meio estranha: se a parcela do seu apê ficasse quase igual ao aluguel que você paga hoje, você iria ver no sábado? Porque foi isso que eu achei pra você {empreendimento}." },
  { id: "direto", nome: "Direto 30s", tpl: "Oi {nome}, não é telemarketing não — vi que você pediu uma simulação {empreendimento}. Tenho 30 segundos: você quer sair do aluguel ainda esse ano, ou tá só pesquisando?" },
];
const TIPS_SCRIPT: [string, string][] = [
  ["Nome + motivo real", "cite \"você simulou X\" ou a região — mata o \"é telemarketing\""],
  ["Quebre o padrão na 1ª frase", "\"boa notícia\", \"pergunta estranha\", \"não é telemarketing\""],
  ["Novidade, não \"tem interesse?\"", "\"você tem subsídio esperando\" bate mais que \"quer um apê?\""],
  ["Peça micro-compromisso", "\"me dá 30 segundos\" / \"responde só uma coisa\""],
  ["O sim que você quer é a VISITA", "\"topa ver no sábado?\" — nunca \"quer comprar?\""],
];
function montar(tpl: string, lead?: Lead | null, brokerNome?: string | null) {
  const regiao = lead?.regiao_interesse || (lead as any)?.regiao;
  const emp = (lead as any)?.campanha_nome;
  return tpl
    .replace(/{nome}/g, primeiroNome(lead?.name) || "cliente")
    .replace(/{corretor}/g, primeiroNome(brokerNome) || "seu corretor")
    .replace(/{regiao}/g, regiao ? "em " + regiao : "na sua região")
    .replace(/{empreendimento}/g, emp ? "no " + emp : "no nosso lançamento")
    .replace(/{renda}/g, fmtRenda((lead as any)?.renda_declarada));
}

function Copilot({ lead, brokerNome, uid }: { lead?: Lead | null; brokerNome?: string | null; uid: string }) {
  const [sel, setSel] = useState("noticia");
  const [editando, setEditando] = useState(false);
  const [meu, setMeu] = useState<string>(() => { try { return localStorage.getItem("disc_meu_script_" + uid) || ""; } catch { return ""; } });
  const [rascunho, setRascunho] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);

  const modelos = [...MODELOS, ...(meu ? [{ id: "meu", nome: "Meu script", tpl: meu }] : [])];
  const tpl = modelos.find((m) => m.id === sel)?.tpl || MODELOS[0].tpl;
  const texto = montar(tpl, lead, brokerNome);

  function copiar() { navigator.clipboard?.writeText(texto).then(() => toast.success("Script copiado ✅")).catch(() => {}); }
  function abrirEditor() { setRascunho(meu || MODELOS[0].tpl); setEditando(true); }
  function inserir(ph: string) {
    const ta = taRef.current;
    if (!ta) { setRascunho((r) => r + ph); return; }
    const s = ta.selectionStart ?? rascunho.length, e = ta.selectionEnd ?? s;
    setRascunho(rascunho.slice(0, s) + ph + rascunho.slice(e));
    setTimeout(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = s + ph.length; }, 0);
  }
  function salvar() { const v = rascunho.trim(); try { localStorage.setItem("disc_meu_script_" + uid, v); } catch {} setMeu(v); setSel(v ? "meu" : "noticia"); setEditando(false); toast.success("Seu script foi salvo 💪"); }

  return (
    <div className="disc-glass disc-card disc-copilot">
      <div className="ch">
        <span className="ct"><span className="ci"><Sparkles size={14} /></span> Copilot de abordagem</span>
        <button className="disc-spill" onClick={editando ? () => setEditando(false) : abrirEditor}><Pencil size={11} /> {editando ? "voltar" : meu ? "meu script" : "criar o meu"}</button>
      </div>

      {editando ? (
        <>
          <div className="disc-block">
            <div className="bl"><Target size={12} /> Receita do script matador</div>
            <ul className="disc-tips">{TIPS_SCRIPT.map(([a, b]) => <li key={a}><Check size={13} style={{ color: "var(--em)", flexShrink: 0, marginTop: 1 }} /><span><b>{a}:</b> {b}</span></li>)}</ul>
          </div>
          <div className="disc-chips2">{["{nome}", "{regiao}", "{renda}", "{empreendimento}"].map((p) => <button key={p} className="disc-ph" onClick={() => inserir(p)}>{p}</button>)}</div>
          <textarea ref={taRef} className="disc-ta" value={rascunho} onChange={(e) => setRascunho(e.target.value)} placeholder="Escreva sua abertura do seu jeito. Use os chips acima — o sistema troca nome / região / renda / empreendimento pelos dados do cliente." />
          <div className="disc-mini"><button className="cancel" onClick={() => setEditando(false)}>Cancelar</button><button className="save" onClick={salvar} disabled={rascunho.trim().length < 10}>Salvar meu script</button></div>
        </>
      ) : (
        <>
          <div className="disc-pills">{modelos.map((m) => <button key={m.id} className={"disc-spill" + (sel === m.id ? " on" : "")} onClick={() => setSel(m.id)}>{m.nome}</button>)}</div>
          <div className="disc-script"><div className="lbl"><Target size={12} /> Abertura — leia no tom de conversa</div><p className="disc-scripttxt">"{texto}"</p></div>
          <div className="disc-copyrow"><button className="disc-copy" onClick={copiar}><Copy size={13} /> Copiar</button></div>
          <div className="disc-block"><div className="bl"><CalendarCheck size={12} /> Gatilho de visita</div><p>"Tô no decorado sábado às 10h ou 15h — qual fica melhor pra você e sua família verem de perto?"</p></div>
          <div className="disc-block"><div className="bl"><AlertCircle size={12} /> Se travar na entrada</div><p>"Entendo — por isso a maioria usa o FGTS como entrada. Você tem conta com FGTS?" (abre a conversa, não fecha)</p></div>
        </>
      )}
    </div>
  );
}

function Metric({ ic, lbl, val, cls = "" }: { ic: ReactNode; lbl: string; val: ReactNode; cls?: string }) {
  return <div className="disc-glass disc-metric"><div className={"mi " + cls}>{ic}</div><div className="ml"><span>{lbl}</span><b>{val}</b></div></div>;
}
function Chip({ cls, k, ic, t, d, onClick }: { cls: string; k: string; ic: ReactNode; t: string; d: string; onClick: () => void }) {
  return <button className={"disc-chip " + cls} onClick={onClick}><div className="ch"><span className="ic">{ic}</span><kbd>[{k}]</kbd></div><div className="tt">{t}</div><div className="ds">{d}</div></button>;
}
