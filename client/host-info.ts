import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { hostInfo } from "../shared/files";

export function useHostInfo() {
  const describe = useRpc(hostInfo);
  return useQuery({
    queryKey: ["material-files", "host"],
    queryFn: () => describe({}),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  }).data;
}
