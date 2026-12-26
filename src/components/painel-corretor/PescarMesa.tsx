// Pescar da Mesa (26/12): baralho de um contato por vez. Mesma regra/RPCs do Pescar antigo (usePescar).
// ← passa (some por 7 dias) · → pega (vira cliente e abre a ficha). Só funciona no plantão (trigger no banco).
import { useEffect, useState } from "react";
import { usePescar } from "./Pescar";
import { mascarar } from "./util";

// nome salvo com codificação quebrada (emoji virou "Ô_Ôª…"): não mostrar lixo em letra gigante
const nomeLegivel = (n?: string | null) => {
  const t = (n || "").trim(); if (!t) return null;
  if (/[\u0080-\u009F]/.test(t)) return null;
  const ruim = (t.match(/[ÃÂÔÕ_ª¤¢]/g) || []).length; if (ruim / t.length > 0.25) return null;
  return t;
};
const mesAno = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { month: "short", year: "2-digit", timeZone: "America/Sao_Paulo" }).replace(".", "") : "");

export default function PescarMesa({ userId, onPegou }: { userId: string; onPegou: (leadId: string) => void }) {
  const p = usePescar(userId, onPegou);
  const [saida, setSaida] = useState<"" | "esq" | "dir">("");
  const cheio = p.hoje >= p.limite && p.limite > 0;
  const pct = p.limite ? Math.min(100, (100 * p.hoje) / p.limite) : 0;
  const restam = p.atualReg ? p.atualReg.count : p.total;

  const agir = (lado: "esq" | "dir") => {
    if (!p.atual || p.ocupado || saida) return;
    setSaida(lado);
    setTimeout(() => { setSaida(""); lado === "dir" ? p.pegar() : p.passar(); }, 160);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (cheio) return;
      if (e.key === "ArrowRight") { e.preventDefault(); agir("dir"); }
      if (e.key === "ArrowLeft") { e.preventDefault(); agir("esq"); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }); // eslint-disable-line

  const a = p.atual;
  const voltou = a && (a.tried_before || a.previous_lead_id);
  const dica = a?.notes && /abordagem/i.test(a.notes) ? "Já conversou com a empresa antes e esfriou. Comece diferente: pergunte se ainda procura imóvel." : null;

  return (
    <div className="psc">
      <div className="psc-top">
        <p className="psc-sub">Contatos parados no pote da sua empresa. Quem você pega vira seu cliente e entra na sua fila.</p>
        <div className="psc-dia" aria-label={`Pescou ${p.hoje} de ${p.limite} hoje`}>
          <span>Hoje <b className="num">{p.hoje}</b><i>/{p.limite}</i></span>
          <span className="psc-bar"><i style={{ width: `${pct}%` }} /></span>
        </div>
      </div>

      <div className="psc-regs" role="tablist" aria-label="Região">
        <button type="button" role="tab" aria-selected={p.regiao === ""} className={p.regiao === "" ? "on" : ""} onClick={() => p.setRegiao("")}>Todas <span className="num">{p.total}</span></button>
        {p.regioes.map((r) => <button type="button" role="tab" aria-selected={p.regiao === r.label} key={r.label} className={p.regiao === r.label ? "on" : ""} onClick={() => p.setRegiao(r.label)}>{r.label} <span className="num">{r.count}</span></button>)}
      </div>

      <div className="psc-palco">
        {cheio ? <div className="psc-cartao psc-msg"><b>Você já pescou {p.limite} hoje</b><span>Trabalhe os que pegou. Amanhã o pote abre de novo.</span></div>
          : p.carregando && !a ? <div className="psc-cartao psc-esq" aria-busy="true"><i /><i /><i /></div>
          : !a ? <div className="psc-cartao psc-msg"><b>Acabou {p.atualReg ? `em ${p.atualReg.label}` : "o pote por agora"}</b><span>{p.atualReg ? "Escolha outra região acima." : "Volte mais tarde."}</span></div>
          : <>
            <div className="psc-pilha" aria-hidden="true"><i /><i /></div>
            <div key={a.id} className={`psc-cartao psc-in${saida ? ` sai-${saida}` : ""}`}>
              <div className="psc-l0"><span className="psc-reg">{p.limparRegiao(a.tag)}</span>{a.created_at && <span>no pote desde {mesAno(a.created_at)}</span>}</div>
              <div className={`psc-nome${nomeLegivel(a.name) ? "" : " sem"}`}>{nomeLegivel(a.name) || "Nome ilegível"}</div>
              <div className="psc-fone num">{mascarar(a.phone)}</div>
              <div className="psc-tags">
                {voltou ? <span className="t red">Já foi cliente antes</span> : <span className="t">Nunca foi chamado</span>}
                <span className="t">O número completo aparece quando você chamar</span>
              </div>
              {dica && <p className="psc-dica">{dica}</p>}
              <div className="psc-acoes">
                <button type="button" className="btn" disabled={p.ocupado} onClick={() => agir("esq")}><kbd>←</kbd> Passar</button>
                <button type="button" className="btn pri" disabled={p.ocupado} onClick={() => agir("dir")}>Pegar, é meu <kbd>→</kbd></button>
              </div>
            </div>
          </>}
      </div>
      <p className="psc-rodape"><span className="num">{restam}</span> no pote {p.atualReg ? `em ${p.atualReg.label}` : ""} · quem você passa some por 7 dias · só funciona com você no plantão</p>
    </div>
  );
}
