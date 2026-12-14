import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Group, Table, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import SettingsTitle from "@/components/settings/settings-title.tsx";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import useUserRole from "@/hooks/use-user-role.tsx";
import CreateApiKeyModal from "../components/create-api-key-modal";
import { useApiKeysQuery, useRevokeApiKeyMutation } from "../api-key-query";
import { ApiKey } from "../api-key-service";
import { API_KEY_TEXT as T } from "../api-key-messages";

function day(value: string | null): string {
  return value ? new Date(value).toLocaleDateString("ru-RU") : "-";
}

function isExpired(key: ApiKey): boolean {
  return !key.expiresAt || new Date(key.expiresAt).getTime() <= Date.now();
}

export default function ApiKeys() {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const { data: keys } = useApiKeysQuery(isAdmin);
  const revoke = useRevokeApiKeyMutation();
  const [creating, setCreating] = useState(false);

  function askRevoke(key: ApiKey) {
    modals.openConfirmModal({
      title: T.revokeTitle,
      centered: true,
      children: <Text size="sm">{T.revokeText(key.name ?? "")}</Text>,
      labels: { confirm: T.revoke, cancel: T.cancel },
      confirmProps: { color: "red" },
      onConfirm: () => revoke.mutate(key.id),
    });
  }

  return (
    <>
      <DocumentTitle title={t("API keys")} />
      <SettingsTitle title={t("API keys")} />

      {!isAdmin ? (
        <Text>{T.adminsOnly}</Text>
      ) : (
        <>
          <Group justify="space-between" wrap="nowrap" mb="lg">
            <Text size="sm" c="dimmed">
              {T.intro}
            </Text>
            <Button onClick={() => setCreating(true)} style={{ flexShrink: 0 }}>
              {T.create}
            </Button>
          </Group>

          {keys?.length === 0 && <Text>{T.empty}</Text>}

          {keys && keys.length > 0 && (
            <Table.ScrollContainer minWidth={700}>
              <Table verticalSpacing="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{T.name}</Table.Th>
                    <Table.Th>{T.scope}</Table.Th>
                    <Table.Th>{T.author}</Table.Th>
                    <Table.Th>{T.created}</Table.Th>
                    <Table.Th>{T.expires}</Table.Th>
                    <Table.Th>{T.lastUsed}</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {keys.map((key) => (
                    <Table.Tr key={key.id}>
                      <Table.Td>{key.name}</Table.Td>
                      <Table.Td>
                        {key.scopes.includes("write")
                          ? T.scopeWrite
                          : T.scopeRead}
                      </Table.Td>
                      <Table.Td>
                        {key.creator.name ?? key.creator.email}
                      </Table.Td>
                      <Table.Td>{day(key.createdAt)}</Table.Td>
                      <Table.Td>
                        {day(key.expiresAt)}{" "}
                        {isExpired(key) && (
                          <Badge color="red" variant="light">
                            {T.expired}
                          </Badge>
                        )}
                      </Table.Td>
                      <Table.Td>
                        {key.lastUsedAt ? day(key.lastUsedAt) : T.never}
                      </Table.Td>
                      <Table.Td>
                        <Button
                          variant="subtle"
                          color="red"
                          size="xs"
                          onClick={() => askRevoke(key)}
                        >
                          {T.revoke}
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}

          <CreateApiKeyModal
            opened={creating}
            onClose={() => setCreating(false)}
          />
        </>
      )}
    </>
  );
}
