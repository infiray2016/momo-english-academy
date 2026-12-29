import { createContext, useContext } from "react";

/** 수업 화면에서 나가는 두 길. 어느 쪽도 수업을 닫지 않는다. session.resume_hours 안에 돌아오면 이어진다. */
export type Leave = { home: () => void; lessons: () => void };
/** 화면 전체에 한 번 정해 둔다(app.tsx). */
export const LeaveContext = createContext<Leave>({
  home: () => undefined,
  lessons: () => undefined,
});
export const useLeave = () => useContext(LeaveContext);
