import { useState } from "react";
import { router } from "expo-router";
import { useSessao } from "@/contexto/Sessao";
import { Aviso, Botao, Campo, Tela, Titulo } from "@/componentes/ui";

export default function Login() {
  const { entrar, trocarProjeto } = useSessao();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar() {
    setErro(null);
    setOcupado(true);
    try {
      await entrar(email.trim(), senha);
      setSenha("");
      router.replace("/");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tela>
      <Titulo sub="Use o usuário criado em Authentication > Users no seu projeto Supabase.">Entrar</Titulo>
      <Campo rotulo="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" />
      <Campo rotulo="Senha" value={senha} onChangeText={setSenha} secureTextEntry autoComplete="password" />
      {erro ? <Aviso>{erro}</Aviso> : null}
      <Botao titulo="Entrar" onPress={enviar} carregando={ocupado} desativado={!email || !senha} />
      <Botao
        titulo="Usar outro projeto"
        tipo="secundario"
        onPress={async () => {
          await trocarProjeto();
          router.replace("/");
        }}
      />
    </Tela>
  );
}
