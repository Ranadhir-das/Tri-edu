import React, { useId } from "react";

export type TriEduLogoVariant = "navy" | "teal" | "slate" | "light" | "bare";

interface TriEduMarkProps {
  size?: number;
  variant?: TriEduLogoVariant;
  className?: string;
  decorative?: boolean;
}

const PALETTES: Record<
  TriEduLogoVariant,
  {
    bgStart?: string;
    bgEnd?: string;
    border?: string;
    triFill: string;
    triFillOpacity: number;
    triEdge: string;
    triEdgeOpacity: number;
    teacher: string;
    cap: string;
    student: string;
    parent: string;
    book: string;
  }
> = {
  navy: {
    bgStart: "#1F4CB4",
    bgEnd: "#132F70",
    border: "rgba(255,255,255,0.16)",
    triFill: "#FFFFFF",
    triFillOpacity: 0.06,
    triEdge: "#93C5FD",
    triEdgeOpacity: 0.65,
    teacher: "#FFFFFF",
    cap: "#FBBF24",
    student: "#DBEAFE",
    parent: "#5EEAD4",
    book: "#FBBF24",
  },
  teal: {
    bgStart: "#137E72",
    bgEnd: "#0B5149",
    border: "rgba(255,255,255,0.16)",
    triFill: "#FFFFFF",
    triFillOpacity: 0.06,
    triEdge: "#99F6E4",
    triEdgeOpacity: 0.65,
    teacher: "#FFFFFF",
    cap: "#FCD34D",
    student: "#E0F2FE",
    parent: "#CCFBF1",
    book: "#FCD34D",
  },
  slate: {
    bgStart: "#23272F",
    bgEnd: "#13161B",
    border: "rgba(255,255,255,0.14)",
    triFill: "#FFFFFF",
    triFillOpacity: 0.05,
    triEdge: "#9CA3AF",
    triEdgeOpacity: 0.6,
    teacher: "#FFFFFF",
    cap: "#FBBF24",
    student: "#93C5FD",
    parent: "#5EEAD4",
    book: "#FBBF24",
  },
  light: {
    bgStart: "#FFFFFF",
    bgEnd: "#F9F8F5",
    border: "#E2E1DC",
    triFill: "#1B439B",
    triFillOpacity: 0.045,
    triEdge: "#94A3B8",
    triEdgeOpacity: 0.65,
    teacher: "#1B439B",
    cap: "#D97706",
    student: "#2563EB",
    parent: "#0F6B61",
    book: "#D97706",
  },
  bare: {
    triFill: "#1B439B",
    triFillOpacity: 0.045,
    triEdge: "#94A3B8",
    triEdgeOpacity: 0.72,
    teacher: "#1B439B",
    cap: "#D97706",
    student: "#2563EB",
    parent: "#0F6B61",
    book: "#D97706",
  },
};

/**
 * Tri-Edu Architectural Triad Crest:
 * - Top Apex: Teacher (mentor figure crowned with geometric mortarboard cap)
 * - Bottom-Left Vertex: Student (learner figure)
 * - Bottom-Right Vertex: Parent (guardian figure)
 * - Geometric Equilateral Triad Frame + Center Two-Page Open Book: Shared learning bridge
 */
