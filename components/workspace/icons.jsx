// Line icons for the workspace screens, 24-unit grid, drawn with the text color.
const icon = (paths) =>
  function Icon({ size = 16, ...props }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...props}
      >
        {paths}
      </svg>
    );
  };

export const SidebarIcon = icon(<path d="M4 5h16v14H4zM9.5 5v14" />);
export const Globe = icon(
  <path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17" />,
);
export const UpDown = icon(<path d="m8 9 4-4 4 4M8 15l4 4 4-4" />);
export const Write = icon(<path d="M19 12.5V19H5V5h6.5M10 14l.6-2.9L18 3.7l2.3 2.3-7.4 7.4z" />);
export const ChevronRight = icon(<path d="m9 6 6 6-6 6" />);
export const ChevronLeft = icon(<path d="m15 6-6 6 6 6" />);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Dots = icon(
  <>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </>,
);
export const Search = icon(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </>,
);
export const Star = ({ filled, ...props }) => {
  const Shape = StarShape;
  return <Shape fill={filled ? 'currentColor' : 'none'} {...props} />;
};
const StarShape = icon(
  <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />,
);
export const Trash = icon(<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5" />);
export const History = icon(<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.4l3 1.8" />);
export const Page = icon(<path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12h5M10 15.5h5" />);
export const Copy = icon(
  <>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
    <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
  </>,
);
export const Move = icon(
  <path d="M4 7.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18V8.5A1.5 1.5 0 0 0 18.5 7H12l-2-2.5H5.5A1.5 1.5 0 0 0 4 6zM9.5 13.5h5M12.5 11l2.5 2.5-2.5 2.5" />,
);
export const LinkIcon = icon(
  <path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
);
export const Download = icon(<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14" />);
export const Wide = icon(<path d="M3.5 12h17M7 8.5 3.5 12 7 15.5M17 8.5l3.5 3.5-3.5 3.5" />);
export const Check = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const Close = icon(<path d="M6 6l12 12M18 6 6 18" />);
export const Sparkle = icon(
  <path d="M12 4c.6 4.6 2.8 7 7.5 8-4.7 1-6.9 3.4-7.5 8-.6-4.6-2.8-7-7.5-8C9.2 11 11.4 8.6 12 4z" />,
);
export const Table = icon(
  <>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <path d="M3.5 10h17M9.5 10v9" />
  </>,
);
export const Chart = icon(<path d="M4 19.5h16M7 16v-5M12 16V6M17 16V8.5" />);
export const Gauge = icon(
  <path d="M4 18.5a8.5 8.5 0 1 1 16 0M12 14.5 15.5 10M12 6.5V8M5.8 13H7.3M16.7 13h1.5" />,
);
export const Text = icon(<path d="M5 7V5h14v2M12 5v14M9.5 19h5" />);
export const Heading = icon(<path d="M6 5v14M18 5v14M6 12h12" />);
export const List = icon(<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />);
export const ListNumbers = icon(
  <path d="M10 6.5h10M10 12h10M10 17.5h10M4 5l1.5-.7v4M4 11.2c1.5-1 2.6.3 1.6 1.3L4 14.2h2.2M4 16.7h2l-1 1.2c1.3 0 1.3 1.9-.2 1.9-.4 0-.7-.1-.9-.3" />,
);
export const ListCheck = icon(
  <path d="M11 6.5h9M11 12h9M11 17.5h9M3.8 6.5 5 7.7l2.2-2.4M3.8 12 5 13.2l2.2-2.4M3.8 17.5 5 18.7l2.2-2.4" />,
);
export const Quote = icon(<path d="M5 6v12M9.5 8h10M9.5 12h10M9.5 16h6" />);
export const Code = icon(<path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5" />);
export const Divider = icon(<path d="M4 12h16" />);
export const Picture = icon(
  <>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <circle cx="8.7" cy="9.8" r="1.4" />
    <path d="m4 17 4.8-4.2 3.2 2.7 3.7-3.5L20.5 16" />
  </>,
);
export const FileUp = icon(<path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M12.5 17v-5M10.3 13.8l2.2-2 2.2 2" />);
export const Plug = icon(<path d="M9 3.5V8M15 3.5V8M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v3.5" />);
export const Refresh = icon(<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4L19.5 9M19.5 4.5V9H15" />);
export const Pencil = icon(
  <path d="m5 19 .9-3.9L16.3 4.7a1.5 1.5 0 0 1 2.1 0l.9.9a1.5 1.5 0 0 1 0 2.1L8.9 18.1zM14.5 6.5l3 3" />,
);
