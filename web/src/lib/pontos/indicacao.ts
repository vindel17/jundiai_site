import { createHmac } from "node:crypto";

// Atribuição com validade conferida no servidor, inclusive em cookies reenviados.
export function convitePonto(id: string, expira = Date.now() + 86400000) {
  const chave =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!chave) throw Error("Chave de serviço ausente");
  return (
    expira +
    "." +
    createHmac("sha256", chave)
      .update("parceiro:" + id + ":" + expira)
      .digest("hex")
  );
}
export function veioDoPonto(id: string, valor?: string) {
  const expira = Number(valor?.split(".")[0]);
  return expira > Date.now() && valor === convitePonto(id, expira);
}
