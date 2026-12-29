import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const Sound = () => (
  <Icon>
    <path d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5Z" />
    <path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.6a7.6 7.6 0 0 1 0 10.8" />
  </Icon>
);
export const Home = () => (
  <Icon>
    <path d="M4 11.4 12 4.6l8 6.8M6.4 9.8v9.4h11.2V9.8" />
  </Icon>
);
export const Mic = () => (
  <Icon>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </Icon>
);
export const Ask = () => (
  <Icon>
    <path d="M4 5.5h16v11h-8.5L7 20.2v-3.7H4Z" />
    <path d="M10 9.4c.2-2.2 4-2.1 4 0 0 1.3-2 1.4-2 2.7M12 14.2v.1" />
  </Icon>
);
export const Check = () => (
  <Icon>
    <path d="m5 12.6 4.6 4.6L19.4 7" />
  </Icon>
);
export const Pencil = () => (
  <Icon>
    <path d="m4.5 19.5 1-4.2L16.3 4.5l3.2 3.2L8.7 18.5Z" />
    <path d="m14 6.8 3.2 3.2" />
  </Icon>
);
export const Close = () => (
  <Icon>
    <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
  </Icon>
);
export const Left = () => (
  <Icon>
    <path d="m14.5 6-6 6 6 6" />
  </Icon>
);
export const Right = () => (
  <Icon>
    <path d="m9.5 6 6 6-6 6" />
  </Icon>
);
/** 고른 것의 표시. 맞았다는 체크 표시와 헷갈리지 않게 동그라미로 둔다. */
export const Dot = () => (
  <Icon>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
  </Icon>
);
export const Down = () => (
  <Icon>
    <path d="m6 9.5 6 6 6-6" />
  </Icon>
);
export const Papers = () => (
  <Icon>
    <path d="M8 3.8h11v13.4H8Z" />
    <path d="M5 7.2v13h10.6" />
  </Icon>
);
export const Bulb = () => (
  <Icon>
    <path d="M9 17.2h6M10 20.4h4M8.8 14.4a5.8 5.8 0 1 1 6.4 0c-.4.5-.6 1-.6 1.6H9.4c0-.6-.2-1.1-.6-1.6Z" />
  </Icon>
);
export const Book = () => (
  <Icon>
    <path d="M12 6.6C9.8 5 7 4.6 3.8 4.9v13.2c3.2-.3 6 .1 8.2 1.7 2.2-1.6 5-2 8.2-1.7V4.9C17 4.6 14.2 5 12 6.6Z" />
    <path d="M12 6.6v13.2" />
  </Icon>
);
export const Retry = () => (
  <Icon>
    <path d="M19 12a7 7 0 1 1-2.2-5.1" />
    <path d="M19.3 3.8v4.2h-4.2" />
  </Icon>
);
export const Stop = () => (
  <Icon>
    <rect x="7" y="7" width="10" height="10" rx="1.5" />
  </Icon>
);
export const Back = () => (
  <Icon>
    <path d="M9 6 4.5 10.5 9 15" />
    <path d="M5 10.5h9a5 5 0 0 1 0 10h-3" />
  </Icon>
);
export const Keyboard = () => (
  <Icon>
    <rect x="3" y="6.5" width="18" height="11.5" rx="2" />
    <path d="M6.5 10h.1M10 10h.1M13.7 10h.1M17.3 10h.1M8 14.4h8" />
  </Icon>
);
export const MicOff = () => (
  <Icon>
    <path d="M9 9.5V6a3 3 0 0 1 6 0v5M15 13.6A3 3 0 0 1 9 12" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 10.6 5M18.5 11.5c0 .8-.1 1.5-.4 2.2M12 18v3M4.5 4.5l15 15" />
  </Icon>
);
