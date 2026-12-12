import { supabase } from "@/integrations/supabase/client";
import { Lead, ExclusionReason, LeadStatus, LostReason, TipoTrabalho, LeadTemperature, LeadSource } from "@/types/lead";

const mapLeadFromDB = (l: any): Lead => ({
  id: l.id,
  name: l.name,
  email: l.email,
  phone: l.phone,
  status: l.status,
  brokerId: l.broker_id,
  managerId: l.manager_id,
  tag: l.tag,
  createdAt: l.created_at,
  lastInteractionAt: l.last_interaction_at,
  lastLeadResponseAt: l.last_lead_response_at ?? null,
  lastBrokerWhatsappAt: l.last_broker_whatsapp_at ?? null,
  reguaDesde: l.regua_desde ?? null,
  exclusionReason: l.exclusion_reason as ExclusionReason,
  // Campos MCMV
  rendaDeclarada: l.renda_declarada ?? null,
  tipoTrabalho: (l.tipo_trabalho ?? null) as TipoTrabalho,
  product: l.product ?? null,
  lostReason: (l.lost_reason ?? null) as LostReason,
  visitaConfirmada: l.visita_confirmada ?? null,
  // Ciclo de vida
  contactAttempts:    l.contact_attempts    ?? 0,
  lastAttemptAt:      l.last_attempt_at     ?? null,
  negotiatingSince:   l.negotiating_since   ?? null,
  nextActionDate:     l.next_action_date    ?? null,
  followupStartedAt:  l.followup_started_at ?? null,
  originalBrokerId:   l.original_broker_id  ?? null,
  redistributionCount: l.redistribution_count ?? 0,
  reactivatedAt:      l.reactivated_at      ?? null,
  pauseAutoMessages:  l.pause_auto_messages ?? false,
  leadTemperature:    (l.lead_temperature ?? null) as LeadTemperature,
  temperatureUpdatedAt: l.temperature_updated_at ?? null,
  source:             (l.source ?? null) as LeadSource,
  fbCampaign:         l.fb_campaign ?? null,
  campanhaNome:       l.campanha_nome ?? null,
  regiaoInteresse:    l.regiao_interesse ?? null,
  formRespostas:      l.form_respostas ?? null,
  anaContactedAt:     l.ana_contacted_at ?? null,
  anaQualifiedAt:     l.ana_qualified_at ?? null,
  handoffReason:      l.ana_qualified_at ? 'ana_gold' : (l.ana_contacted_at ? 'ana_cold' : null),
});

// ─── XP por transição de status ───────────────────────────────────────────────
// Só ganha XP quando avança no funil — não ao voltar ou excluir
const XP_BY_STATUS: Partial<Record<LeadStatus, number>> = {
  IN_PROGRESS:      10,   // Primeiro contato feito
  VISIT_SCHEDULED:  30,   // Visita agendada
  VISITA_REALIZADA: 50,   // Lead compareceu ao plantão 🏠
  DOCS_REQUESTED:   80,   // Documentação entregue
  CONCLUDED:        200,  // Venda fechada 🏆
};

// Missões que devem ser avançadas por transição de status
const MISSION_ACTION_BY_STATUS: Partial<Record<LeadStatus, string>> = {
  IN_PROGRESS:      "CONTACT_LEADS",
  VISIT_SCHEDULED:  "SCHEDULE_VISITS",
  VISITA_REALIZADA: "SCHEDULE_VISITS",
  CONCLUDED:        "CLOSE_SALES",
};

