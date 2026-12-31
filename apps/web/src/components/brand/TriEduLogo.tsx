import React from "react";

export type TriEduLogoVariant = "color" | "mono" | "dark" | "navy" | "teal" | "slate";

interface TriEduMarkProps {
  size?: number;
  variant?: TriEduLogoVariant;
  className?: string;
  decorative?: boolean;
}

const MARK_COLORS: Record<
  TriEduLogoVariant,
  {
    teacher: string;
    student: string;
    parent: string;
  }
> = {
  color: {
    teacher: "#183B8C",
    student: "#C2592B",
    parent: "#125C52",
  },
  navy: {
    teacher: "#183B8C",
    student: "#C2592B",
    parent: "#125C52",
  },
  teal: {
    teacher: "#125C52",
    student: "#183B8C",
    parent: "#C2592B",
  },
  slate: {
    teacher: "#14171A",
    student: "#183B8C",
    parent: "#125C52",
  },
  mono: {
    teacher: "#111315",
    student: "#111315",
    parent: "#111315",
  },
  dark: {
    teacher: "#FFFFFF",
    student: "#FDBA74",
    parent: "#5EEAD4",
  },
};

/**
 * Tri-Edu Swiss Geometric Triad Mark:
 * Three interlocking folded figures forming a single equilateral triangle:
 * - Top Apex: Teacher (elevated guiding chevron arms)
 * - Bottom-Left: Student (folded inner-rising ribbon)
 * - Bottom-Right: Parent (mirrored supporting ribbon)
 * Negative space at the center forms a clean upward spire.
 */
export function TriEduMark({
  size = 32,
  variant = "color",
  className = "",
  decorative = true,
}: TriEduMarkProps) {
  const c = MARK_COLORS[variant];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Tri-Edu logo: Teacher, Student, and Parent triad"}
    >
      {/* Top Apex — Teacher */}
      <circle cx="50" cy="18" r="4.6" fill={c.teacher} />
      <path
        d="M50 24.8 C46.2 24.8 43.5 27.2 41.4 31.8 L32.5 47.6 A6.8 6.8 0 0 1 38.2 50.6 L47.8 33.8 C48.8 32.1 51.2 32.1 52.2 33.8 L61.8 50.6 A6.8 6.8 0 0 1 67.5 47.6 L58.6 31.8 C56.5 27.2 53.8 24.8 50 24.8 Z"
        fill={c.teacher}
      />

      {/* Bottom-Left — Student */}
      <circle cx="32.5" cy="54.0" r="4.1" fill={c.student} />
      <path
        d="M26.8 57.5 L10.0 86.5 L36.2 86.5 C43.2 86.5 47.4 83.2 49.0 79.2 L49.0 69.2 L38.8 69.2 L49.0 51.5 L49.0 39.5 L28.4 75.5 L43.4 75.5 C41.8 78.2 39.2 79.5 35.6 79.5 L21.8 79.5 L32.2 60.8 A6.8 6.8 0 0 1 26.8 57.5 Z"
        fill={c.student}
      />

      {/* Bottom-Right — Parent (Exact horizontal mirror) */}
      <circle cx="67.5" cy="54.0" r="4.1" fill={c.parent} />
      <path
        d="M73.2 57.5 L90.0 86.5 L63.8 86.5 C56.8 86.5 52.6 83.2 51.0 79.2 L51.0 69.2 L61.2 69.2 L51.0 51.5 L51.0 39.5 L71.6 75.5 L56.6 75.5 C58.2 78.2 60.8 79.5 64.4 79.5 L78.2 79.5 L67.8 60.8 A6.8 6.8 0 0 0 73.2 57.5 Z"
        fill={c.parent}
      />
    </svg>
  );
}

interface TriEduWordmarkProps {
  variant?: TriEduLogoVariant;
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  compact?: boolean;
  editorial?: boolean;
  darkText?: boolean;
}

export function TriEduWordmark({
  variant = "color",
  size = "md",
  subtitle,
  compact = false,
  editorial = false,
  darkText = true,
}: TriEduWordmarkProps) {
  const iconSize = size === "sm" ? 30 : size === "lg" ? 40 : 34;
  const titleSize = editorial
    ? size === "sm"
      ? "font-serif-editorial text-[20px] font-medium"
      : size === "lg"
        ? "font-serif-editorial text-[26px] font-medium"
        : "font-serif-editorial text-[22px] font-medium"
    : size === "sm"
      ? "font-editorial text-[15px] font-bold"
      : size === "lg"
        ? "font-editorial text-[19px] font-bold"
        : "font-editorial text-[16px] font-bold";

  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <TriEduMark size={iconSize} variant={variant} className="shrink-0" />
      {!compact ? (
        <span className="min-w-0 leading-tight">
          <span
            className={`block truncate tracking-[-0.025em] ${titleSize} ${
              darkText ? "text-[#111315]" : "text-white"
            }`}
          >
            Tri-Edu
          </span>
          {subtitle ? (
            <span
              className={`block truncate text-[11px] font-medium ${
                darkText ? "text-[#717680]" : "text-[#9CA3AF]"
              }`}
            >
              {subtitle}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
