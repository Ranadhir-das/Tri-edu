import React from "react";

export type TriEduLogoVariant = "color" | "dark" | "navy" | "teal" | "slate" | "mono";

interface TriEduMarkProps {
  size?: number;
  variant?: TriEduLogoVariant;
  className?: string;
  decorative?: boolean;
}

/**
 * Contemporary 2026 Tri-Edu Silk-Ribbon Triad Mark:
 * Three overlapping luminous ribbons forming a sleek rounded triangle —
 * Teacher (Royal Indigo-Blue top apex), Student (Warm Coral-Orange left),
 * and Parent (Vibrant Teal-Cyan right).
 */
export function TriEduMark({
  size = 36,
  variant = "color",
  className = "",
  decorative = true,
}: TriEduMarkProps) {
  const onDark = variant === "dark";

  if (onDark) {
    return (
      <span
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm ${className}`}
      >
        <img
          src="/images/tri-edu-logo.png"
          alt={decorative ? "" : "Tri-Edu logo: Teacher, Student, and Parent triad"}
          aria-hidden={decorative ? true : undefined}
          width={Math.round(size * 0.78)}
          height={Math.round(size * 0.78)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <img
      src="/images/tri-edu-logo.png"
      alt={decorative ? "" : "Tri-Edu logo: Teacher, Student, and Parent triad"}
      aria-hidden={decorative ? true : undefined}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 object-contain transition-transform duration-300 ${className}`}
    />
  );
}

interface TriEduWordmarkProps {
  variant?: TriEduLogoVariant;
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  compact?: boolean;
  darkText?: boolean;
}

export function TriEduWordmark({
  variant = "color",
  size = "md",
  subtitle,
  compact = false,
  darkText = true,
}: TriEduWordmarkProps) {
  const iconSize = size === "sm" ? 32 : size === "lg" ? 42 : 36;
  const titleSize =
    size === "sm" ? "text-[16px]" : size === "lg" ? "text-[22px]" : "text-[19px]";

  return (
    <span className="group inline-flex min-w-0 items-center gap-2.5">
      <TriEduMark
        size={iconSize}
        variant={darkText ? variant : "dark"}
        className="group-hover:scale-105"
      />
      {!compact ? (
        <span className="min-w-0 leading-tight">
          <span
            className={`block truncate font-editorial font-extrabold tracking-[-0.03em] ${titleSize} ${
              darkText ? "text-[#0F172A]" : "text-white"
            }`}
          >
            Tri-Edu
          </span>
          {subtitle ? (
            <span
              className={`block truncate text-[11px] font-medium ${
                darkText ? "text-[#64748B]" : "text-[#94A3B8]"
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