// ─── Helper: dar XP + avançar missão (fire-and-forget, nunca bloqueia) ────────
async function applyGamification(
  brokerId: string,
  status: LeadStatus,
  leadId: string,
  leadName: string
) {
  try {
    const xp = XP_BY_STATUS[status];
    const missionAction = MISSION_ACTION_BY_STATUS[status];
    const today = new Date().toISOString().split("T")[0];

    // 1. Dar XP se essa transição de status tiver recompensa
    if (xp) {
      await supabase.rpc("add_xp", {
        p_broker_id: brokerId,
        p_amount: xp,
        p_reason: `STATUS_${status}`,
        p_metadata: { lead_id: leadId, lead_name: leadName },
      });
      console.log(`[XP] +${xp} XP para broker ${brokerId} — ${status}`);
    }

    // 2. Avançar progresso de missão diária correspondente
    if (missionAction) {
      const { data: missions } = await supabase
        .from("daily_missions")
        .select("id, progress, target, completed, mission_templates(xp_reward, prize_type, prize_value, prize_label)")
        .eq("broker_id", brokerId)
        .eq("date", today)
        .eq("completed", false);

      // Filtrar missões cujo action_type bate com a ação atual
      const { data: matchingMissions } = await supabase
        .from("daily_missions")
        .select(`
          id, progress, target, completed,
          mission_templates!inner(xp_reward, prize_type, prize_value, prize_label, action_type)
        `)
        .eq("broker_id", brokerId)
        .eq("date", today)
        .eq("completed", false)
        .eq("mission_templates.action_type", missionAction);

      for (const mission of matchingMissions || []) {
        const newProgress = (mission.progress || 0) + 1;
        const nowComplete = newProgress >= mission.target;
        const template = mission.mission_templates as any;

        await supabase
          .from("daily_missions")
          .update({
            progress: newProgress,
            completed: nowComplete,
            completed_at: nowComplete ? new Date().toISOString() : null,
          })
          .eq("id", mission.id);

        if (nowComplete) {
          // XP de conclusão de missão
          if (template?.xp_reward) {
            await supabase.rpc("add_xp", {
              p_broker_id: brokerId,
              p_amount: template.xp_reward,
              p_reason: "MISSION_COMPLETE",
              p_metadata: { mission_id: mission.id },
            });
          }

          // Criar prize_claim se tiver prêmio real
          if (template?.prize_type && template?.prize_value > 0) {
            await supabase.from("prize_claims").insert({
              broker_id: brokerId,
              mission_id: mission.id,
              prize_type: template.prize_type,
              prize_value: template.prize_value,
              prize_label: template.prize_label || template.prize_type,
              status: "PENDING",
            });
          }

          console.log(`[Missão] Missão concluída para broker ${brokerId} — ${missionAction}`);
        }
      }
    }

    // 3. XP extra e missão de venda ao fechar negócio
    if (status === "CONCLUDED") {
      // Atualizar missão UPDATE_PIPELINE também (fechar uma venda conta como atualizar pipeline)
      const { data: pipelineMissions } = await supabase
        .from("daily_missions")
        .select(`
          id, progress, target,
          mission_templates!inner(xp_reward, prize_type, prize_value, prize_label, action_type)
        `)
        .eq("broker_id", brokerId)
        .eq("date", today)
        .eq("completed", false)
        .eq("mission_templates.action_type", "UPDATE_PIPELINE");

      for (const mission of pipelineMissions || []) {
        const newProgress = (mission.progress || 0) + 1;
        const nowComplete = newProgress >= mission.target;
        const template = mission.mission_templates as any;

        await supabase
          .from("daily_missions")
          .update({
            progress: newProgress,
            completed: nowComplete,
            completed_at: nowComplete ? new Date().toISOString() : null,
          })
          .eq("id", mission.id);

        if (nowComplete && template?.xp_reward) {
          await supabase.rpc("add_xp", {
            p_broker_id: brokerId,
            p_amount: template.xp_reward,
            p_reason: "MISSION_COMPLETE",
            p_metadata: { mission_id: mission.id },
          });
        }
      }
    }
  } catch (err) {
    // Gamificação nunca bloqueia o fluxo principal
    console.error("[Gamificação] Falha silenciosa:", err);
  }
}

// ─── Queries ──────────────────────────────────────────────────────────────────

export const fetchTeamLeads = async (brokerIds: string[]): Promise<Lead[]> => {
  if (!brokerIds.length) return [];
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .in('broker_id', brokerIds)
    .not('status', 'in', '("EXCLUDED")')
    .order('last_interaction_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(mapLeadFromDB);
};

export const fetchUnassignedLeads = async (): Promise<Lead[]> => {
  // ESCONDE quem está ATIVO com a Ana (SDR): contatada há menos de 24h e ainda não
  // entregue a corretor. Esses NÃO são órfãos — a Ana está qualificando. Assim o
  // gerente não "Redistribui" um lead no meio do trabalho da Ana.
  // Continua mostrando: nunca tocado pela Ana (ana_contacted_at null) e os que a Ana
  // tocou há +24h e travaram (precisam de gente de verdade).
  const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .is('broker_id', null)
    .not('status', 'in', '("EXCLUDED","ABANDONED","CONCLUDED")')
    .or(`ana_contacted_at.is.null,ana_contacted_at.lt.${cutoff24h}`)
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) throw error;
  return (data || []).map(mapLeadFromDB);
};

