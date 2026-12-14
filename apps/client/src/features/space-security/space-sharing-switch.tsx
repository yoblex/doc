import { Group, Switch, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useAtom } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { ISpace } from "@/features/space/types/space.types.ts";
import { useUpdateSpaceMutation } from "@/features/space/queries/space-query.ts";
import { SPACE_SECURITY_TEXT as TEXT } from "./space-security-text.ts";

// Publishing pages of this space by link. Turning it off deletes the links
// already made, so that step asks first.
export default function SpaceSharingSwitch({ space }: { space: ISpace }) {
  const [workspace] = useAtom(workspaceAtom);
  const updateSpace = useUpdateSpaceMutation();
  const offEverywhere = workspace?.settings?.sharing?.disabled === true;
  const forbidden = space?.settings?.sharing?.disabled === true;

  const apply = (disablePublicSharing: boolean) =>
    updateSpace.mutate({ spaceId: space.id, disablePublicSharing });

  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const forbid = event.currentTarget.checked;
    if (!forbid) {
      apply(false);
      return;
    }
    modals.openConfirmModal({
      title: TEXT.sharingConfirmTitle,
      children: <Text size="sm">{TEXT.sharingConfirmText}</Text>,
      centered: true,
      labels: { confirm: TEXT.sharingConfirm, cancel: TEXT.cancel },
      confirmProps: { color: "red" },
      onConfirm: () => apply(true),
    });
  };

  return (
    <Group justify="space-between" wrap="nowrap" gap="xl">
      <div>
        <Text size="md">{TEXT.sharing}</Text>
        <Text size="sm" c="dimmed">
          {offEverywhere ? TEXT.sharingOffEverywhere : TEXT.sharingHint}
        </Text>
      </div>
      <Switch
        checked={offEverywhere || forbidden}
        disabled={offEverywhere || updateSpace.isPending}
        onChange={onChange}
        aria-label={TEXT.sharing}
      />
    </Group>
  );
}
