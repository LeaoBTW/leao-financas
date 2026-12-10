// Formulário de um acerto (a receber ou a pagar): pessoa, descrição, valor, datas e CPF/CNPJ opcional.
import { useState } from "react";
import { View } from "react-native";
import type { Acerto, DadosAcerto, TipoAcerto } from "@/dados/acertos";
import { lerDataHora, lerValor, paraCampoData } from "@/lib/formatar";
import { Aviso, Botao, Campo } from "./ui";

const paraIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const deIso = (iso: string | null) => (iso ? paraCampoData(new Date(`${iso}T12:00:00`)) : "");

export function FormAcerto({
  tipo,
  inicial,
  aoSalvar,
  aoCancelar,
}: {
  tipo: TipoAcerto;
  inicial?: Acerto;
  aoSalvar: (d: DadosAcerto) => Promise<void>;
  aoCancelar: () => void;
}) {
  const [pessoa, setPessoa] = useState(inicial?.pessoa ?? "");
  const [descricao, setDescricao] = useState(inicial?.descricao ?? "");
  const [valor, setValor] = useState(inicial ? String(inicial.valor).replace(".", ",") : "");
  const [data, setData] = useState(inicial ? deIso(inicial.data) : paraCampoData(new Date()));
  const [vencimento, setVencimento] = useState(deIso(inicial?.vencimento ?? null));
  const [documento, setDocumento] = useState(inicial?.documento ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function salvar() {
    setErro(null);
    const v = lerValor(valor);
    const d = lerDataHora(data, "12:00");
    const venc = vencimento.trim() ? lerDataHora(vencimento, "12:00") : null;
    const doc = documento.replace(/\D/g, "");
    if (!pessoa.trim()) return setErro("Informe a pessoa.");
    if (!v) return setErro("Valor inválido.");
    if (!d) return setErro("Data inválida. Use dd/mm/aaaa.");
    if (vencimento.trim() && !venc) return setErro("Data combinada inválida. Use dd/mm/aaaa.");
    if (doc && doc.length !== 11 && doc.length !== 14) return setErro("CPF tem 11 números; CNPJ, 14.");
    setOcupado(true);
    try {
      await aoSalvar({
        tipo,
        pessoa: pessoa.trim(),
        descricao: descricao.trim() || null,
        valor: v,
        data: paraIso(d),
        vencimento: venc ? paraIso(venc) : null,
        documento: doc || null,
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <View>
      <Campo rotulo={tipo === "receber" ? "Quem te deve" : "A quem você deve"} value={pessoa} onChangeText={setPessoa} autoCapitalize="words" placeholder="Ex.: João Silva" />
      <Campo rotulo="Do que é (opcional)" value={descricao} onChangeText={setDescricao} autoCapitalize="sentences" placeholder="Ex.: Pizza de sexta" />
      <Campo rotulo="Valor" value={valor} onChangeText={setValor} mascara="dinheiro" placeholder="Ex.: 50,00" />
      <Campo rotulo="Data" value={data} onChangeText={setData} mascara="data" placeholder="dd/mm/aaaa" />
      <Campo
        rotulo="Combinado para (opcional)"
        value={vencimento}
        onChangeText={setVencimento}
        mascara="data"
        placeholder="dd/mm/aaaa"
        ajuda="Passou dessa data e não foi pago, aparece como atrasado."
      />
      <Campo
        rotulo="CPF ou CNPJ da pessoa (opcional)"
        value={documento}
        onChangeText={setDocumento}
        mascara="documento"
        placeholder="000.000.000-00"
        ajuda="Ajuda o app a reconhecer o Pix dessa pessoa. Sem ele, o app usa o primeiro nome."
      />
      {erro ? <Aviso>{erro}</Aviso> : null}
      <Botao titulo="Salvar" onPress={() => void salvar()} carregando={ocupado} />
      <Botao titulo="Cancelar" tipo="secundario" onPress={aoCancelar} />
    </View>
  );
}
