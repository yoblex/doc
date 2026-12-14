import { useAtom } from "jotai";
import { currentPageEditModeAtom } from "@/features/editor/atoms/editor-atoms.ts";
import { PageEditMode } from "@/features/user/types/user.types.ts";

// Edit or read mode of the open page: starts from the user's saved
// preference and is switched for the session from the page header.
export function usePageEditMode() {
  const [editMode, setEditMode] = useAtom(currentPageEditModeAtom);
  const changeEditMode = (mode: PageEditMode) => setEditMode(mode);
  return { editMode, changeEditMode };
}
