/** The Queen's crown: the house mark on the pillar box, the wax seal, the card and the letter. */
const TONES = {
  gold: { fill: "#c2913a", stroke: "#2a211c", width: 0.9 },
  wax: { fill: "#7a1a12", stroke: "#5a100b", width: 0.6 },
  stamp: { fill: "#b87579", stroke: "none", width: 0 },
} as const;

export function Crown({ className, tone = "gold" }: { className?: string; tone?: keyof typeof TONES }) {
  const t = TONES[tone];
  return (
    <svg className={className} viewBox="0 0 24 18" aria-hidden="true" focusable="false">
      <g fill={t.fill} stroke={t.stroke} strokeWidth={t.width} strokeLinejoin="round">
        <path d="M2.4 15.4 1.3 5.6 7 10.2 12 3 17 10.2 22.7 5.6 21.6 15.4Z" />
        <circle cx="1.3" cy="4.4" r="1.5" />
        <circle cx="12" cy="1.8" r="1.6" />
        <circle cx="22.7" cy="4.4" r="1.5" />
        <rect x="2.2" y="14.2" width="19.6" height="2.8" rx="0.6" />
      </g>
    </svg>
  );
}
