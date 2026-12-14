import { useState } from "react";
import {
  Alert,
  Button,
  Code,
  CopyButton,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import {
  API_KEY_LIFETIMES,
  ApiKeyLifetime,
  ApiKeyScope,
} from "../api-key-service";
import { useCreateApiKeyMutation } from "../api-key-query";
import { API_KEY_TEXT as T } from "../api-key-messages";

const NAME_MAX_LENGTH = 100;
const DEFAULT_DAYS: ApiKeyLifetime = 90;

interface FormValues {
  name: string;
  scope: ApiKeyScope;
  days: string;
}

// Two steps in one window: the form, then the new key, shown only once.
export default function CreateApiKeyModal({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) {
  const [token, setToken] = useState<string | null>(null);
  const create = useCreateApiKeyMutation();
  const form = useForm<FormValues>({
    initialValues: { name: "", scope: "read", days: String(DEFAULT_DAYS) },
    validate: {
      name: (value) => (value.trim().length > 0 ? null : T.nameRequired),
    },
  });

  // The window empties only once it is gone, so it never flashes the form.
  function clear() {
    setToken(null);
    form.reset();
  }

  async function submit(values: FormValues) {
    const result = await create.mutateAsync({
      name: values.name.trim(),
      scope: values.scope,
      days: Number(values.days) as ApiKeyLifetime,
    });
    setToken(result.token);
  }

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      onExitTransitionEnd={clear}
      title={token ? T.createdTitle : T.create}
      centered
    >
      {token ? (
        <Stack>
          <Alert color="yellow" variant="light">
            {T.copyNow}
          </Alert>
          <Code
            block
            data-testid="api-key-token"
            style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}
          >
            {token}
          </Code>
          <Group justify="flex-end">
            <CopyButton value={token}>
              {({ copied, copy }) => (
                <Button variant="default" onClick={copy}>
                  {copied ? T.copied : T.copy}
                </Button>
              )}
            </CopyButton>
            <Button onClick={onClose}>{T.done}</Button>
          </Group>
        </Stack>
      ) : (
        <form onSubmit={form.onSubmit(submit)}>
          <Stack>
            <TextInput
              label={T.name}
              placeholder={T.namePlaceholder}
              maxLength={NAME_MAX_LENGTH}
              data-autofocus
              {...form.getInputProps("name")}
            />
            <div>
              <Text size="sm" fw={500} mb={4}>
                {T.scope}
              </Text>
              <SegmentedControl
                fullWidth
                data={[
                  { value: "read", label: T.scopeRead },
                  { value: "write", label: T.scopeWrite },
                ]}
                {...form.getInputProps("scope")}
              />
            </div>
            <Select
              label={T.lifetime}
              allowDeselect={false}
              data={API_KEY_LIFETIMES.map((days) => ({
                value: String(days),
                label: T.days[days],
              }))}
              {...form.getInputProps("days")}
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={onClose}>
                {T.cancel}
              </Button>
              <Button type="submit" loading={create.isPending}>
                {T.create}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}
