import { requireAccess } from "@/server/access/guard";
import { requireHomeFamily } from "@/server/family/admin";
import { requireParent } from "@/server/parent/session";
import { ParentTabView } from "../tabs";

export default async function ParentFamilyPage() {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return <ParentTabView tab="family" />;
}
