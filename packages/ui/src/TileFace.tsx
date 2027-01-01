import type { CSSProperties, ReactElement } from "react";
import type { TileKind } from "@maju-ng/mahjong-engine";
import { dotRank, isDot } from "@maju-ng/mahjong-engine";
import { DOT_LAYOUTS, tileGlyph, tileName } from "./tiles";

export interface TileFaceProps {
  tile: TileKind;
  /** Height of the tile in CSS pixels; width is 0.72 × height. */
  height?: number;
  faceDown?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
  title?: string;
}

const VIEW_W = 72;
const VIEW_H = 100;
const CJK_FONT = "'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";

function DotPattern({ rank, ink }: { rank: number; ink: string }): ReactElement {
  const layout = DOT_LAYOUTS[rank] ?? DOT_LAYOUTS[1];
  const big = rank === 1;
  return (
    <g>
      {layout.map(([cx, cy], index) => {
        const cyScaled = rank === 8 ? (cy - 0.25) * 0.86 + 0.25 : cy;
        return (
          <g key={index} transform={`translate(${cx * 22 + 8}, ${cy * 22 + 12})`}>
            <circle r={big ? 20 : 8.4} fill="none" stroke={ink} strokeWidth={big ? 4 : 2.6} />
            <circle r={big ? 12 : 5} fill="none" stroke={ink} strokeWidth={big ? 2 : 1.6} />
            <circle r={big ? 4 : 1.6} fill={ink} />
          </g>
        );
      })}
    </g>
  );
}

function FaceIcon({ index, ink }: { index: number; ink: string }): ReactElement {
  return (
    <g stroke={ink} fill="none" strokeWidth="2.6" strokeLinecap="round">
      <circle cx="36" cy="46" r="17" fill="#fffdf7" />
      <circle cx="30" cy="43" r="1.8" fill={ink} stroke="none" />
      <circle cx="42" cy="43" r="1.8" fill={ink} stroke="none" />
      {index === 1 ? <path d="M30 53 Q36 58 42 53" /> : null}
      {index === 2 ? <path d="M29 54 L43 54" /> : null}
      {index === 3 ? <path d="M30 56 Q36 50 42 56" /> : null}
      {index === 4 ? <circle cx="36" cy="53" r="3.4" /> : null}
      <path d="M23 34 Q36 22 49 34" strokeWidth="1.6" />
    </g>
  );
}

function BonusIcon({ group, ink }: { group: string; ink: string }): ReactElement {
  if (group === "flower") {
    return (
      <g fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round">
        <circle cx="36" cy="42" r="5" fill={ink} stroke="none" />
        {[0, 72, 144, 216, 288].map((deg) => (
          <ellipse
            key={deg}
            cx="36"
            cy="27"
            rx="5"
            ry="9"
            transform={`rotate(${deg} 36 42)`}
          />
        ))}
        <path d="M36 48 L36 72 M36 60 Q27 55 24 62 M36 64 Q45 59 48 66" />
      </g>
    );
  }
  if (group === "season") {
    return (
      <g fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round">
        <path d="M36 20 L36 76" />
        <path d="M36 34 Q24 28 22 38 Q32 42 36 34" />
        <path d="M36 46 Q48 40 50 50 Q40 54 36 46" />
        <path d="M36 58 Q24 52 22 62 Q32 66 36 58" />
      </g>
    );
  }
  if (group === "animal") {
    return (
      <g fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 70 Q20 48 30 40 L28 28 L37 36 Q41 35 45 36 L50 28 L50 41 Q58 50 54 70 Z" />
        <circle cx="31" cy="50" r="1.8" fill={ink} stroke="none" />
        <circle cx="43" cy="50" r="1.8" fill={ink} stroke="none" />
        <path d="M35 58 L37 60 L39 58" />
      </g>
    );
  }
  return <FaceIcon index={1} ink={ink} />;
}

