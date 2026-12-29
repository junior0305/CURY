// Vendas do MÊS que geraram boleto (sinal ou autônomo) e estão atrasadas no Junix.
// Regra do Junior (29/12): só vendas do mês corrente; atraso de meses anteriores não entra.
// Fonte: RPC vendas_boletos_mes (já recortada pela hierarquia de quem pede). O sino avisa sozinho
// gerente + super + diretor (função boletos_avisar, pg_cron); aqui é para ver e cobrar.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/AuthProvider";
import { enviarPeloMeuChip } from "@/hooks/useCobrarPessoa";
import { toast } from "sonner";
import "@/styles/boletos.css";

type Linha = {
  oc: string; venda: string; empreendimento: string; unidade: string; fase: string;
  gerente_id: string | null; gerente_nome: string | null; gerente_junix: string | null;
  broker_id: string | null; corretor_nome: string | null; corretor_junix: string | null; qtd: number;
  sinal_status: string | null; sinal_valor: number; autonomo_status: string | null; autonomo_valor: number;
  situacao: "atrasado" | "em_dia" | "sem_boleto"; atrasado: number; atualizado_em: string;
};

const rs = (n: number) => "R$ " + Math.round(n || 0).toLocaleString("pt-BR");
const titulo = (s?: string | null) => (s || "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const dia = (s: string) => s.slice(8, 10) + "/" + s.slice(5, 7);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const corretor = (l: Linha) => l.corretor_nome || titulo(l.corretor_junix) || "corretor";
const gerente = (l: Linha) => l.gerente_nome || titulo(l.gerente_junix) || "Sem gerente";
const quais = (l: Linha) => [
  l.sinal_status === "Inadimplente" ? `sinal ${rs(l.sinal_valor)}` : null,
  l.autonomo_status === "Inadimplente" ? `autônomo ${rs(l.autonomo_valor)}` : null,
].filter(Boolean).join(" + ");
const fase = (f: string) => /pend/i.test(f) ? "com pendência" : /escritur/i.test(f) ? "escriturada" : /confirm/i.test(f) ? "confirmada" : titulo(f);

type Envio = { paraId: string; paraNome: string; texto: string } | null;

export default function BoletosAtrasados({ como }: { como?: string | null }) {
  const { role, session } = useAuth() as any;
  const eu = session?.user?.id as string | undefined;
  const [envio, setEnvio] = useState<Envio>(null);
  const [enviando, setEnviando] = useState(false);
  const [aberto, setAberto] = useState(true);

  const { data = [], isLoading } = useQuery({
    queryKey: ["vendas-boletos-mes", como ?? null],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("vendas_boletos_mes", { p_como: como ?? null });
      if (error) return [] as Linha[];   // banco sem a função/sem Junix: o quadro some
      return (data ?? []) as Linha[];
    },
  });

  const r = useMemo(() => {
    // venda dividida entre 2 corretores vem em 2 linhas com a mesma OC/unidade: conta uma vez no total
    const uma = new Map<string, Linha>();
    for (const l of data) { const k = `${l.oc}|${l.unidade}`; if (!uma.has(k)) uma.set(k, l); }
    const vendas = [...uma.values()];
    const atras = vendas.filter((l) => l.situacao === "atrasado");
    const grupos = new Map<string, { nome: string; id: string | null; linhas: Linha[]; total: number }>();
    for (const l of data.filter((x) => x.situacao === "atrasado")) {
      const k = l.gerente_id || gerente(l);
      const g = grupos.get(k) ?? { nome: gerente(l), id: l.gerente_id, linhas: [], total: 0 };
      g.linhas.push(l); g.total += l.atrasado; grupos.set(k, g);
    }
    return {
      geraram: vendas.filter((l) => l.situacao !== "sem_boleto").length,
      emDia: vendas.filter((l) => l.situacao === "em_dia").length,
      semBoleto: vendas.filter((l) => l.situacao === "sem_boleto").length,
      nAtras: atras.length, total: atras.reduce((s, l) => s + l.atrasado, 0),
      grupos: [...grupos.values()].sort((a, b) => b.total - a.total),
      atualizado: data[0]?.atualizado_em,
    };
  }, [data]);

  if (isLoading || !data.length) return null;
  const mes = MESES[new Date().getMonth()];
  const souGerente = role === "MANAGER";

  const textoGerente = (g: { nome: string; linhas: Linha[]; total: number }) =>
    `Oi ${g.nome}! Vendas de ${mes} da sua equipe com boleto atrasado no Junix:\n` +
    g.linhas.map((l) => `• ${corretor(l)} · ${titulo(l.empreendimento)} ${l.unidade} (OC ${l.oc}): ${quais(l)}`).join("\n") +
    `\nTotal: ${rs(g.total)}. Consegue cobrar com os clientes hoje e me retornar?`;
  const textoCorretor = (l: Linha) =>
    `Oi ${corretor(l)}! A venda ${titulo(l.empreendimento)} ${l.unidade} (OC ${l.oc}) está com boleto atrasado: ${quais(l)}. ` +
    `Fala com o cliente hoje e me avisa quando ele pagar?`;

  const enviar = async () => {
    if (!envio) return;
    setEnviando(true);
    const ok = await enviarPeloMeuChip({ paraId: envio.paraId, rotulo: envio.paraNome, mensagem: envio.texto, motivo: "boleto_atrasado", registrar: true });
    setEnviando(false);
    if (ok) setEnvio(null);
  };

  return (
    <section className="bol">
      <header className="bol-topo" onClick={() => setAberto((v) => !v)}>
        <div>
          <h3>Vendas de {mes} com boleto atrasado</h3>
          <p>
            {r.nAtras
              ? <><b>{r.nAtras}</b> de {r.geraram} vendas que geraram boleto · <b className="bol-red">{rs(r.total)}</b> em atraso</>
              : <>Nenhuma venda do mês com boleto atrasado · {r.geraram} geraram boleto</>}
            {" · "}{r.emDia} em dia{r.semBoleto ? ` · ${r.semBoleto} sem boleto gerado` : ""}
            {r.atualizado ? ` · Junix às ${new Date(r.atualizado).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
          </p>
        </div>
        {r.nAtras ? <span className="bol-seta">{aberto ? "▾" : "▸"}</span> : null}
      </header>

      {aberto && r.grupos.map((g) => (
        <div key={g.nome} className="bol-grupo">
          <div className="bol-gtopo">
            <b>Equipe {g.nome}</b><span className="bol-red">{rs(g.total)}</span>
            {g.id && g.id !== eu && !souGerente ? (
              <button className="bol-btn" onClick={() => setEnvio({ paraId: g.id!, paraNome: g.nome, texto: textoGerente(g) })}>Avisar {g.nome}</button>
            ) : null}
          </div>
          {g.linhas.map((l) => (
            <div key={`${l.oc}-${l.unidade}-${l.broker_id ?? l.corretor_junix}`} className="bol-linha">
              <div className="bol-quem"><b>{corretor(l)}</b><span>{titulo(l.empreendimento)} {l.unidade} · OC {l.oc} · venda {dia(l.venda)} · {fase(l.fase)}</span></div>
              <div className="bol-quanto">{quais(l)}</div>
              {souGerente && l.broker_id ? (
                <button className="bol-btn" onClick={() => setEnvio({ paraId: l.broker_id!, paraNome: corretor(l), texto: textoCorretor(l) })}>Cobrar {corretor(l)}</button>
              ) : <span />}
            </div>
          ))}
        </div>
      ))}

      {envio ? (
        <div className="bol-envio">
          <div className="bol-etit">Mensagem para {envio.paraNome} <small>(sai pelo seu WhatsApp)</small></div>
          <textarea value={envio.texto} onChange={(e) => setEnvio({ ...envio, texto: e.target.value })} rows={Math.min(10, envio.texto.split("\n").length + 1)} />
          <div className="bol-eacoes">
            <button className="bol-btn bol-prim" disabled={enviando} onClick={enviar}>{enviando ? "Enviando..." : "Enviar"}</button>
            <button className="bol-btn" onClick={() => { navigator.clipboard?.writeText(envio.texto); toast.success("Mensagem copiada"); }}>Copiar</button>
            <button className="bol-btn" onClick={() => setEnvio(null)}>Cancelar</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
