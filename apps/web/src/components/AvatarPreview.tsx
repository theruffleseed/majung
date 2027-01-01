import type { ReactElement, ReactNode } from "react";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { avatarModel, avatarPalette, bodyPreset } from "@maju-ng/avatar-system";

export interface AvatarPreviewProps {
  avatar: AvatarConfig;
  height?: number;
  className?: string;
  /** Dim the figure when a seat is offline. */
  muted?: boolean;
}

const BROW = "#3a2a20";
const EYE = "#2a221c";
const LIP = "#8a4a3c";
const SHOE = "#2a2622";

/**
 * Compact avatar preview. Realistic presets use the self-hosted Rocketbox
 * thumbnail; the procedural model draws its flat SVG figure. Shared by the home
 * screen, lobby seats, 2D table and HUD so every surface shows the same avatar.
 */
export function AvatarPreview({ avatar, height = 120, className, muted = false }: AvatarPreviewProps): ReactElement {
  const model = avatarModel(avatar.model);
  if (model.realistic && model.thumbnail) {
    // Rocketbox thumbnails are 16:9 with the figure centred; a 3:4 frame with
    // object-cover crops the empty sides so the person fills the height.
    return (
      <span
        className={className}
        style={{
          width: height * 0.75,
          maxWidth: "100%",
          aspectRatio: "3 / 4",
          height,
          overflow: "hidden",
          display: "block",
          flex: "none",
          opacity: muted ? 0.55 : 1,
          filter: muted ? "grayscale(0.75)" : undefined,
        }}
      >
        <img
          src={model.thumbnail}
          alt={`${model.label} avatar`}
          width={256}
          height={144}
          loading="lazy"
          decoding="async"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center", display: "block" }}
        />
      </span>
    );
  }
  const palette = avatarPalette(avatar);
  const preset = bodyPreset(avatar.body);
  const hw = 20 + (preset.shoulderWidth - 0.36) * 70; // torso half-width
  const headRx = 17 * preset.headScale;
  const headRy = 20 * preset.headScale;
  const headCy = 46 + (1 - preset.headScale) * 8;

  const hijab = avatar.hat === "hijab";
  const longHair = avatar.hairStyle === "long" || avatar.hairStyle === "bob";

  const children: ReactNode[] = [];

  // Long/bob hair sits behind the shoulders.
  if (longHair && !hijab) {
    const length = avatar.hairStyle === "long" ? 64 : 40;
    children.push(<rect key="hair-back" x="38" y="26" width="44" height={length} rx="17" fill={palette.hair} />);
  }

  // Legs and shoes.
  children.push(
    <g key="legs">
      <rect x="46" y="106" width={60 - 46 - 1.5 > 0 ? 12 : 12} height="36" rx="5" fill={palette.bottom} />
      <rect x="62" y="106" width="12" height="36" rx="5" fill={palette.bottom} />
      <rect x="43" y="141" width="16" height="7" rx="3" fill={SHOE} />
      <rect x="61" y="141" width="16" height="7" rx="3" fill={SHOE} />
    </g>,
  );

  // Arms behind torso edges with hands.
  children.push(
    <g key="arms">
      <rect x={60 - hw - 9} y="78" width="11" height="34" rx="5.5" fill={palette.top} />
      <rect x={60 + hw - 2} y="78" width="11" height="34" rx="5.5" fill={palette.top} />
      <circle cx={60 - hw - 3.5} cy="114" r="5" fill={palette.skin} />
      <circle cx={60 + hw + 3.5} cy="114" r="5" fill={palette.skin} />
    </g>,
  );

  // Torso.
  children.push(
    <g key="torso">
      <rect x={60 - hw} y="74" width={hw * 2} height="36" rx="11" fill={palette.top} />
      <rect x={60 - hw + 2} y="104" width={hw * 2 - 4} height="6" rx="3" fill={palette.bottom} />
      <rect x="54" y="72" width="12" height="5" rx="2.5" fill={palette.accent} />
    </g>,
  );

  if (hijab) {
    children.push(
      <path
        key="hijab"
        d="M 36 70 Q 33 44 42 28 Q 50 16 60 16 Q 70 16 78 28 Q 87 44 84 70 Q 82 86 60 91 Q 38 86 36 70 Z"
        fill={palette.top}
      />,
    );
  } else {
    // Hair shapes that sit behind the face.
    if (avatar.hairStyle === "bun") {
      children.push(<circle key="bun" cx="60" cy="21" r="8" fill={palette.hair} />);
    }
  }

  // Neck.
  if (!hijab) {
    children.push(<rect key="neck" x="55" y="60" width="10" height="15" rx="4" fill={palette.skin} />);
  }

  // Head and ears.
  if (!hijab) {
    children.push(
      <g key="head">
        <circle cx="42.5" cy="49" r="3" fill={palette.skin} />
        <circle cx="77.5" cy="49" r="3" fill={palette.skin} />
        <ellipse cx="60" cy={headCy} rx={headRx} ry={headRy} fill={palette.skin} />
      </g>,
    );
  } else {
    children.push(
      <ellipse key="head" cx="60" cy="48" rx="13.5" ry="17.5" fill={palette.skin} />,
    );
  }

  // Hair front / hats / accessories around the face.
  const eyeY = hijab ? 48 : headCy + 1;
  const eyeDx = hijab ? 5.5 : 6.5;
  const browY = eyeY - 4.5;

  if (!hijab) {
    if (avatar.hairStyle === "short" || avatar.hairStyle === "bob" || avatar.hairStyle === "long" || avatar.hairStyle === "bun") {
      children.push(
        <path
          key="hair-front"
          d="M 42 45 Q 41 25 60 24 Q 79 25 78 45 Q 75 34 67 32 Q 60 37 52 32 Q 45 34 42 45 Z"
          fill={palette.hair}
        />,
      );
    } else {
      children.push(
        <path
          key="hair-front"
          d="M 43 43 Q 42 26 60 25 Q 78 26 77 43 Q 73 33 60 32 Q 47 33 43 43 Z"
          fill={palette.hair}
        />,
      );
      children.push(
        <g key="sideburns" fill={palette.hair}>
          <rect x="42" y="41" width="3.2" height="9" rx="1.5" />
          <rect x="74.8" y="41" width="3.2" height="9" rx="1.5" />
        </g>,
      );
    }
    if (avatar.hat === "songkok") {
      children.push(
        <g key="songkok">
          <rect x="44" y="13" width="32" height="20" rx="3" fill="#1e1e1e" />
          <rect x="43" y="29" width="34" height="5" rx="2" fill="#2b2b2b" />
          <rect x="43.5" y="25" width="33" height="2" fill={palette.accent} />
        </g>,
      );
    } else if (avatar.hat === "cap") {
      children.push(
        <g key="cap">
          <path d="M 42 33 Q 42 17 60 17 Q 78 17 78 33 Z" fill={palette.accent} />
          <rect x="37" y="31" width="45" height="6" rx="3" fill={palette.accent} />
          <circle cx="60" cy="16" r="2.4" fill={palette.top} />
        </g>,
      );
    } else if (avatar.hat === "kain") {
      children.push(
        <g key="kain">
          <path d="M 41 40 Q 39 22 52 18 Q 60 12 68 18 Q 81 22 79 40 Q 74 31 60 31 Q 46 31 41 40 Z" fill={palette.accent} />
          <path d="M 42 37 Q 60 29 78 37 L 78 43 Q 60 36 42 43 Z" fill={palette.accent} stroke="rgba(0,0,0,0.18)" strokeWidth="1" />
        </g>,
      );
    }
  } else {
    // Hijab trim around the face opening.
    children.push(
      <ellipse key="hijab-trim" cx="60" cy="48" rx="14.5" ry="18.5" fill="none" stroke={palette.accent} strokeWidth="1.6" />,
    );
  }

  if (avatar.hat === "hijab") {
    // Modest drape over the shoulders already covered by the outer path; add a fold line.
    children.push(
      <path key="hijab-fold" d="M 43 78 Q 60 82 77 78" fill="none" stroke="rgba(0,0,0,0.14)" strokeWidth="1.4" strokeLinecap="round" />,
    );
  }

  // Face features.
  children.push(
    <g key="face">
      <circle cx={60 - eyeDx} cy={eyeY} r="1.6" fill={EYE} />
      <circle cx={60 + eyeDx} cy={eyeY} r="1.6" fill={EYE} />
      <path d={`M ${60 - eyeDx - 3} ${browY} L ${60 - eyeDx + 3} ${browY - 0.4}`} stroke={BROW} strokeWidth="1.3" strokeLinecap="round" />
      <path d={`M ${60 + eyeDx - 3} ${browY - 0.4} L ${60 + eyeDx + 3} ${browY}`} stroke={BROW} strokeWidth="1.3" strokeLinecap="round" />
      <path d={`M 60 ${eyeY + 2.5} L 60 ${eyeY + 5}`} stroke="rgba(0,0,0,0.16)" strokeWidth="1.2" strokeLinecap="round" />
      <path d={`M ${60 - 4.5} ${eyeY + 9} Q 60 ${eyeY + 12} ${60 + 4.5} ${eyeY + 9}`} fill="none" stroke={LIP} strokeWidth="1.5" strokeLinecap="round" />
    </g>,
  );

  // Accessories.
  if (avatar.accessory === "glasses") {
    const gy = eyeY - 3.2;
    children.push(
      <g key="glasses" fill="rgba(255,255,255,0.28)" stroke="#2a2622" strokeWidth="1.5">
        <rect x={60 - eyeDx - 5.5} y={gy} width="10.5" height="7.5" rx="2.6" />
        <rect x={60 + eyeDx - 5} y={gy} width="10.5" height="7.5" rx="2.6" />
        <path d={`M ${60 - eyeDx + 5} ${gy + 3.7} L ${60 + eyeDx - 5} ${gy + 3.7}`} fill="none" />
        <path d={`M ${60 - eyeDx - 5.5} ${gy + 3.2} L 43 ${gy + 2}`} fill="none" />
        <path d={`M ${60 + eyeDx + 5.5} ${gy + 3.2} L 77 ${gy + 2}`} fill="none" />
      </g>,
    );
  }
  if (avatar.accessory === "headband" && avatar.hat === "none") {
    children.push(
      <path
        key="headband"
        d="M 43 39 Q 60 33 77 39 L 77 44 Q 60 38 43 44 Z"
        fill={palette.accent}
      />,
    );
  }
  if (avatar.accessory === "earrings" && !hijab) {
    children.push(
      <g key="earrings" fill={palette.accent}>
        <circle cx="42.5" cy="54" r="2.2" />
        <circle cx="77.5" cy="54" r="2.2" />
      </g>,
    );
  }

  return (
    <svg
      viewBox="0 0 120 150"
      width={Math.round(height * 0.8)}
      height={height}
      role="img"
      aria-label={`Avatar with ${avatar.body} build, ${avatar.hairStyle} hair and ${avatar.hat === "none" ? "no hat" : avatar.hat}`}
      className={className}
      style={{ display: "block", flex: "none", opacity: muted ? 0.45 : 1 }}
    >
      <ellipse cx="60" cy="147" rx="25" ry="3.6" fill="rgba(0,0,0,0.12)" />
      {children}
    </svg>
  );
}