export const fetchLeadsForAdmin = async (): Promise<Lead[]> => {
  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[fetchLeadsForAdmin] Error:", error);
    if ((error as any).code === "PGRST303" || (error as any).message?.includes("JWT")) {
      window.dispatchEvent(new CustomEvent("supabase-auth-error", { detail: error }));
    }
    if ((error as any).code === "42P01") return [];
    throw error;
  }

  return (data || []).map(mapLeadFromDB);
};

export const fetchLeadsForDashboard = async (): Promise<Lead[]> => {
  console.log("[LeadsAPI] Buscando leads para o Dashboard...");

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    console.log("[LeadsAPI] Nenhum usuário logado encontrado.");
    return [];
  }

  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .eq('broker_id', user.id)
    .not("status", "in", '("ABANDONED","EXCLUDED")')
    .order("last_interaction_at", { ascending: true });

  if (error) {
    console.error("[fetchLeadsForDashboard] Error:", error);
    if ((error as any).code === "42P01") return [];
    throw error;
  }

  console.log(`[LeadsAPI] ${data?.length} leads retornados do banco.`);
  return (data || []).map(mapLeadFromDB);
};

export const createManualLead = async (leadData: {
  name: string;
  email: string;
  phone: string;
  tag: string;
  brokerId: string;
  managerId: string | null;
}) => {
  const { data, error } = await supabase
    .from("leads")
    .insert({
      name: leadData.name,
      email: leadData.email,
      phone: leadData.phone,
      tag: leadData.tag,
      broker_id: leadData.brokerId,
      manager_id: leadData.managerId,
      status: "NEW",
      last_interaction_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw error;
  return mapLeadFromDB(data);
};

export const touchLeadInteraction = async (leadId: string) => {
  await supabase
    .from("leads")
    .update({ last_interaction_at: new Date().toISOString() })
    .eq("id", leadId);
};

/**
 * Registra contato ativo do corretor (WhatsApp aberto ou ligação iniciada).
 * Atualiza tanto last_interaction_at quanto last_broker_whatsapp_at para:
 * 1. Zerar o contador "Xh sem interação" na UI
 * 2. Reiniciar o countdown de redistribuição — corretor está em contato
 */
export const registerBrokerContact = async (leadId: string) => {
  const now = new Date().toISOString();
  await supabase
    .from("leads")
    .update({ last_interaction_at: now, last_broker_whatsapp_at: now })
    .eq("id", leadId);
};

export const confirmLeadVisit = async (leadId: string, confirmada: boolean) => {
  await supabase
    .from("leads")
    .update({ visita_confirmada: confirmada, last_interaction_at: new Date().toISOString() })
    .eq("id", leadId);
};

export const updateLeadBroker = async (leadId: string, brokerId: string) => {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("leads")
    .update({
      broker_id: brokerId,
      status: "NEW",
      last_interaction_at: now,
      last_broker_whatsapp_at: null, // Zera contador — lead é novo para este corretor
    })
    .eq("id", leadId);

  if (error) throw error;
};

export const updateLeadStatus = async (
  leadId: string,
  status: LeadStatus,
  exclusionReason: ExclusionReason = null,
  lostReason: LostReason = null,
) => {
  const now = new Date().toISOString();
  const payload: any = {
    status,
    last_interaction_at: now,
    // Qualquer avanço de status pelo corretor conta como "contato" —
    // reseta o contador de "sem contato" no dashboard e no guardian.
    last_broker_whatsapp_at: now,
  };

  if (status === "EXCLUDED") {
    payload.exclusion_reason = exclusionReason;
  }
  if (status === "ABANDONED" && lostReason) {
    payload.lost_reason = lostReason;
  }

  // 1. Buscar dados do lead ANTES de atualizar (precisamos do broker_id e nome)
  const { data: leadBefore } = await supabase
    .from("leads")
    .select("broker_id, name, profiles:broker_id(first_name, phone, evolution_instance)")
    .eq("id", leadId)
    .single();

  // 2. Atualizar status no banco
  const { error } = await supabase
    .from("leads")
    .update(payload)
    .eq("id", leadId);

  if (error) throw error;

  const brokerId = leadBefore?.broker_id;
  const leadName = leadBefore?.name || "";
  const brokerProfile = leadBefore?.profiles as any;

  // 3. Gamificação: XP + missões (fire-and-forget, não bloqueia)
  if (brokerId && XP_BY_STATUS[status]) {
    applyGamification(brokerId, status, leadId, leadName);
  }

  // 4. WhatsApp automático ao fechar venda
  if (status === "CONCLUDED") {
    try {
      if (brokerProfile?.phone) {
        const message = `🚀 Parabéns ${brokerProfile.first_name}! O Superintendente viu sua venda do cliente ${leadName}. Excelente trabalho! Mais uma para a conta!`;

        supabase.functions.invoke("send-whatsapp", {
          body: { phone: brokerProfile.phone, message, instance_name: brokerProfile.evolution_instance || null },
        });

        console.log(`[Auto-Zap] Parabéns enviado para ${brokerProfile.first_name}`);
      }
    } catch (err) {
      console.error("[Auto-Zap] Falha silenciosa:", err);
    }
  }
};

/**
 * Registra uma tentativa de contato (WhatsApp ou ligação).
 * Incrementa contact_attempts e atualiza last_attempt_at.
 * Também atualiza last_broker_whatsapp_at para resetar o timer de redistribuição.
 */
/** Desfaz a última tentativa (botão "Desfazer", até 10 min). */
export const undoContactAttempt = async (leadId: string) => {
  const { data } = await supabase.from("leads").select("contact_attempts").eq("id", leadId).single();
  const n = Math.max(0, ((data as any)?.contact_attempts ?? 0) - 1);
  await supabase.from("leads").update({ contact_attempts: n }).eq("id", leadId);
  return n;
};

/** "Combinado retorno em": guarda a data em next_action_date (null tira). */
export const setLeadReturnDate = async (leadId: string, dateIso: string | null) => {
  const { error } = await supabase.from("leads").update({ next_action_date: dateIso }).eq("id", leadId);
  if (error) throw error;
};

export const registerContactAttempt = async (leadId: string) => {
  const now = new Date().toISOString();
  const { data } = await supabase
    .from("leads")
    .select("contact_attempts")
    .eq("id", leadId)
    .single();
  const newAttempts = ((data as any)?.contact_attempts ?? 0) + 1;
  await supabase
    .from("leads")
    .update({
      contact_attempts:       newAttempts,
      last_attempt_at:        now,
      last_interaction_at:    now,
      last_broker_whatsapp_at: now,
    })
    .eq("id", leadId);
  return newAttempts;
};

/**
 * Move o lead para NEGOTIATING e registra negotiating_since.
 * Deve ser chamado quando o corretor clica em "Estou Negociando".
 */
export const setLeadNegotiating = async (leadId: string) => {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("leads")
    .update({
      status:            "NEGOTIATING",
      negotiating_since: now,
      last_interaction_at: now,
      // o corretor confirmou que o cliente respondeu: mede resposta nos painéis e vira sinal de qualidade pro Facebook
      last_lead_response_at: now,
      // ...e que ELE está na conversa. Sem isto o lead aparecia como "cliente esperando / ninguém voltou" (19/10)
      last_broker_whatsapp_at: now,
    })
    .eq("id", leadId);
  if (error) throw error;
};

/**
 * Liga/desliga a pausa de mensagens automáticas de um lead.
 * Quando pauseAutoMessages=true, nenhum agente envia WhatsApp para esse lead.
 */
export const togglePauseAutoMessages = async (leadId: string, pause: boolean): Promise<void> => {
  const { error } = await supabase
    .from("leads")
    .update({ pause_auto_messages: pause })
    .eq("id", leadId);
  if (error) throw error;
};

/**
 * Move o lead para FOLLOW_UP_AUTO.
 * Chamado quando o corretor clica em "Mover para Follow-up" (após 3+ tentativas).
 */
export const setLeadFollowUpAuto = async (leadId: string) => {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("leads")
    .update({
      status:             "FOLLOW_UP_AUTO",
      followup_started_at: now,
      last_interaction_at: now,
    })
    .eq("id", leadId);
  if (error) throw error;
};