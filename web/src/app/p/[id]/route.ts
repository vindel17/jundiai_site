import { convitePonto } from "@/lib/pontos/indicacao";
import { NextResponse } from "next/server";
import { rede } from "@/lib/pontos/dados";
import { siteUrl } from "@/lib/config-publica";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { pontos } = await rede("familia");
  if (!pontos.some((p) => p.id === id))
    return NextResponse.redirect(siteUrl() + "/pontos?indisponivel=1");
  const destino = new URL("/comprar", siteUrl());
  destino.searchParams.set("local", id);
  const itens = new URL(req.url).searchParams.get("itens");
  if (itens && itens.length <= 300) destino.searchParams.set("itens", itens);
  const resposta = NextResponse.redirect(destino);
  resposta.cookies.set("uj_parceiro", convitePonto(id), {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 86400,
  });
  resposta.headers.set("Cache-Control", "no-store");
  return resposta;
}
