import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Limite diário do Pescar + quantos o corretor já pegou — espelha o claim_cold_contact do banco.
 * - Com system_settings.pescar_limite_dia (planoego): limite = esse valor, contado no dia de
 *   calendário de São Paulo (zera à meia-noite).
 * - Sem a chave (Econ): 50 nas últimas 24h, como o banco do Econ faz.
 */
export function usePescaLimite(userId: string | null | undefined, enabled = true) {
  const { data: cfg } = useQuery<number | null>({
    queryKey: ["pescaLimiteDia"], enabled: enabled && !!userId, staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("system_settings").select("value").eq("key", "pescar_limite_dia").maybeSingle();
      const n = Number((data as any)?.value);
      return Number.isFinite(n) && n > 0 ? n : null;
    },
  });
  const limite = cfg ?? 50;
  const { data: hoje = 0 } = useQuery<number>({
    queryKey: ["pescaHoje", cfg ?? null], enabled: enabled && !!userId && cfg !== undefined, refetchInterval: 20_000,
    queryFn: async () => {
      let since: string;
      if (cfg) {
        // meia-noite de hoje em São Paulo (UTC-3, sem horário de verão)
        const dia = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
        since = new Date(`${dia}T03:00:00Z`).toISOString();
      } else {
        since = new Date(Date.now() - 864e5).toISOString();
      }
      const { count } = await supabase.from("cold_contacts").select("id", { count: "exact", head: true })
        .eq("claimed_by", userId!).gte("claimed_at", since);
      return count || 0;
    },
  });
  return { limite, hoje };
}
