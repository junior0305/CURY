/**
 * Qual painel do corretor abre em /dashboard (26/12).
 * Chave em system_settings.painel_corretor_versao: "mesa" = tela nova (MesaCorretor) para todos; qualquer outro
 * valor ou sem chave = painel anterior. Virar a chave volta todo mundo em 1 minuto, sem deploy.
 * O corretor pode escolher a versão anterior pelo link "Versão anterior" (fica gravado no aparelho: pc_versao=antiga).
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import PainelCorretor from "./PainelCorretor";
import MesaCorretor from "./MesaCorretor";

export default function PainelEscolha() {
  const { data: versao, isLoading } = useQuery<string>({
    queryKey: ["painelCorretorVersao"], staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("system_settings").select("value").eq("key", "painel_corretor_versao").maybeSingle();
      const v = data?.value as any;
      return String(typeof v === "string" ? v : v?.versao || "").replace(/"/g, "");
    },
  });
  if (isLoading) return null;
  let antiga = false; try { antiga = localStorage.getItem("pc_versao") === "antiga"; } catch { /* sem storage */ }
  return versao === "mesa" && !antiga ? <MesaCorretor /> : <PainelCorretor />;
}
