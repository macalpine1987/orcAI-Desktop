import type { ProjectFocus } from "../../api/projects";

/** Sidebar predict mark, filled for the wizard focus card. */
function Magnifier() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <circle cx="10.5" cy="10.5" r="6" fill="#14585a" stroke="#7dffa3" strokeWidth="2.2" />
      <circle cx="8.4" cy="8.5" r="1.7" fill="#d9fff0" />
      <path
        fill="none"
        stroke="#4fd2ff"
        strokeWidth="2.5"
        strokeLinecap="round"
        d="m15.1 15.1 5.3 5.3"
      />
    </svg>
  );
}

/** Sidebar training (pipeline) mark, filled for the wizard focus card. */
function Layers() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path fill="#a56b45" d="M6 12.5V16a6 3 0 0 0 12 0v-3.5Z" />
      <path
        fill="#8eb6ff"
        d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"
      />
      <path fill="none" stroke="#e8d7c6" strokeWidth="2" strokeLinecap="round" d="M22 10v6" />
    </svg>
  );
}

/** Compact focus mark: sidebar glyph on a colored tile, beside the command line. */
export function ProjectFocusGlyph({ focus }: { focus: ProjectFocus }) {
  if (focus === "full") {
    return (
      <span className="ps-focus-glyph" aria-hidden>
        <span className="ps-focus-tile ps-focus-tile-search">
          <Magnifier />
        </span>
        <span className="ps-focus-plus">+</span>
        <span className="ps-focus-tile ps-focus-tile-train">
          <Layers />
        </span>
      </span>
    );
  }
  const train = focus === "training";
  return (
    <span className="ps-focus-glyph" aria-hidden>
      <span className={train ? "ps-focus-tile ps-focus-tile-train" : "ps-focus-tile ps-focus-tile-search"}>
        {train ? <Layers /> : <Magnifier />}
      </span>
    </span>
  );
}