export function TriEduMark({
  size = 36,
  variant = "navy",
  className = "",
  decorative = true,
}: TriEduMarkProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `triedu-bg-${uid}`;
  const p = PALETTES[variant];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Tri-Edu logo: Teacher, Student, and Parent triad"}
    >
      {p.bgStart && p.bgEnd ? (
        <defs>
          <linearGradient id={gradId} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={p.bgStart} />
            <stop offset="100%" stopColor={p.bgEnd} />
          </linearGradient>
        </defs>
      ) : null}

      {p.bgStart ? (
        <>
          <rect x="1" y="1" width="62" height="62" rx="15" fill={`url(#${gradId})`} />
          <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" stroke={p.border} strokeWidth="1" />
        </>
      ) : null}

      {/* Subtle architectural triangle aura inside the triad */}
      <path d="M32 24.5 L18.2 46.5 L45.8 46.5 Z" fill={p.triFill} fillOpacity={p.triFillOpacity} />

      {/* Crisp straight equilateral triad edges connecting Teacher, Student, and Parent */}
      <path
        d="M24.8 27.6 L19.4 36.2"
        stroke={p.triEdge}
        strokeOpacity={p.triEdgeOpacity}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M39.2 27.6 L44.6 36.2"
        stroke={p.triEdge}
        strokeOpacity={p.triEdgeOpacity}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M25.0 49.4 L38.6 49.4"
        stroke={p.triEdge}
        strokeOpacity={p.triEdgeOpacity}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Center Shared-Knowledge Open Book (crisp 2-page split with spine) */}
      <path
        d="M26.8 35.6 C28.6 35.0 30.2 35.4 31.3 36.4 L31.3 41.6 C30.2 40.7 28.6 40.4 26.8 40.9 Z"
        fill={p.book}
        fillOpacity="0.95"
      />
      <path
        d="M37.2 35.6 C35.4 35.0 33.8 35.4 32.7 36.4 L32.7 41.6 C33.8 40.7 35.4 40.4 37.2 40.9 Z"
        fill={p.book}
        fillOpacity="0.95"
      />

      {/* TOP APEX — TEACHER (with geometric mortarboard cap & tassel) */}
      <path d="M32 7.2 L40.6 10.6 L32 14.0 L23.4 10.6 Z" fill={p.cap} />
      <path d="M39.4 11.4 L39.4 15.0" stroke={p.cap} strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="32" cy="18.0" r="3.8" fill={p.teacher} />
      <path
        d="M24.2 27.6 C25.0 23.8 28.0 22.4 32 22.4 C36.0 22.4 39.0 23.8 39.8 27.6 C37.5 26.7 34.8 26.3 32 26.3 C29.2 26.3 26.5 26.7 24.2 27.6 Z"
        fill={p.teacher}
      />

      {/* BOTTOM-LEFT VERTEX — STUDENT (Learner) */}
      <circle cx="16.4" cy="40.6" r="3.5" fill={p.student} />
      <path
        d="M10.1 50.4 C10.8 46.8 13.3 45.5 16.4 45.5 C19.5 45.5 22.0 46.8 22.7 50.4 C20.7 49.5 18.6 49.1 16.4 49.1 C14.2 49.1 12.1 49.5 10.1 50.4 Z"
        fill={p.student}
      />

      {/* BOTTOM-RIGHT VERTEX — PARENT (Guardian) */}
      <circle cx="47.6" cy="40.4" r="3.8" fill={p.parent} />
      <path
        d="M40.8 50.4 C41.6 46.6 44.3 45.2 47.6 45.2 C50.9 45.2 53.6 46.6 54.4 50.4 C52.2 49.5 49.9 49.1 47.6 49.1 C45.3 49.1 43.0 49.5 40.8 50.4 Z"
        fill={p.parent}
      />
    </svg>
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
  variant = "navy",
  size = "md",
  subtitle,
  compact = false,
  darkText = true,
}: TriEduWordmarkProps) {
  const iconSize = size === "sm" ? 32 : size === "lg" ? 42 : 36;
  const titleSize =
    size === "sm" ? "text-[14.5px]" : size === "lg" ? "text-[18.5px]" : "text-[15.5px]";

  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <TriEduMark size={iconSize} variant={variant} className="shrink-0" />
      {!compact ? (
        <span className="min-w-0 leading-tight">
          <span
            className={`block truncate font-editorial font-bold tracking-[-0.025em] ${titleSize} ${
              darkText ? "text-[#14171A]" : "text-white"
            }`}
          >
            Tri
            <span className={darkText ? "text-[#0F6B61]" : "text-[#5EEAD4]"}>-</span>
            <span className={darkText ? "text-[#1B439B]" : "text-[#DBEAFE]"}>Edu</span>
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

/**
 * Large interactive Triad emblem illustration for the landing page.
 * Displays Teacher at the top apex, Student at bottom-left, Parent at bottom-right,
 * connected by clean triangular rails around the shared open book.
 */
export function TriEduTriadGraphic({
  activeNode = "all",
  className = "",
}: {
  activeNode?: "all" | "teacher" | "student" | "parent";
  className?: string;
}) {
  const isTeacher = activeNode === "all" || activeNode === "teacher";
  const isStudent = activeNode === "all" || activeNode === "student";
  const isParent = activeNode === "all" || activeNode === "parent";

  return (
    <svg
      viewBox="0 0 360 326"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Tri-Edu connected triad diagram: Teacher at the top vertex, Student at the bottom-left, Parent at the bottom-right"
    >
      {/* Clean geometric triangle backdrop */}
      <path d="M180 80 L84 240 L276 240 Z" fill="#F8FAFC" stroke="#E6E5E0" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="180" cy="184" r="118" stroke="#E6E5E0" strokeWidth="1.2" strokeDasharray="4 6" />

      {/* Connecting geometric triangle rails */}
      <path
        d="M150 116 L108 190"
        stroke={isTeacher && isStudent ? "#1B439B" : "#D4D3CC"}
        strokeOpacity={isTeacher && isStudent ? 0.65 : 0.7}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M210 116 L252 190"
        stroke={isTeacher && isParent ? "#0F6B61" : "#D4D3CC"}
        strokeOpacity={isTeacher && isParent ? 0.65 : 0.7}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M132 238 L228 238"
        stroke={isStudent && isParent ? "#1B439B" : "#D4D3CC"}
        strokeOpacity={isStudent && isParent ? 0.5 : 0.7}
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Center Shared Learning Card with 2-Page Open Book */}
      <rect x="142" y="150" width="76" height="60" rx="15" fill="#FFFFFF" stroke="#E2E1DC" strokeWidth="1.5" />
      <path
        d="M164.5 168.5 C169.5 166.5 174.2 167.4 177.8 170.2 L177.8 184.2 C174.2 181.6 169.5 180.8 164.5 182.6 Z"
        fill="#1B439B"
      />
      <path
        d="M195.5 168.5 C190.5 166.5 185.8 167.4 182.2 170.2 L182.2 184.2 C185.8 181.6 190.5 180.8 195.5 182.6 Z"
        fill="#0F6B61"
      />
      <text
        x="180"
        y="200.5"
        textAnchor="middle"
        fill="#525866"
        fontSize="11.5"
        fontWeight="700"
        letterSpacing="0.06em"
      >
        TRI-EDU
      </text>

      {/* TOP NODE — TEACHER */}
      <g opacity={isTeacher ? 1 : 0.42}>
        <circle
          cx="180"
          cy="78"
          r="43"
          fill="#FFFFFF"
          stroke={activeNode === "teacher" ? "#1B439B" : "#D5E1FC"}
          strokeWidth={activeNode === "teacher" ? "2.5" : "1.75"}
        />
        <circle cx="180" cy="78" r="35" fill="#1B439B" />
        {/* Mortarboard cap & tassel */}
        <path d="M180 51 L195 57 L180 63 L165 57 Z" fill="#FBBF24" />
        <path d="M193 58.2 L193 64.5" stroke="#FBBF24" strokeWidth="2" strokeLinecap="round" />
        <circle cx="180" cy="70.5" r="6.8" fill="#FFFFFF" />
        <path
          d="M166.2 88.2 C167.5 81.2 173.0 78.8 180 78.8 C187.0 78.8 192.5 81.2 193.8 88.2 C189.7 86.5 185.0 85.7 180 85.7 C175.0 85.7 170.3 86.5 166.2 88.2 Z"
          fill="#FFFFFF"
        />
        <rect x="130" y="5" width="100" height="25" rx="12.5" fill="#EEF3FF" stroke="#C7D7FE" strokeWidth="1" />
        <text x="180" y="21.5" textAnchor="middle" fill="#1B439B" fontSize="12" fontWeight="700">
          TEACHER
        </text>
      </g>

      {/* BOTTOM-LEFT NODE — STUDENT */}
      <g opacity={isStudent ? 1 : 0.42}>
        <circle
          cx="86"
          cy="238"
          r="40"
          fill="#FFFFFF"
          stroke={activeNode === "student" ? "#2563EB" : "#DBEAFE"}
          strokeWidth={activeNode === "student" ? "2.5" : "1.75"}
        />
        <circle cx="86" cy="238" r="32.5" fill="#2554B8" />
        <circle cx="86" cy="227" r="6.8" fill="#FFFFFF" />
        <path
          d="M73.2 246.2 C74.4 239.4 79.5 237.0 86 237.0 C92.5 237.0 97.6 239.4 98.8 246.2 C95.0 244.6 90.6 243.8 86 243.8 C81.4 243.8 77.0 244.6 73.2 246.2 Z"
          fill="#DBEAFE"
        />
        <rect x="36" y="287" width="100" height="25" rx="12.5" fill="#EEF3FF" stroke="#C7D7FE" strokeWidth="1" />
        <text x="86" y="303.5" textAnchor="middle" fill="#1B439B" fontSize="12" fontWeight="700">
          STUDENT
        </text>
      </g>

      {/* BOTTOM-RIGHT NODE — PARENT */}
      <g opacity={isParent ? 1 : 0.42}>
        <circle
          cx="274"
          cy="238"
          r="40"
          fill="#FFFFFF"
          stroke={activeNode === "parent" ? "#0F6B61" : "#C5E8DF"}
          strokeWidth={activeNode === "parent" ? "2.5" : "1.75"}
        />
        <circle cx="274" cy="238" r="32.5" fill="#0F6B61" />
        <circle cx="274" cy="226.5" r="7.2" fill="#FFFFFF" />
        <path
          d="M260.4 246.4 C261.7 239.2 267.1 236.6 274 236.6 C280.9 236.6 286.3 239.2 287.6 246.4 C283.6 244.7 278.9 243.9 274 243.9 C269.1 243.9 264.4 244.7 260.4 246.4 Z"
          fill="#CCFBF1"
        />
        <rect x="224" y="287" width="100" height="25" rx="12.5" fill="#EAF7F4" stroke="#B7E4D8" strokeWidth="1" />
        <text x="274" y="303.5" textAnchor="middle" fill="#0F6B61" fontSize="12" fontWeight="700">
          PARENT
        </text>
      </g>
    </svg>
  );
}