/**
 * A single mahjong tile rendered as crisp SVG. Works without CSS or WebGL and
 * scales from 24px hand strips up to table-size tiles.
 */
export function TileFace({
  tile,
  height = 56,
  faceDown = false,
  dimmed = false,
  selected = false,
  className,
  style,
  onClick,
  title,
}: TileFaceProps): ReactElement {
  const width = Math.round(height * 0.72);
  const glyph = tileGlyph(tile);
  const label = title ?? tileName(tile);
  const shared = {
    width,
    height,
    viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    role: "img" as const,
    "aria-label": faceDown ? "Face-down tile" : label,
    className,
    onClick,
    style: {
      display: "block",
      opacity: dimmed ? 0.45 : 1,
      transform: selected ? "translateY(-10px)" : undefined,
      transition: "transform 120ms ease-out, opacity 120ms ease-out",
      cursor: onClick ? "pointer" : undefined,
      userSelect: "none" as const,
      flex: "none",
      ...style,
    },
  };

  if (faceDown) {
    return (
      <svg {...shared}>
        <title>Face-down tile</title>
        <rect x="1" y="1" width="70" height="98" rx="7" fill="#e9dfc9" />
        <rect x="5" y="5" width="62" height="90" rx="5" fill="#1f5a52" />
        <rect x="11" y="11" width="50" height="78" rx="4" fill="none" stroke="#3d8a7e" strokeWidth="1.6" />
        <path d="M36 26 L48 48 L36 70 L24 48 Z" fill="none" stroke="#3d8a7e" strokeWidth="1.6" />
        <circle cx="36" cy="48" r="4" fill="#3d8a7e" />
      </svg>
    );
  }

  const dot = isDot(tile) ? dotRank(tile) : null;

  return (
    <svg {...shared}>
      <title>{label}</title>
      <rect
        x="1"
        y="1"
        width="70"
        height="98"
        rx="7"
        fill={selected ? "#fffdf5" : "#f8f2e4"}
        stroke={selected ? "#1f5a52" : "#c9bda4"}
        strokeWidth={selected ? 2.4 : 1.4}
      />
      <rect x="4.5" y="4.5" width="63" height="91" rx="5" fill="none" stroke="#fffdf7" strokeWidth="1" />

      {dot !== null ? <DotPattern rank={dot} ink={glyph.ink} /> : null}

      {glyph.group === "wind" || glyph.group === "dragon" || glyph.group === "fei" ? (
        <text
          x="36"
          y="62"
          textAnchor="middle"
          fontFamily={CJK_FONT}
          fontSize="44"
          fontWeight="700"
          fill={glyph.ink}
        >
          {glyph.text}
        </text>
      ) : null}

      {glyph.group === "flower" || glyph.group === "season" || glyph.group === "animal" ? (
        <>
          <BonusIcon group={glyph.group} ink={glyph.ink} />
          <text
            x="36"
            y="92"
            textAnchor="middle"
            fontFamily={CJK_FONT}
            fontSize="13"
            fontWeight="700"
            fill={glyph.ink}
          >
            {glyph.text}
          </text>
        </>
      ) : null}

      {glyph.group === "face" ? (
        <>
          <FaceIcon index={Number(tile.slice(1))} ink={glyph.ink} />
          <text x="36" y="92" textAnchor="middle" fontFamily={CJK_FONT} fontSize="14" fontWeight="700" fill={glyph.ink}>
            {glyph.text}
          </text>
        </>
      ) : null}

      {glyph.group === "fei" ? (
        <rect x="8" y="84" width="56" height="13" rx="2" fill="#f3e0dc" />
      ) : null}
      {glyph.group === "fei" ? (
        <text x="36" y="94" textAnchor="middle" fontFamily={CJK_FONT} fontSize="9" fontWeight="700" fill={glyph.ink}>
          FEI
        </text>
      ) : null}
    </svg>
  );
}
