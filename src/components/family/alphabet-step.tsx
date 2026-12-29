// 알파벳 화면(3.1 · 4절 첫 실행 행).
import { ChoiceButton } from "@/components/board/board";
import { StepTitle, type TitleRef } from "./step-title";
import { CHILD_STEP_TEXT as TEXT } from "./text";
import type { ChildForm } from "./use-child-form";

export function AlphabetStep({
  form,
  titleRef,
}: {
  form: ChildForm;
  titleRef: TitleRef;
}) {
  return (
    <>
      <StepTitle ref={titleRef}>{TEXT.alphabetTitle}</StepTitle>
      <div className="flex flex-wrap gap-4">
        <ChoiceButton
          selected={form.alphabetUnknown === false}
          onClick={() => form.chooseAlphabet(false)}
        >
          {TEXT.alphabetKnown}
        </ChoiceButton>
        <ChoiceButton
          selected={form.alphabetUnknown === true}
          onClick={() => form.chooseAlphabet(true)}
        >
          {TEXT.alphabetUnknown}
        </ChoiceButton>
      </div>
    </>
  );
}
