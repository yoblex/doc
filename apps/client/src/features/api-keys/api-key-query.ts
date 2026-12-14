import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notifications } from "@mantine/notifications";
import {
  createApiKey,
  listApiKeys,
  NewApiKey,
  revokeApiKey,
} from "./api-key-service";
import { API_KEY_TEXT } from "./api-key-messages";

const KEY = ["api-keys"];

function showFailure(err: unknown) {
  const message = (err as { response?: { data?: { message?: string } } })
    ?.response?.data?.message;
  notifications.show({ message: message ?? API_KEY_TEXT.failed, color: "red" });
}

export function useApiKeysQuery(enabled: boolean) {
  return useQuery({ queryKey: KEY, queryFn: listApiKeys, enabled });
}

export function useCreateApiKeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewApiKey) => createApiKey(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onError: showFailure,
  });
}

export function useRevokeApiKeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => revokeApiKey(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onError: showFailure,
  });
}
