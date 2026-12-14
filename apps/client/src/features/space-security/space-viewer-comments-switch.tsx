import { Group, Switch, Text } from "@mantine/core";
import { ISpace } from "@/features/space/types/space.types.ts";
import { useUpdateSpaceMutation } from "@/features/space/queries/space-query.ts";
import { SPACE_SECURITY_TEXT as TEXT } from "./space-security-text.ts";

// Comments from members who may only view this space.
export default function SpaceViewerCommentsSwitch({
  space,
}: {
  space: ISpace;
}) {
  const updateSpace = useUpdateSpaceMutation();
  const allowed = space?.settings?.comments?.allowViewerComments === true;

  return (
    <Group justify="space-between" wrap="nowrap" gap="xl">
      <div>
        <Text size="md">{TEXT.comments}</Text>
        <Text size="sm" c="dimmed">
          {TEXT.commentsHint}
        </Text>
      </div>
      <Switch
        checked={allowed}
        disabled={updateSpace.isPending}
        onChange={(event) =>
          updateSpace.mutate({
            spaceId: space.id,
            allowViewerComments: event.currentTarget.checked,
          })
        }
        aria-label={TEXT.comments}
      />
    </Group>
  );
}
