import { requireAccess } from "@/server/access/guard";
import { requireParent } from "@/server/parent/session";
import { ParentTabView } from "../tabs";

export default async function ParentProgressPage() {
  await requireAccess();
  await requireParent();
  return <ParentTabView tab="progress" />;
}
