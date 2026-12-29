import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useUsuario } from "./auth";
import { enviar, enviarJson, obter } from "./cliente";
import type { components } from "./esquema";

export type MeusItens = components["schemas"]["MeusItens"];
export type Posicao = components["schemas"]["PosicaoResumo"];
export type TotaisPosicoes = components["schemas"]["TotaisPosicoes"];
export type DadosPosicao = components["schemas"]["DadosPosicao"];
export type NovaPosicao = components["schemas"]["NovaPosicao"];

/** Só consulta com alguém logado: sem sessão a API responderia 401 de qualquer jeito. */
export function useMeusItens() {
  const { data: usuario } = useUsuario();
  return useQuery({
    queryKey: ["meus-itens", usuario?.id],
    queryFn: () => obter<MeusItens>("/meus-itens"),
    enabled: Boolean(usuario),
  });
}

function useInvalidar() {
  const consultas = useQueryClient();
  return () => consultas.invalidateQueries({ queryKey: ["meus-itens"] });
}

export function useCriarPosicao() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (nova: NovaPosicao) => enviarJson<Posicao>("/meus-itens", "POST", nova),
    onSuccess: invalidar,
  });
}

export function useEditarPosicao() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: ({ id, dados }: { id: number; dados: DadosPosicao }) => enviarJson<Posicao>(`/meus-itens/${id}`, "PUT", dados),
    onSuccess: invalidar,
  });
}

export function useRemoverPosicao() {
  const invalidar = useInvalidar();
  return useMutation({
    mutationFn: (id: number) => enviar(`/meus-itens/${id}`, "DELETE"),
    onSuccess: invalidar,
  });
}
